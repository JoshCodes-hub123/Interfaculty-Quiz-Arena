import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampQuestionMarks,
  clampQuestionSeconds,
  isDuplicateDraft,
  normalizeQuestionPromptKey,
  parsePhotoQuestionsPayload,
  summarizeReviewDrafts,
} from './questionBulkUtils';
import {
  buildCsvTemplateString,
  buildExcelTemplateArrayBuffer,
  buildTextExampleString,
  TEMPLATE_EXAMPLE_ROWS,
  TEMPLATE_HEADERS,
} from './questionTemplates';
import { parseQuestionsFromTableRows, parseQuestionsFromText } from './questionParser';
import { saveQuestionsInBatches, type QuestionSaveRepository } from './questionSave';
import type { DraftQuestion } from './types';

function makeDraft(index: number, overrides: Partial<DraftQuestion> = {}): DraftQuestion {
  return {
    tempId: `draft-${index}`,
    prompt: `Sample question number ${index}?`,
    options: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
    correctOption: 'B',
    marks: 1,
    seconds: 30,
    marksOverridden: false,
    secondsOverridden: false,
    ...overrides,
  };
}

test('CSV template includes UTF-8 BOM, required headers, and 3 example rows', () => {
  const csv = buildCsvTemplateString();
  assert.equal(csv.startsWith('\uFEFF'), true);
  const lines = csv.slice(1).trim().split(/\r?\n/);
  assert.equal(lines[0], TEMPLATE_HEADERS.join(','));
  assert.equal(lines.length, 1 + TEMPLATE_EXAMPLE_ROWS.length);
});

test('Excel template builds workbook with Questions and How to fill sheets', async () => {
  const XLSX = await import('xlsx');
  const buf = await buildExcelTemplateArrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Questions', 'How to fill']);

  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Questions'], {
    header: 1,
    defval: '',
  });
  assert.deepEqual(rows[0], [...TEMPLATE_HEADERS]);
  assert.equal(rows.length, 4);

  const parsed = parseQuestionsFromTableRows(
    rows.map((r) => r.map((c) => String(c ?? ''))),
  );
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].correctOption, 'B');
  assert.equal(parsed[0].marks, 2);
  assert.equal(parsed[0].seconds, 30);
});

test('Text example template parses cleanly with parseQuestionsFromText', () => {
  const txt = buildTextExampleString();
  const parsed = parseQuestionsFromText(txt, { marks: 1, seconds: 30 });
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].correctOption, 'B');
  assert.equal(parsed[0].marks, 2);
  assert.equal(parsed[0].seconds, 30);
  assert.equal(parsed[1].correctOption, 'C');
  assert.equal(parsed[2].correctOption, 'A');
});

test('clamping marks and seconds enforces whole numbers 0+ and 5-600 with notes', () => {
  const negMarks = clampQuestionMarks(-4, 1);
  assert.equal(negMarks.value, 0);
  assert.ok(negMarks.note);

  const lowSec = clampQuestionSeconds(2, 30);
  assert.equal(lowSec.value, 5);
  assert.ok(lowSec.note);

  const highSec = clampQuestionSeconds(999, 30);
  assert.equal(highSec.value, 600);
  assert.ok(highSec.note);

  const validSec = clampQuestionSeconds(45, 30);
  assert.equal(validSec.value, 45);
  assert.equal(validSec.note, null);
});

test('parsePhotoQuestionsPayload maps edge function array and clamps invalid bounds', () => {
  const payload = {
    questions: [
      {
        question: 'What is H2O?',
        a: 'Hydrogen',
        b: 'Water',
        c: 'Oxygen',
        d: 'Salt',
        answer: 'b',
        marks: 2,
        seconds: 2,
      },
      {
        question: 'Capital of France?',
        a: 'Rome',
        b: 'Berlin',
        c: 'Paris',
        d: 'Madrid',
        answer: 'C',
      },
    ],
  };

  const drafts = parsePhotoQuestionsPayload(payload, { marks: 1, seconds: 30 });
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].prompt, 'What is H2O?');
  assert.equal(drafts[0].options.B, 'Water');
  assert.equal(drafts[0].correctOption, 'B');
  assert.equal(drafts[0].seconds, 5);
  assert.ok(drafts[0].adjustmentNote?.includes('5s'));
  assert.equal(drafts[1].correctOption, 'C');
  assert.equal(drafts[1].seconds, 30);
});

test('duplicate detection and review summary count ready, attention, duplicate, and selected', () => {
  const existingKeys = new Set([normalizeQuestionPromptKey('  What is H2O?  ')]);
  const d1 = makeDraft(1, { prompt: 'What is H2O?' });
  const d2 = makeDraft(2, { prompt: 'Unique question?' });
  const d3 = makeDraft(3, { prompt: 'Incomplete?', correctOption: null });

  assert.equal(isDuplicateDraft(d1, existingKeys), true);
  assert.equal(isDuplicateDraft(d2, existingKeys), false);

  const selected = new Set([d2.tempId, d3.tempId]);
  const summary = summarizeReviewDrafts([d1, d2, d3], selected, existingKeys);
  assert.equal(summary.total, 3);
  assert.equal(summary.readyCount, 2);
  assert.equal(summary.needsAttentionCount, 1);
  assert.equal(summary.duplicateCount, 1);
  assert.equal(summary.selectedValidCount, 1);
});

test('saveQuestionsInBatches saves 520 questions in chunks of 50 with progress updates', async () => {
  const drafts = Array.from({ length: 520 }, (_, i) => makeDraft(i + 1));
  const batchSizes: number[] = [];
  const progressCalls: Array<[number, number]> = [];
  let idSeq = 1;

  const repo: QuestionSaveRepository = {
    insertQuestions: async (rows) => {
      batchSizes.push(rows.length);
      return {
        data: rows.map(() => ({ id: `q-${idSeq++}` })),
        error: null,
      };
    },
    insertQuestionKeys: async () => ({ error: null }),
    deleteQuestionsByIds: async () => ({ error: null }),
  };

  const result = await saveQuestionsInBatches(repo, 'comp-1', drafts, {
    batchSize: 50,
    onProgress: (saved, total) => progressCalls.push([saved, total]),
  });

  assert.equal(result.savedCount, 520);
  assert.equal(result.savedTempIds.length, 520);
  assert.equal(batchSizes.length, 11);
  assert.equal(batchSizes[0], 50);
  assert.equal(batchSizes[10], 20);
  assert.deepEqual(progressCalls[0], [0, 520]);
  assert.deepEqual(progressCalls[progressCalls.length - 1], [520, 520]);
});

test('saveQuestionsInBatches rolls back failed batch questions when question_keys fails', async () => {
  const drafts = Array.from({ length: 65 }, (_, i) => makeDraft(i + 1));
  const rolledBack: string[] = [];
  let callNum = 0;

  const repo: QuestionSaveRepository = {
    insertQuestions: async (rows) => {
      callNum += 1;
      return {
        data: rows.map((_, idx) => ({ id: `b${callNum}-q${idx + 1}` })),
        error: null,
      };
    },
    insertQuestionKeys: async () => {
      if (callNum === 2) {
        return { error: { message: 'key constraint error' } };
      }
      return { error: null };
    },
    deleteQuestionsByIds: async (ids) => {
      rolledBack.push(...ids);
      return { error: null };
    },
  };

  await assert.rejects(
    () =>
      saveQuestionsInBatches(repo, 'comp-1', drafts, {
        batchSize: 50,
        logger: () => {},
      }),
    /key constraint error/,
  );

  assert.equal(rolledBack.length, 15);
  assert.equal(rolledBack[0], 'b2-q1');
});
