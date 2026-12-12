import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDirectorPlan,
  computeJitterMs,
  computePlayerPollDelayMs,
  computeRankChanges,
  formatJoinGameError,
  formatOrdinal,
  isIgnorableDirectorError,
  normalizeCompetitionMode,
  parseMyStandingResponse,
  parseOpenGameResponse,
} from './gameModeLogic';
import type { CompetitionStateRow, RoundQuestionItem } from './types';

function makeRq(id: string, position: number): RoundQuestionItem {
  return {
    id,
    round_id: 'r-1',
    round_name: 'Main Round',
    question_id: `q-${position}`,
    position,
    text: `Question ${position}`,
    options: { A: '1', B: '2', C: '3', D: '4' },
    correct_option: 'A',
    marks: 1,
    time_limit_seconds: 20,
  };
}

function makeState(overrides: Partial<CompetitionStateRow>): CompetitionStateRow {
  return {
    competition_id: 'comp-1',
    phase: 'waiting',
    current_round_question_id: null,
    leaderboard_view: 'individual',
    question_deadline: null,
    remaining_ms: null,
    is_paused: false,
    version: 1,
    updated_at: '2026-12-12T10:00:00.000Z',
    ...overrides,
  };
}

test('normalizeCompetitionMode defaults legacy values to teams and recognizes game', () => {
  assert.equal(normalizeCompetitionMode('game'), 'game');
  assert.equal(normalizeCompetitionMode('GAME'), 'game');
  assert.equal(normalizeCompetitionMode('teams'), 'teams');
  assert.equal(normalizeCompetitionMode(null), 'teams');
  assert.equal(normalizeCompetitionMode(undefined), 'teams');
});

test('formatOrdinal handles 1st, 2nd, 3rd, teens, and 21st+', () => {
  assert.equal(formatOrdinal(1), '1st');
  assert.equal(formatOrdinal(2), '2nd');
  assert.equal(formatOrdinal(3), '3rd');
  assert.equal(formatOrdinal(4), '4th');
  assert.equal(formatOrdinal(11), '11th');
  assert.equal(formatOrdinal(12), '12th');
  assert.equal(formatOrdinal(13), '13th');
  assert.equal(formatOrdinal(21), '21st');
  assert.equal(formatOrdinal(42), '42nd');
});

test('parseOpenGameResponse handles null, object, and array shapes', () => {
  assert.equal(parseOpenGameResponse(null), null);
  assert.equal(parseOpenGameResponse([]), null);

  const open = parseOpenGameResponse({
    competition_id: 'c-1',
    name: 'Friday Trivia',
    joinable: true,
    joining_open: true,
    player_count: 14,
  });
  assert.deepEqual(open, {
    competition_id: 'c-1',
    name: 'Friday Trivia',
    joinable: true,
    joining_open: true,
    player_count: 14,
  });

  const closed = parseOpenGameResponse([
    { id: 'c-2', competition_name: 'Hall Show', joinable: false },
  ]);
  assert.equal(closed?.competition_id, 'c-2');
  assert.equal(closed?.name, 'Hall Show');
  assert.equal(closed?.joinable, false);
});

test('parseMyStandingResponse parses rank, total, marks, and marks own row in top5', () => {
  const standing = parseMyStandingResponse(
    {
      rank: 3,
      total_players: 42,
      marks: 12,
      participant_id: 'p-3',
      name: 'Maya',
      top5: [
        { rank: 1, participant_id: 'p-1', name: 'Leo', marks: 18 },
        { rank: 2, participant_id: 'p-2', name: 'Tunde', marks: 15 },
        { rank: 3, participant_id: 'p-3', name: 'Maya', marks: 12 },
        { rank: 4, participant_id: 'p-4', name: 'Zara', marks: 10 },
        { rank: 5, participant_id: 'p-5', name: 'Owen', marks: 8 },
      ],
    },
    'p-3',
    'Maya',
  );

  assert.ok(standing);
  assert.equal(standing.rank, 3);
  assert.equal(standing.total_players, 42);
  assert.equal(standing.marks, 12);
  assert.equal(standing.top5.length, 5);
  assert.equal(standing.top5[2].is_me, true);
  assert.equal(standing.top5[0].is_me, false);
});

test('formatJoinGameError returns friendly plain-language messages', () => {
  assert.match(formatJoinGameError('Name already taken'), /already taken/i);
  assert.match(formatJoinGameError('Player was removed'), /removed/i);
  assert.match(formatJoinGameError('Joining is closed'), /closed/i);
  assert.match(formatJoinGameError('Name too short'), /at least 2/i);
});

test('computeDirectorPlan computes exact server-synced delays across all phases', () => {
  const rqs = [makeRq('rq-1', 1), makeRq('rq-2', 2)];
  const baseMs = Date.parse('2026-12-12T10:00:00.000Z');

  // question_open: deadline is +10s, so close_and_reveal fires at +11s
  const openPlan = computeDirectorPlan({
    mode: 'game',
    autoPlay: true,
    state: makeState({
      phase: 'question_open',
      current_round_question_id: 'rq-1',
      question_deadline: new Date(baseMs + 10_000).toISOString(),
      version: 3,
    }),
    roundQuestions: rqs,
    revealSeconds: 5,
    leaderboardSeconds: 6,
    nowServerMs: baseMs,
  });
  assert.equal(openPlan.action, 'close_and_reveal');
  assert.equal(openPlan.delayMs, 11_000);
  assert.equal(openPlan.transitionKey, 'question_open:3:rq-1');
  assert.equal(openPlan.statusText, 'Question 1 of 2 running');

  // answer_revealed: 2s elapsed out of 5s -> 3s remaining to leaderboard
  const revealPlan = computeDirectorPlan({
    mode: 'game',
    autoPlay: true,
    state: makeState({
      phase: 'answer_revealed',
      current_round_question_id: 'rq-1',
      updated_at: new Date(baseMs).toISOString(),
      version: 4,
    }),
    roundQuestions: rqs,
    revealSeconds: 5,
    leaderboardSeconds: 6,
    nowServerMs: baseMs + 2000,
  });
  assert.equal(revealPlan.action, 'show_leaderboard');
  assert.equal(revealPlan.delayMs, 3000);
  assert.equal(revealPlan.statusText, 'Next: leaderboard in 3s');

  // leaderboard on question 1 of 2: 2s elapsed out of 6s -> next_question rq-2 in 4s
  const lbNextPlan = computeDirectorPlan({
    mode: 'game',
    autoPlay: true,
    state: makeState({
      phase: 'leaderboard',
      current_round_question_id: 'rq-1',
      updated_at: new Date(baseMs).toISOString(),
      version: 5,
    }),
    roundQuestions: rqs,
    revealSeconds: 5,
    leaderboardSeconds: 6,
    nowServerMs: baseMs + 2000,
  });
  assert.equal(lbNextPlan.action, 'next_question');
  assert.equal(lbNextPlan.delayMs, 4000);
  assert.equal(lbNextPlan.targetRq?.id, 'rq-2');
  assert.equal(lbNextPlan.targetQuestionNumber, 2);
  assert.equal(lbNextPlan.statusText, 'Next: Question 2 of 2 in 4s');

  // leaderboard on last question (rq-2): finish in 6s
  const lbFinishPlan = computeDirectorPlan({
    mode: 'game',
    autoPlay: true,
    state: makeState({
      phase: 'leaderboard',
      current_round_question_id: 'rq-2',
      updated_at: new Date(baseMs).toISOString(),
      version: 9,
    }),
    roundQuestions: rqs,
    revealSeconds: 5,
    leaderboardSeconds: 6,
    nowServerMs: baseMs,
  });
  assert.equal(lbFinishPlan.action, 'finish');
  assert.equal(lbFinishPlan.delayMs, 6000);
  assert.equal(lbFinishPlan.statusText, 'Next: final results in 6s');

  // autoPlay false pauses transitions cleanly
  const pausedPlan = computeDirectorPlan({
    mode: 'game',
    autoPlay: false,
    state: makeState({
      phase: 'answer_revealed',
      current_round_question_id: 'rq-1',
      version: 4,
    }),
    roundQuestions: rqs,
    revealSeconds: 5,
    leaderboardSeconds: 6,
    nowServerMs: baseMs,
  });
  assert.equal(pausedPlan.action, 'none');
});

test('isIgnorableDirectorError catches already open / already scored responses', () => {
  assert.equal(isIgnorableDirectorError('Question is already open'), true);
  assert.equal(isIgnorableDirectorError('Round question already scored'), true);
  assert.equal(isIgnorableDirectorError('Permission denied'), false);
});

test('computeRankChanges tracks up, down, same, and new entries', () => {
  const prev = new Map<string, number>([
    ['p-1', 1],
    ['p-2', 3],
    ['p-3', 2],
  ]);
  const changes = computeRankChanges(
    [
      { position: 1, participant_id: 'p-2', name: 'B', faculty_name: '', marks: 10 },
      { position: 2, participant_id: 'p-1', name: 'A', faculty_name: '', marks: 9 },
      { position: 3, participant_id: 'p-3', name: 'C', faculty_name: '', marks: 8 },
      { position: 4, participant_id: 'p-4', name: 'D', faculty_name: '', marks: 5 },
    ],
    prev,
  );
  assert.deepEqual(changes.get('p-2'), { direction: 'up', delta: 2 });
  assert.deepEqual(changes.get('p-1'), { direction: 'down', delta: 1 });
  assert.deepEqual(changes.get('p-3'), { direction: 'down', delta: 1 });
  assert.deepEqual(changes.get('p-4'), { direction: 'new', delta: 0 });
});

test('adaptive polling uses 6s + jitter when realtime is healthy and 2s + jitter when down', () => {
  assert.equal(computeJitterMs(500, () => 0), 0);
  assert.equal(computeJitterMs(500, () => 0.9999), 500);
  assert.equal(computePlayerPollDelayMs(true, () => 0.5), 6250);
  assert.equal(computePlayerPollDelayMs(false, () => 0.5), 2250);
});
