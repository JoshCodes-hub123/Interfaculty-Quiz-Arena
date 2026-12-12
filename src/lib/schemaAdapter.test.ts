import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSchemaFromColumns,
  extractColumnsFromOpenApi,
  isFacultyLimitError,
} from './schemaAdapter';

test('buildSchemaFromColumns detects separate option columns vs json options cleanly', () => {
  const doc = {
    definitions: {
      competitions: {
        properties: { id: {}, title: {}, join_code: {}, is_active: {}, created_at: {} },
      },
      questions: {
        properties: {
          id: {},
          competition_id: {},
          body: {},
          option_a: {},
          option_b: {},
          option_c: {},
          option_d: {},
          points: {},
          duration_seconds: {},
        },
      },
      question_keys: {
        properties: { question_id: {}, answer: {} },
      },
      rounds: {
        properties: { id: {}, competition_id: {}, title: {}, order_index: {} },
      },
      round_questions: {
        properties: { id: {}, round_id: {}, question_id: {}, position: {} },
      },
    },
  };

  const map = extractColumnsFromOpenApi(doc);
  const schema = buildSchemaFromColumns(map);

  assert.equal(schema.competitions.nameCol, 'title');
  assert.equal(schema.competitions.isActiveCol, 'is_active');
  assert.equal(schema.questions.promptCol, 'body');
  assert.equal(schema.questions.optionsMode, 'columns');
  assert.equal(schema.questions.marksCol, 'points');
  assert.equal(schema.questions.secondsCol, 'duration_seconds');
  assert.equal(schema.question_keys.answerCol, 'answer');
  assert.equal(schema.rounds.nameCol, 'title');
  assert.equal(schema.round_questions.positionCol, 'position');
});

test('isFacultyLimitError recognizes faculty 2-representative errors', () => {
  assert.equal(isFacultyLimitError('Faculty already has 2 representatives'), true);
  assert.equal(isFacultyLimitError('Max 2 reps per faculty reached'), true);
  assert.equal(isFacultyLimitError('Network timeout'), false);
});
