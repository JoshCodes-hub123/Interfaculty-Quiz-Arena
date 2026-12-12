import {
  createTempQuestionId,
  normalizeOptionLetter,
  validateDraftQuestion,
  type ParseDefaults,
} from './questionParser';
import { OPTION_LETTERS, type DraftQuestion, type OptionLetter } from './types';

export function normalizeQuestionPromptKey(prompt: string): string {
  return prompt.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function clampQuestionMarks(
  raw: unknown,
  fallback: number,
): { value: number; overridden: boolean; note: string | null } {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { value: Math.max(0, Math.round(fallback)), overridden: false, note: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return {
      value: Math.max(0, Math.round(fallback)),
      overridden: false,
      note: `Marks adjusted to ${Math.max(0, Math.round(fallback))}`,
    };
  }
  const rounded = Math.round(num);
  if (rounded < 0) {
    return { value: 0, overridden: true, note: 'Marks adjusted to 0' };
  }
  if (rounded !== num) {
    return {
      value: rounded,
      overridden: true,
      note: `Marks rounded to ${rounded}`,
    };
  }
  return { value: rounded, overridden: true, note: null };
}

export function clampQuestionSeconds(
  raw: unknown,
  fallback: number,
): { value: number; overridden: boolean; note: string | null } {
  const safeFallback = Math.min(600, Math.max(5, Math.round(fallback)));
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { value: safeFallback, overridden: false, note: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return {
      value: safeFallback,
      overridden: false,
      note: `Time adjusted to ${safeFallback}s`,
    };
  }
  const rounded = Math.round(num);
  if (rounded < 5) {
    return { value: 5, overridden: true, note: 'Time adjusted to 5s (min 5s)' };
  }
  if (rounded > 600) {
    return { value: 600, overridden: true, note: 'Time adjusted to 600s (max 600s)' };
  }
  if (rounded !== num) {
    return {
      value: rounded,
      overridden: true,
      note: `Time rounded to ${rounded}s`,
    };
  }
  return { value: rounded, overridden: true, note: null };
}

export function combineNotes(...notes: Array<string | null | undefined>): string | null {
  const parts = notes.filter((n): n is string => Boolean(n && n.trim()));
  return parts.length > 0 ? parts.join(' · ') : null;
}

function matchAnswerFromItem(
  rawAnswer: unknown,
  options: Record<OptionLetter, string>,
): OptionLetter | null {
  if (typeof rawAnswer !== 'string' && typeof rawAnswer !== 'number') {
    return null;
  }
  const str = String(rawAnswer).trim();
  if (!str) return null;
  const letter = normalizeOptionLetter(str);
  if (letter) return letter;

  const lower = str.toLowerCase();
  for (const opt of OPTION_LETTERS) {
    if (options[opt].trim().toLowerCase() === lower) {
      return opt;
    }
  }
  return null;
}

/**
 * Parses response from the `read-questions` edge function.
 * Accepts `{ questions: [...] }` or a direct array `[...]`.
 * Supports `{ question, a, b, c, d, answer, marks, seconds }` as well as
 * `text`, `option_a..d`, `correct_answer`, `time_limit_seconds`.
 */
export function parsePhotoQuestionsPayload(
  payload: unknown,
  defaults: ParseDefaults = { marks: 1, seconds: 30 },
): DraftQuestion[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).questions)
      ? ((payload as Record<string, unknown>).questions as unknown[])
      : [];

  const drafts: DraftQuestion[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const prompt = String(rec.question ?? rec.text ?? rec.prompt ?? '').trim();
    const options: Record<OptionLetter, string> = {
      A: String(rec.a ?? rec.option_a ?? rec.A ?? '').trim(),
      B: String(rec.b ?? rec.option_b ?? rec.B ?? '').trim(),
      C: String(rec.c ?? rec.option_c ?? rec.C ?? '').trim(),
      D: String(rec.d ?? rec.option_d ?? rec.D ?? '').trim(),
    };

    if (!prompt && !options.A && !options.B && !options.C && !options.D) {
      continue;
    }

    const correctOption = matchAnswerFromItem(
      rec.answer ?? rec.correct_answer ?? rec.correct_option ?? rec.correct,
      options,
    );

    const marksResult = clampQuestionMarks(rec.marks ?? rec.points, defaults.marks);
    const secondsResult = clampQuestionSeconds(
      rec.seconds ?? rec.time_limit_seconds ?? rec.time,
      defaults.seconds,
    );

    drafts.push({
      tempId: createTempQuestionId(),
      prompt,
      options,
      correctOption,
      marks: marksResult.value,
      seconds: secondsResult.value,
      marksOverridden: marksResult.overridden,
      secondsOverridden: secondsResult.overridden,
      adjustmentNote: combineNotes(marksResult.note, secondsResult.note),
    });
  }

  return drafts;
}

export function isDuplicateDraft(
  draft: DraftQuestion,
  existingPromptKeys: Set<string>,
): boolean {
  const key = normalizeQuestionPromptKey(draft.prompt);
  return key.length > 0 && existingPromptKeys.has(key);
}

export interface ReviewDraftSummary {
  total: number;
  readyCount: number;
  needsAttentionCount: number;
  duplicateCount: number;
  selectedValidCount: number;
}

export function summarizeReviewDrafts(
  drafts: DraftQuestion[],
  selectedIds: Set<string>,
  existingPromptKeys: Set<string>,
): ReviewDraftSummary {
  let readyCount = 0;
  let needsAttentionCount = 0;
  let duplicateCount = 0;
  let selectedValidCount = 0;

  for (const draft of drafts) {
    const validation = validateDraftQuestion(draft);
    const duplicate = isDuplicateDraft(draft, existingPromptKeys);
    if (duplicate) duplicateCount += 1;
    if (validation.valid) {
      readyCount += 1;
      if (selectedIds.has(draft.tempId)) {
        selectedValidCount += 1;
      }
    } else {
      needsAttentionCount += 1;
    }
  }

  return {
    total: drafts.length,
    readyCount,
    needsAttentionCount,
    duplicateCount,
    selectedValidCount,
  };
}
