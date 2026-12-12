import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatSupabaseError,
  saveQuestionsTransaction,
  validateQuestionInputForSave,
  type QuestionInsertRow,
  type QuestionKeyInsertRow,
} from './questionSave';
import type { DraftQuestion } from './types';

function makeDraft(overrides: Partial<DraftQuestion> = {}): DraftQuestion {
  return {
    tempId: 'draft-1',
    prompt: 'What is the capital of Ghana?',
    options: { A: 'Accra', B: 'Kumasi', C: 'Tamale', D: 'Takoradi' },
    correctOption: 'A',
    marks: 1,
    seconds: 30,
    marksOverridden: false,
    secondsOverridden: false,
    ...overrides,
  };
}

test('formatSupabaseError includes both message and details when present', () => {
  assert.equal(
    formatSupabaseError({
      message: 'new row violates check constraint',
      details: 'Failing row contains (time_limit_seconds = 900).',
    }),
    'new row violates check constraint (Failing row contains (time_limit_seconds = 900).)',
  );
  assert.equal(
    formatSupabaseError({ message: 'permission denied', details: null }),
    'permission denied',
  );
});

test('validateQuestionInputForSave enforces exact columns, marks >= 0, seconds 5..600, and uppercase option', () => {
  const { questionRow, correctOption } = validateQuestionInputForSave('comp-1', {
    prompt: '  Zero mark warmup  ',
    options: { A: ' One ', B: 'Two', C: 'Three', D: 'Four' },
    correctOption: 'b',
    marks: 0,
    seconds: 600,
  });

  assert.deepEqual(Object.keys(questionRow).sort(), [
    'competition_id',
    'marks',
    'option_a',
    'option_b',
    'option_c',
    'option_d',
    'text',
    'time_limit_seconds',
  ]);
  assert.equal(questionRow.competition_id, 'comp-1');
  assert.equal(questionRow.text, 'Zero mark warmup');
  assert.equal(questionRow.option_a, 'One');
  assert.equal(questionRow.marks, 0);
  assert.equal(questionRow.time_limit_seconds, 600);
  assert.equal(correctOption, 'B');

  assert.throws(
    () =>
      validateQuestionInputForSave('', {
        prompt: 'Q',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctOption: 'A',
        marks: 1,
        seconds: 30,
      }),
    /Create a competition first/,
  );

  assert.throws(
    () =>
      validateQuestionInputForSave('comp-1', {
        prompt: 'Q',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctOption: 'A',
        marks: -1,
        seconds: 30,
      }),
    /whole number of 0 or more/,
  );

  assert.throws(
    () =>
      validateQuestionInputForSave('comp-1', {
        prompt: 'Q',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctOption: 'A',
        marks: 1.5,
        seconds: 30,
      }),
    /whole number of 0 or more/,
  );

  assert.throws(
    () =>
      validateQuestionInputForSave('comp-1', {
        prompt: 'Q',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctOption: 'A',
        marks: 1,
        seconds: 601,
      }),
    /between 5 and 600/,
  );

  assert.throws(
    () =>
      validateQuestionInputForSave('comp-1', {
        prompt: 'Q',
        options: { A: '1', B: '2', C: '3', D: '4' },
        correctOption: 'A',
        marks: 1,
        seconds: 4,
      }),
    /between 5 and 600/,
  );
});

test('saveQuestionsTransaction inserts questions first, then question_keys with exact columns', async () => {
  const order: string[] = [];
  let capturedQuestions: QuestionInsertRow[] = [];
  let capturedKeys: QuestionKeyInsertRow[] = [];
  let deletedIds: string[] = [];

  const count = await saveQuestionsTransaction(
    {
      insertQuestions: async (rows) => {
        order.push('questions');
        capturedQuestions = rows;
        return { data: [{ id: 'q-101' }, { id: 'q-102' }], error: null };
      },
      insertQuestionKeys: async (rows) => {
        order.push('question_keys');
        capturedKeys = rows;
        return { error: null };
      },
      deleteQuestionsByIds: async (ids) => {
        order.push('rollback');
        deletedIds = ids;
        return { error: null };
      },
    },
    'comp-42',
    [
      makeDraft({ tempId: '1', correctOption: 'A', marks: 0, seconds: 5 }),
      makeDraft({ tempId: '2', correctOption: 'D', marks: 5, seconds: 600 }),
    ],
    () => {},
  );

  assert.equal(count, 2);
  assert.deepEqual(order, ['questions', 'question_keys']);
  assert.equal(capturedQuestions.length, 2);
  assert.equal(capturedQuestions[0].competition_id, 'comp-42');
  assert.equal(capturedQuestions[0].marks, 0);
  assert.equal(capturedQuestions[0].time_limit_seconds, 5);
  assert.deepEqual(capturedKeys, [
    { question_id: 'q-101', correct_option: 'A' },
    { question_id: 'q-102', correct_option: 'D' },
  ]);
  assert.deepEqual(deletedIds, []);
});

test('saveQuestionsTransaction rolls back inserted questions if question_keys insert fails and surfaces Supabase error', async () => {
  let deletedIds: string[] = [];
  const logged: unknown[] = [];

  await assert.rejects(
    async () => {
      await saveQuestionsTransaction(
        {
          insertQuestions: async () => ({
            data: [{ id: 'q-201' }, { id: 'q-202' }],
            error: null,
          }),
          insertQuestionKeys: async () => ({
            error: {
              message: 'new row violates row-level security policy for table "question_keys"',
              details: 'Policy check failed for admin.',
            },
          }),
          deleteQuestionsByIds: async (ids) => {
            deletedIds = ids;
            return { error: null };
          },
        },
        'comp-42',
        [makeDraft({ tempId: '1' }), makeDraft({ tempId: '2' })],
        (_msg, err) => logged.push(err),
      );
    },
    /new row violates row-level security policy for table "question_keys" \(Policy check failed for admin\.\)/,
  );

  assert.deepEqual(deletedIds, ['q-201', 'q-202']);
  assert.equal(logged.length, 1);
});
