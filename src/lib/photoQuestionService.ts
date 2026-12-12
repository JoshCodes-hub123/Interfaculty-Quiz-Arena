import { parsePhotoQuestionsPayload } from './questionBulkUtils';
import type { ParseDefaults } from './questionParser';
import { getSupabaseClient } from './supabase';
import type { DraftQuestion } from './types';

export const PHOTO_READ_ERROR_MESSAGE =
  'Photo reading is not set up yet or could not read this photo. Try a clearer picture, or paste the text instead.';

/**
 * Resizes an image file in the browser so its longest side is at most `maxLongestSide` px,
 * encodes as JPEG at `quality`, and returns raw base64 without the `data:` prefix.
 */
export async function shrinkImageToJpegBase64(
  file: File,
  maxLongestSide: number = 1600,
  quality: number = 0.8,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Could not decode image.'));
      element.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('Image has invalid dimensions.');
    }

    const longest = Math.max(naturalW, naturalH);
    const scale = longest > maxLongestSide ? maxLongestSide / longest : 1;
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not prepare image canvas.');
    }

    // White background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    if (!base64) {
      throw new Error('Image encoding produced empty output.');
    }
    return base64;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readQuestionsFromPhoto(
  file: File,
  defaults: ParseDefaults,
): Promise<DraftQuestion[]> {
  try {
    const base64 = await shrinkImageToJpegBase64(file, 1600, 0.8);
    const client = getSupabaseClient();

    const { data, error } = await client.functions.invoke('read-questions', {
      body: {
        image: base64,
        mimeType: 'image/jpeg',
      },
    });

    if (error) {
      console.error('[QuizArena] read-questions edge function failed:', error);
      throw new Error(PHOTO_READ_ERROR_MESSAGE);
    }

    const parsed = parsePhotoQuestionsPayload(data, defaults);
    if (parsed.length === 0) {
      throw new Error(PHOTO_READ_ERROR_MESSAGE);
    }

    return parsed;
  } catch (err) {
    console.error('[QuizArena] Photo question import failed:', err);
    throw new Error(PHOTO_READ_ERROR_MESSAGE);
  }
}
