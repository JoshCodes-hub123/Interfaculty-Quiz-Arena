import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOptionStats,
  buildResultsCsv,
  buildRevealBreakdown,
  computeCountdownOverlayStep,
  extractPresenceStatus,
  formatCountdownSeconds,
  getNextRoundQuestion,
  getPhaseLabel,
  normalizeCompetitionState,
  parseCountdownBroadcast,
  parseJoinInfoResponse,
  parseJoinStatusResponse,
  parseLiveQuestionResponse,
  parseMyResultResponse,
  parseSubmitAnswerResponse,
} from './liveQuizLogic';
import type { Faculty, Participant, RoundQuestionItem } from './types';

test('normalizeCompetitionState handles exact phases, question_deadline, and paused remaining_ms', () => {
  const open = normalizeCompetitionState({
    competition_id: 'c1',
    phase: 'question_open',
    current_round_question_id: 'rq-1',
    question_deadline: '2026-12-11T21:00:00Z',
    remaining_ms: null,
    is_paused: false,
  });
  assert.equal(open.phase, 'question_open');
  assert.equal(open.is_paused, false);
  assert.equal(open.current_round_question_id, 'rq-1');
  assert.equal(open.question_deadline, '2026-12-11T21:00:00Z');
  assert.equal(getPhaseLabel(open), 'Question running');

  const paused = normalizeCompetitionState({
    competition_id: 'c1',
    phase: 'question_open',
    current_round_question_id: 'rq-1',
    question_deadline: null,
    remaining_ms: 14200,
  });
  assert.equal(paused.phase, 'question_open');
  assert.equal(paused.is_paused, true);
  assert.equal(paused.remaining_ms, 14200);
  assert.equal(getPhaseLabel(paused), 'Question paused');
});

test('parseJoinInfoResponse handles both object-with-faculties and row-per-faculty formats', () => {
  const obj = parseJoinInfoResponse({
    competition_id: 'c1',
    competition_name: 'Interfaculty Quiz 2026',
    join_code: 'QZ2026',
    faculties: [
      { id: 'f1', name: 'Science' },
      { id: 'f2', name: 'Engineering' },
    ],
  });
  assert.equal(obj?.competition_name, 'Interfaculty Quiz 2026');
  assert.equal(obj?.faculties.length, 2);

  const rows = parseJoinInfoResponse(
    [
      {
        competition_id: 'c1',
        competition_name: 'Interfaculty Quiz 2026',
        faculty_id: 'f1',
        faculty_name: 'Science',
      },
      {
        competition_id: 'c1',
        competition_name: 'Interfaculty Quiz 2026',
        faculty_id: 'f2',
        faculty_name: 'Law',
      },
    ],
    'QZ2026',
  );
  assert.equal(rows?.faculties.length, 2);
  assert.equal(rows?.faculties[1].name, 'Law');
});

test('parseJoinStatusResponse parses pending, accepted, rejected, and none', () => {
  assert.equal(parseJoinStatusResponse(null).status, 'none');
  const accepted = parseJoinStatusResponse({
    status: 'accepted',
    competition_id: 'c1',
    competition_name: 'Quiz',
    participant_id: 'p1',
    name: 'Ada',
    faculty_name: 'Science',
  });
  assert.equal(accepted.status, 'accepted');
  assert.equal(accepted.participant_id, 'p1');

  const rejected = parseJoinStatusResponse([{ status: 'rejected' }]);
  assert.equal(rejected.status, 'rejected');
});

test('parseLiveQuestionResponse restores locked my_answer and parses submit/result outcomes', () => {
  const q = parseLiveQuestionResponse({
    round_question_id: 'rq-3',
    round_name: 'Main Round',
    question_number: 3,
    total_questions: 10,
    text: 'Capital of Kenya?',
    option_a: 'Nairobi',
    option_b: 'Kampala',
    option_c: 'Kigali',
    option_d: 'Dodoma',
    marks: 2,
    time_limit_seconds: 30,
    question_deadline: '2026-12-11T21:00:30Z',
    my_answer: 'a',
  });
  assert.equal(q?.question_number, 3);
  assert.equal(q?.total_questions, 10);
  assert.equal(q?.my_answer, 'A');

  assert.equal(parseSubmitAnswerResponse('accepted').status, 'accepted');
  assert.equal(parseSubmitAnswerResponse({ status: 'closed' }).status, 'closed');

  const res = parseMyResultResponse({
    is_correct: true,
    marks_awarded: 2,
    correct_option: 'A',
    my_answer: 'A',
    option_a: 'Nairobi',
  });
  assert.equal(res?.is_correct, true);
  assert.equal(res?.marks_awarded, 2);
  assert.equal(res?.correct_option_text, 'Nairobi');
});

test('getNextRoundQuestion advances strictly by position and returns null after last question', () => {
  const rqs: RoundQuestionItem[] = [
    {
      id: 'rq-2',
      round_id: 'r1',
      round_name: 'Main Round',
      question_id: 'q2',
      position: 2,
      text: 'Q2',
      options: { A: '1', B: '2', C: '3', D: '4' },
      correct_option: 'B',
      marks: 1,
      time_limit_seconds: 30,
    },
    {
      id: 'rq-1',
      round_id: 'r1',
      round_name: 'Main Round',
      question_id: 'q1',
      position: 1,
      text: 'Q1',
      options: { A: '1', B: '2', C: '3', D: '4' },
      correct_option: 'A',
      marks: 1,
      time_limit_seconds: 30,
    },
  ];

  assert.equal(getNextRoundQuestion(rqs, null)?.id, 'rq-1');
  assert.equal(getNextRoundQuestion(rqs, 'rq-1')?.id, 'rq-2');
  assert.equal(getNextRoundQuestion(rqs, 'rq-2'), null);
});

test('buildRevealBreakdown groups correct/wrong rows and puts unanswered in No answer', () => {
  const faculties: Faculty[] = [
    { id: 'f1', competition_id: 'c1', name: 'Science', created_at: '' },
    { id: 'f2', competition_id: 'c1', name: 'Law', created_at: '' },
  ];
  const participants: Participant[] = [
    { id: 'p1', competition_id: 'c1', faculty_id: 'f1', user_id: null, name: 'Ada', created_at: '' },
    { id: 'p2', competition_id: 'c1', faculty_id: 'f2', user_id: null, name: 'Tunde', created_at: '' },
    { id: 'p3', competition_id: 'c1', faculty_id: 'f1', user_id: null, name: 'Chidi', created_at: '' },
  ];
  const scores = [
    { participant_id: 'p1', selected_option: 'B', is_correct: true, marks_awarded: 2 },
    { participant_id: 'p2', selected_option: 'C', is_correct: false, marks_awarded: 0 },
  ];

  const breakdown = buildRevealBreakdown(
    participants,
    faculties,
    scores,
    [],
    'B',
    { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
  );

  assert.equal(breakdown.correctCount, 1);
  assert.equal(breakdown.wrongCount, 1);
  assert.equal(breakdown.noAnswerCount, 1);
  assert.equal(breakdown.answeredRows[0].name, 'Ada');
  assert.equal(breakdown.answeredRows[0].is_correct, true);
  assert.equal(breakdown.answeredRows[1].name, 'Tunde');
  assert.equal(breakdown.answeredRows[1].is_correct, false);
  assert.equal(breakdown.noAnswerRows[0].name, 'Chidi');

  const stats = buildOptionStats(
    [
      { participant_id: 'p1', selected_option: 'B' },
      { participant_id: 'p2', selected_option: 'C' },
    ],
    scores,
    { A: 'One', B: 'Two', C: 'Three', D: 'Four' },
    'B',
  );
  assert.equal(stats.totalResponses, 2);
  assert.equal(stats.items.find((i) => i.option === 'B')?.percentage, 50);
  assert.equal(stats.items.find((i) => i.option === 'B')?.isCorrect, true);
});

test('buildResultsCsv outputs clean Faculty and Individual totals with CSV quoting', () => {
  const csv = buildResultsCsv(
    'Annual Quiz, 2026',
    [{ position: 1, faculty_id: 'f1', faculty_name: 'Science', marks: 14 }],
    [{ position: 1, participant_id: 'p1', name: 'Ada, Jr.', faculty_name: 'Science', marks: 8 }],
  );

  assert.ok(csv.includes('"Annual Quiz, 2026"'));
  assert.ok(csv.includes('Faculty Totals\r\nPosition,Faculty,Marks\r\n1,Science,14'));
  assert.ok(csv.includes('Individual Totals\r\nPosition,Name,Faculty,Marks\r\n1,"Ada, Jr.",Science,8'));
  assert.equal(formatCountdownSeconds(65000), '1:05');
  assert.equal(formatCountdownSeconds(9200), '10');
});

test('extractPresenceStatus separates online and ready participant IDs', () => {
  const { onlineIds, readyIds } = extractPresenceStatus({
    'p-1': [{ participant_id: 'p-1', ready: true }],
    'p-2': [{ participant_id: 'p-2', ready: false }],
    'p-3': [{ participant_id: 'p-3' }],
  });

  assert.equal(onlineIds.has('p-1'), true);
  assert.equal(onlineIds.has('p-2'), true);
  assert.equal(onlineIds.has('p-3'), true);
  assert.equal(readyIds.has('p-1'), true);
  assert.equal(readyIds.has('p-2'), false);
  assert.equal(readyIds.has('p-3'), false);
});

test('parseCountdownBroadcast and computeCountdownOverlayStep produce 3, 2, 1, GO! in sync with server time', () => {
  const parsed = parseCountdownBroadcast({
    payload: {
      target_server_ms: 10_000,
      question_number: 2,
      round_question_id: 'rq-2',
      duration_ms: 3000,
    },
  });
  assert.equal(parsed?.target_server_ms, 10_000);
  assert.equal(parsed?.question_number, 2);
  assert.equal(parsed?.round_question_id, 'rq-2');

  assert.equal(computeCountdownOverlayStep(10_000, 7_100), '3');
  assert.equal(computeCountdownOverlayStep(10_000, 8_200), '2');
  assert.equal(computeCountdownOverlayStep(10_000, 9_500), '1');
  assert.equal(computeCountdownOverlayStep(10_000, 10_200), 'GO!');
  assert.equal(computeCountdownOverlayStep(10_000, 10_800), null);
});

test('parseLiveQuestionResponse handles nested question objects, string question keys, and JSON options', () => {
  const nested = parseLiveQuestionResponse({
    phase: 'question_open',
    round_question_id: 'rq-nested',
    question: {
      text: 'Capital of France?',
      options: { A: 'Berlin', B: 'Paris', C: 'Rome', D: 'Madrid' },
      marks: 5,
    },
    question_deadline: '2026-12-12T10:00:30Z',
    my_answer: 'B',
  });
  assert.ok(nested);
  assert.equal(nested.round_question_id, 'rq-nested');
  assert.equal(nested.text, 'Capital of France?');
  assert.equal(nested.options.B, 'Paris');
  assert.equal(nested.my_answer, 'B');

  const stringQ = parseLiveQuestionResponse({
    id: 'rq-str',
    question: 'Speed of light?',
    options: ['3e8 m/s', '3e6 m/s', '1e8 m/s', '9.8 m/s'],
  });
  assert.ok(stringQ);
  assert.equal(stringQ.text, 'Speed of light?');
  assert.equal(stringQ.options.A, '3e8 m/s');

  assert.equal(parseLiveQuestionResponse({ active: false, phase: 'waiting' }), null);
  assert.equal(parseLiveQuestionResponse({ phase: 'waiting', round_question_id: 'x' }), null);
});
