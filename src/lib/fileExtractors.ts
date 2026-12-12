import {
  parseQuestionsFromTableRows,
  parseQuestionsFromText,
  type ParseDefaults,
} from './questionParser';
import type { DraftQuestion } from './types';

export const ACCEPTED_QUESTION_FILE_EXTENSIONS = [
  '.txt',
  '.csv',
  '.xlsx',
  '.xls',
  '.docx',
  '.pdf',
];

export const ACCEPTED_QUESTION_FILE_INPUT =
  '.txt,.csv,.xlsx,.xls,.docx,.pdf,text/plain,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

async function extractTextFromPdf(arrayBuffer: ArrayBuffer): Promise<string> {
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const rawItem of textContent.items) {
      if (!('str' in rawItem)) continue;
      const item = rawItem as {
        str: string;
        hasEOL?: boolean;
        transform?: number[];
      };

      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = '';
      }

      currentLine += currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')
        ? ` ${item.str}`
        : item.str;

      if (item.hasEOL) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = '';
        lastY = null;
      } else if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    if (lines.length > 0) {
      pageTexts.push(lines.join('\n'));
    }
  }

  return pageTexts.join('\n\n').trim();
}

export async function extractQuestionsFromFile(
  file: File,
  defaults: ParseDefaults,
): Promise<DraftQuestion[]> {
  const ext = getFileExtension(file.name);

  if (ext === '.txt') {
    const text = await file.text();
    return parseQuestionsFromText(text, defaults);
  }

  if (ext === '.csv') {
    const { default: Papa } = await import('papaparse');
    const text = await file.text();
    const parsed = Papa.parse<string[]>(text, {
      skipEmptyLines: true,
    });
    const rows = (parsed.data ?? []).map((row) =>
      Array.isArray(row) ? row.map((c) => String(c ?? '')) : [String(row ?? '')],
    );
    return parseQuestionsFromTableRows(rows, defaults);
  }

  if (ext === '.xlsx' || ext === '.xls') {
    const XLSX = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const targetSheetName =
      workbook.SheetNames.find(
        (name) => name.trim().toLowerCase() === 'questions',
      ) ?? workbook.SheetNames[0];
    if (!targetSheetName) return [];
    const sheet = workbook.Sheets[targetSheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
    });
    const stringRows = rows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [],
    );
    return parseQuestionsFromTableRows(stringRows, defaults);
  }

  if (ext === '.docx') {
    const { default: mammoth } = await import('mammoth');
    const buffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return parseQuestionsFromText(result.value ?? '', defaults);
  }

  if (ext === '.pdf') {
    const buffer = await file.arrayBuffer();
    const text = await extractTextFromPdf(buffer);
    if (!text) {
      throw new Error(
        'This PDF has no selectable text. Try pasting the questions or using a typed document.',
      );
    }
    return parseQuestionsFromText(text, defaults);
  }

  throw new Error(
    'Unsupported file type. Please use a .txt, .csv, .xlsx, .docx, or .pdf file.',
  );
}
