export const TEMPLATE_HEADERS = [
  'question',
  'option_a',
  'option_b',
  'option_c',
  'option_d',
  'correct_answer',
  'marks',
  'seconds',
] as const;

export interface TemplateExampleRow {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: 'A' | 'B' | 'C' | 'D';
  marks: number;
  seconds: number;
}

export const TEMPLATE_EXAMPLE_ROWS: TemplateExampleRow[] = [
  {
    question: 'Which organelle produces most of the energy in a cell?',
    option_a: 'Nucleus',
    option_b: 'Mitochondrion',
    option_c: 'Ribosome',
    option_d: 'Golgi body',
    correct_answer: 'B',
    marks: 2,
    seconds: 30,
  },
  {
    question: 'Which planet in our solar system is closest to the Sun?',
    option_a: 'Venus',
    option_b: 'Mars',
    option_c: 'Mercury',
    option_d: 'Earth',
    correct_answer: 'C',
    marks: 1,
    seconds: 20,
  },
  {
    question: 'What is the chemical symbol for gold?',
    option_a: 'Au',
    option_b: 'Ag',
    option_c: 'Gd',
    option_d: 'Go',
    correct_answer: 'A',
    marks: 1,
    seconds: 25,
  },
];

export const HOW_TO_FILL_ROWS: Array<[string, string]> = [
  ['Column', 'How to fill it'],
  ['question', 'Write the full question text. Required.'],
  ['option_a, option_b, option_c, option_d', 'Write all four answer choices. Required.'],
  ['correct_answer', 'Enter A, B, C, or D (uppercase or lowercase). Required.'],
  ['marks', 'Optional whole number of 0 or more. Defaults to 1 if left blank.'],
  ['seconds', 'Optional whole number from 5 to 600. Defaults to 30 if left blank.'],
  ['Important', 'Do not rename the column headers on the Questions sheet.'],
];

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates UTF-8 CSV with BOM so Excel opens special characters cleanly.
 */
export function buildCsvTemplateString(): string {
  const lines: string[] = [
    TEMPLATE_HEADERS.map(escapeCsvCell).join(','),
    ...TEMPLATE_EXAMPLE_ROWS.map((row) =>
      TEMPLATE_HEADERS.map((header) => escapeCsvCell(row[header])).join(','),
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Generates a plain-text example showing the paste format.
 */
export function buildTextExampleString(): string {
  return [
    '1. Which organelle produces most of the energy in a cell?',
    'A) Nucleus',
    'B) Mitochondrion',
    'C) Ribosome',
    'D) Golgi body',
    'Answer: B',
    'Marks: 2',
    'Time: 30',
    '',
    '2. Which planet in our solar system is closest to the Sun?',
    'A) Venus',
    'B) Mars',
    'C) Mercury',
    'D) Earth',
    'Answer: C',
    'Marks: 1',
    'Time: 20',
    '',
    '3. What is the chemical symbol for gold?',
    'A) Au',
    'B) Ag',
    'C) Gd',
    'D) Go',
    'Answer: A',
    '',
  ].join('\n');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function buildExcelTemplateArrayBuffer(): Promise<ArrayBuffer> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const questionMatrix = [
    [...TEMPLATE_HEADERS],
    ...TEMPLATE_EXAMPLE_ROWS.map((row) =>
      TEMPLATE_HEADERS.map((header) => row[header]),
    ),
  ];
  const questionsSheet = XLSX.utils.aoa_to_sheet(questionMatrix);
  questionsSheet['!cols'] = [
    { wch: 48 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
  ];

  const guideSheet = XLSX.utils.aoa_to_sheet(HOW_TO_FILL_ROWS);
  guideSheet['!cols'] = [{ wch: 36 }, { wch: 64 }];

  XLSX.utils.book_append_sheet(wb, questionsSheet, 'Questions');
  XLSX.utils.book_append_sheet(wb, guideSheet, 'How to fill');

  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
}

export async function downloadExcelTemplate(): Promise<void> {
  const buffer = await buildExcelTemplateArrayBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, 'quiz-questions-template.xlsx');
}

export function downloadCsvTemplate(): void {
  const csv = buildCsvTemplateString();
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, 'quiz-questions-template.csv');
}

export function downloadTextTemplate(): void {
  const txt = buildTextExampleString();
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8;' });
  triggerBlobDownload(blob, 'quiz-questions-example.txt');
}
