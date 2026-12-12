import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateJoinCode,
  parseFacultiesList,
  parseQuestionsFromTableRows,
  parseQuestionsFromText,
  validateDraftQuestion,
} from './questionParser';

test('parseQuestionsFromText handles varied numbering, option styles, answers, marks, and time', () => {
  const input = `
1. What is the chemical symbol for gold? (2 marks, 45s)
A) Ag
B) Au
C) Gd
D) Go
Answer: B

Q2) Which planet is closest to the Sun?
a. Venus
b. Earth
c. Mercury
d. Mars
Ans - C
Marks: 3
Seconds: 20

3) Capital of Kenya?
A) Nairobi  B) Kampala  C) Kigali  D) Dodoma
Correct: Nairobi
  `;

  const parsed = parseQuestionsFromText(input, { marks: 1, seconds: 30 });
  assert.equal(parsed.length, 3);

  assert.equal(parsed[0].prompt, 'What is the chemical symbol for gold?');
  assert.equal(parsed[0].options.B, 'Au');
  assert.equal(parsed[0].correctOption, 'B');
  assert.equal(parsed[0].marks, 2);
  assert.equal(parsed[0].seconds, 45);
  assert.equal(parsed[0].marksOverridden, true);
  assert.equal(parsed[0].secondsOverridden, true);

  assert.equal(parsed[1].prompt, 'Which planet is closest to the Sun?');
  assert.equal(parsed[1].options.C, 'Mercury');
  assert.equal(parsed[1].correctOption, 'C');
  assert.equal(parsed[1].marks, 3);
  assert.equal(parsed[1].seconds, 20);

  assert.equal(parsed[2].prompt, 'Capital of Kenya?');
  assert.equal(parsed[2].options.A, 'Nairobi');
  assert.equal(parsed[2].options.D, 'Dodoma');
  assert.equal(parsed[2].correctOption, 'A');
  assert.equal(parsed[2].marks, 1);
  assert.equal(parsed[2].seconds, 30);
});

test('parseQuestionsFromText flags missing answers and missing options in validation', () => {
  const input = `
1. Which gas do plants absorb?
A) Oxygen
B) Carbon dioxide
C) Nitrogen
  `;

  const parsed = parseQuestionsFromText(input, { marks: 1, seconds: 30 });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].correctOption, null);
  assert.equal(parsed[0].options.D, '');

  const validation = validateDraftQuestion(parsed[0]);
  assert.equal(validation.valid, false);
  assert.ok(validation.issues.some((i) => i.includes('option D')));
  assert.ok(validation.issues.some((i) => i.includes('correct answer')));
});

test('parseQuestionsFromTableRows parses structured CSV/XLSX tables with flexible headers', () => {
  const rows = [
    ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Answer', 'Marks', 'Time'],
    ['2 + 2 = ?', '3', '4', '5', '6', 'B', '2', '15'],
    ['Largest ocean?', 'Atlantic', 'Indian', 'Pacific', 'Arctic', 'Pacific', '', ''],
  ];

  const parsed = parseQuestionsFromTableRows(rows, { marks: 1, seconds: 30 });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].correctOption, 'B');
  assert.equal(parsed[0].marks, 2);
  assert.equal(parsed[0].seconds, 15);
  assert.equal(parsed[1].correctOption, 'C');
  assert.equal(parsed[1].marks, 1);
  assert.equal(parsed[1].seconds, 30);
});

test('parseFacultiesList trims, drops blanks, and deduplicates case-insensitively', () => {
  const list = parseFacultiesList('  Science \n\nEngineering\nscience\n  Law  ');
  assert.deepEqual(list, ['Science', 'Engineering', 'Law']);
});

test('generateJoinCode creates clean uppercase code of requested length', () => {
  const code = generateJoinCode(6);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-Z0-9]{6}$/);
});

test('validateDraftQuestion accepts 0 marks and seconds 5..600, rejects decimals and out-of-range values', () => {
  const base = {
    tempId: 't1',
    prompt: 'Sample question?',
    options: { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
    correctOption: 'A' as const,
    marks: 0,
    seconds: 600,
    marksOverridden: true,
    secondsOverridden: true,
  };
  assert.equal(validateDraftQuestion(base).valid, true);
  assert.equal(validateDraftQuestion({ ...base, marks: -1 }).valid, false);
  assert.equal(validateDraftQuestion({ ...base, marks: 1.5 }).valid, false);
  assert.equal(validateDraftQuestion({ ...base, seconds: 4 }).valid, false);
  assert.equal(validateDraftQuestion({ ...base, seconds: 601 }).valid, false);
  assert.equal(validateDraftQuestion({ ...base, seconds: 30.5 }).valid, false);
});

