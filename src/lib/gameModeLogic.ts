import type {
  CompetitionMode,
  CompetitionStateRow,
  IndividualLeaderboardRow,
  MyStandingData,
  MyStandingTopEntry,
  OpenGameInfo,
  RoundQuestionItem,
} from './types';
import { getNextRoundQuestion } from './liveQuizLogic';

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function asNullableNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === 't' || lower === '1') return true;
    if (lower === 'false' || lower === 'f' || lower === '0') return false;
  }
  if (typeof value === 'number') return value !== 0;
  return fallback;
}

export function normalizeCompetitionMode(raw: unknown): CompetitionMode {
  const s = asString(raw).trim().toLowerCase();
  return s === 'game' ? 'game' : 'teams';
}

export function formatOrdinal(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—';
  const rounded = Math.trunc(n);
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rounded}th`;
  switch (rounded % 10) {
    case 1:
      return `${rounded}st`;
    case 2:
      return `${rounded}nd`;
    case 3:
      return `${rounded}rd`;
    default:
      return `${rounded}th`;
  }
}

export function parseOpenGameResponse(raw: unknown): OpenGameInfo | null {
  if (!raw) return null;
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== 'object') return null;

  const rec = item as Record<string, unknown>;
  const competitionId = asString(rec.competition_id ?? rec.id).trim();
  const name = asString(rec.name ?? rec.competition_name ?? rec.title).trim();

  if (!competitionId && !name) return null;

  const joiningOpen = asBoolean(
    rec.joining_open ?? rec.is_joining_open ?? rec.joinable,
    true,
  );
  const joinable =
    rec.joinable !== undefined
      ? asBoolean(rec.joinable, joiningOpen)
      : joiningOpen;

  const playerCount = asNullableNumber(
    rec.player_count ?? rec.participant_count ?? rec.players_count,
  );

  return {
    competition_id: competitionId,
    name: name || 'Live Game',
    joinable,
    joining_open: joiningOpen,
    player_count: playerCount,
  };
}

export function parseMyStandingResponse(
  raw: unknown,
  currentParticipantId?: string | null,
  currentPlayerName?: string | null,
): MyStandingData | null {
  if (!raw) return null;
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== 'object') return null;

  const rec = item as Record<string, unknown>;

  const myRank = asNullableNumber(
    rec.rank ?? rec.my_rank ?? rec.position ?? rec.my_position,
  );
  const totalPlayers =
    asNullableNumber(
      rec.total_players ??
        rec.total_participants ??
        rec.player_count ??
        rec.total,
    ) ?? 0;
  const myMarks =
    asNullableNumber(
      rec.marks ??
        rec.total_marks ??
        rec.my_marks ??
        rec.points ??
        rec.score ??
        rec.total_score,
    ) ?? 0;

  const myParticipantId =
    asString(rec.participant_id ?? rec.my_participant_id ?? rec.id).trim() ||
    currentParticipantId ||
    null;
  const myName =
    asString(
      rec.name ?? rec.participant_name ?? rec.player_name ?? rec.my_name,
    ).trim() ||
    (currentPlayerName ?? '');

  const rawTop = Array.isArray(rec.top5)
    ? rec.top5
    : Array.isArray(rec.top_5)
      ? rec.top_5
      : Array.isArray(rec.top)
        ? rec.top
        : Array.isArray(rec.leaders)
          ? rec.leaders
          : Array.isArray(rec.leaderboard)
            ? rec.leaderboard
            : [];

  const normalizedNameLower = myName.trim().toLowerCase();

  const top5: MyStandingTopEntry[] = rawTop
    .filter((entry): entry is Record<string, unknown> =>
      Boolean(entry && typeof entry === 'object'),
    )
    .slice(0, 5)
    .map((entry, idx) => {
      const entryId = asString(
        entry.participant_id ?? entry.id,
        `top-${idx + 1}`,
      );
      const entryName = asString(
        entry.name ?? entry.participant_name ?? entry.player_name,
        'Player',
      );
      const entryMarks =
        asNullableNumber(
          entry.marks ??
            entry.total_marks ??
            entry.points ??
            entry.score ??
            entry.total_score,
        ) ?? 0;
      const entryRank =
        asNullableNumber(entry.rank ?? entry.position) ?? idx + 1;

      const explicitMe =
        typeof entry.is_me === 'boolean'
          ? entry.is_me
          : typeof entry.is_current_user === 'boolean'
            ? entry.is_current_user
            : false;

      const matchedById =
        Boolean(myParticipantId) && entryId === myParticipantId;
      const matchedByName =
        !myParticipantId &&
        Boolean(normalizedNameLower) &&
        entryName.trim().toLowerCase() === normalizedNameLower &&
        (myRank === null || entryRank === myRank);

      return {
        rank: entryRank,
        participant_id: entryId,
        name: entryName,
        marks: entryMarks,
        is_me: explicitMe || matchedById || matchedByName,
      };
    });

  if (myRank === null && totalPlayers === 0 && top5.length === 0) {
    return null;
  }

  return {
    rank: myRank,
    total_players: Math.max(totalPlayers, top5.length),
    marks: myMarks,
    participant_id: myParticipantId,
    name: myName,
    top5,
  };
}

export function formatJoinGameError(rawMessage: string | null | undefined): string {
  const msg = (rawMessage ?? '').trim();
  const lower = msg.toLowerCase();

  if (!msg) {
    return 'Could not join the game right now. Please try again.';
  }
  if (
    lower.includes('taken') ||
    lower.includes('already used') ||
    lower.includes('already exists') ||
    lower.includes('duplicate') ||
    lower.includes('unique')
  ) {
    return 'That name is already taken. Try adding a surname or number.';
  }
  if (
    lower.includes('removed') ||
    lower.includes('rejected') ||
    lower.includes('blocked') ||
    lower.includes('banned')
  ) {
    return 'You were removed from this game and cannot rejoin.';
  }
  if (
    lower.includes('closed') ||
    lower.includes('not open') ||
    lower.includes('already started') ||
    lower.includes('no open game') ||
    lower.includes('not joinable')
  ) {
    return 'This game is closed to new players right now.';
  }
  if (
    lower.includes('short') ||
    lower.includes('at least') ||
    lower.includes('empty') ||
    lower.includes('blank') ||
    lower.includes('length')
  ) {
    return 'Please enter a name with at least 2 characters.';
  }
  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('load failed')
  ) {
    return 'Unable to reach the game right now. Check your internet connection.';
  }
  return msg;
}

// --- Game Director (Server-state driven auto-play) ---

export type DirectorActionType =
  | 'none'
  | 'close_and_reveal'
  | 'reveal_only'
  | 'show_leaderboard'
  | 'next_question'
  | 'finish';

export interface DirectorPlan {
  action: DirectorActionType;
  delayMs: number;
  transitionKey: string | null;
  targetRq: RoundQuestionItem | null;
  targetQuestionNumber: number | null;
  statusText: string;
}

export interface DirectorInput {
  mode: CompetitionMode;
  autoPlay: boolean;
  state: CompetitionStateRow | null;
  roundQuestions: RoundQuestionItem[];
  revealSeconds: number;
  leaderboardSeconds: number;
  nowServerMs: number;
}

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function clampPositiveInt(value: number, fallback: number): number {
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.trunc(value);
}

export function computeDirectorPlan(input: DirectorInput): DirectorPlan {
  const {
    mode,
    autoPlay,
    state,
    roundQuestions,
    revealSeconds,
    leaderboardSeconds,
    nowServerMs,
  } = input;

  const sortedQuestions = [...roundQuestions].sort(
    (a, b) => a.position - b.position,
  );
  const total = sortedQuestions.length;

  if (!state) {
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: null,
      targetQuestionNumber: null,
      statusText: 'Waiting to start',
    };
  }

  const currentIdx = state.current_round_question_id
    ? sortedQuestions.findIndex(
        (rq) => rq.id === state.current_round_question_id,
      )
    : -1;
  const currentNum = currentIdx >= 0 ? currentIdx + 1 : 0;
  const nextRq = getNextRoundQuestion(
    sortedQuestions,
    state.current_round_question_id,
  );
  const nextNum =
    nextRq !== null
      ? Math.max(1, sortedQuestions.findIndex((rq) => rq.id === nextRq.id) + 1)
      : null;

  const versionTag =
    state.version !== undefined && state.version !== null
      ? String(state.version)
      : state.updated_at || '0';
  const rqTag = state.current_round_question_id ?? 'none';

  if (mode !== 'game') {
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: null,
      targetQuestionNumber: null,
      statusText: '',
    };
  }

  if (state.phase === 'not_started') {
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: sortedQuestions[0] ?? null,
      targetQuestionNumber: sortedQuestions.length > 0 ? 1 : null,
      statusText: 'Open the lobby so players can join',
    };
  }

  if (state.phase === 'waiting') {
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: sortedQuestions[0] ?? null,
      targetQuestionNumber: sortedQuestions.length > 0 ? 1 : null,
      statusText: 'Lobby is open — press Start game when ready',
    };
  }

  if (state.phase === 'finished') {
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: null,
      targetQuestionNumber: null,
      statusText: 'Game finished',
    };
  }

  if (!autoPlay) {
    if (state.phase === 'question_open' && state.is_paused) {
      return {
        action: 'none',
        delayMs: 0,
        transitionKey: null,
        targetRq: null,
        targetQuestionNumber: null,
        statusText: `Game paused on Question ${currentNum || 1} of ${total}`,
      };
    }
    return {
      action: 'none',
      delayMs: 0,
      transitionKey: null,
      targetRq: null,
      targetQuestionNumber: null,
      statusText: 'Auto-play is paused — use the buttons below or press Resume',
    };
  }

  // 1. Question open: wait until server deadline + 1000ms, then close & reveal
  if (state.phase === 'question_open') {
    if (state.is_paused) {
      return {
        action: 'none',
        delayMs: 0,
        transitionKey: null,
        targetRq: null,
        targetQuestionNumber: null,
        statusText: `Question ${currentNum || 1} of ${total} paused`,
      };
    }

    const deadlineMs = parseIsoMs(state.question_deadline);
    if (deadlineMs === null) {
      return {
        action: 'none',
        delayMs: 0,
        transitionKey: null,
        targetRq: null,
        targetQuestionNumber: null,
        statusText: `Question ${currentNum || 1} of ${total} running`,
      };
    }

    const targetMs = deadlineMs + 1000;
    const delayMs = Math.max(0, targetMs - nowServerMs);
    const secsLeft = Math.max(0, Math.ceil((deadlineMs - nowServerMs) / 1000));

    return {
      action: 'close_and_reveal',
      delayMs,
      transitionKey: `question_open:${versionTag}:${rqTag}`,
      targetRq: null,
      targetQuestionNumber: null,
      statusText:
        secsLeft > 0
          ? `Question ${currentNum || 1} of ${total} running`
          : `Closing Question ${currentNum || 1} of ${total}...`,
    };
  }

  // 2. Question closed: immediately reveal answers
  if (state.phase === 'question_closed') {
    return {
      action: 'reveal_only',
      delayMs: 0,
      transitionKey: `question_closed:${versionTag}:${rqTag}`,
      targetRq: null,
      targetQuestionNumber: null,
      statusText: 'Revealing answers...',
    };
  }

  // 3. Answer revealed (or stats): wait reveal_seconds from updated_at -> show leaderboard
  if (state.phase === 'answer_revealed' || state.phase === 'stats') {
    const waitSec = clampPositiveInt(revealSeconds, 5);
    const updatedMs = parseIsoMs(state.updated_at);
    const delayMs =
      updatedMs !== null
        ? Math.max(0, updatedMs + waitSec * 1000 - nowServerMs)
        : waitSec * 1000;
    const secsLeft = Math.max(0, Math.ceil(delayMs / 1000));

    return {
      action: 'show_leaderboard',
      delayMs,
      transitionKey: `${state.phase}:${versionTag}:${rqTag}`,
      targetRq: null,
      targetQuestionNumber: null,
      statusText:
        secsLeft > 0
          ? `Next: leaderboard in ${secsLeft}s`
          : 'Showing leaderboard...',
    };
  }

  // 4. Leaderboard: wait leaderboard_seconds from updated_at -> next question or finish
  if (state.phase === 'leaderboard') {
    const waitSec = clampPositiveInt(leaderboardSeconds, 6);
    const updatedMs = parseIsoMs(state.updated_at);
    const delayMs =
      updatedMs !== null
        ? Math.max(0, updatedMs + waitSec * 1000 - nowServerMs)
        : waitSec * 1000;
    const secsLeft = Math.max(0, Math.ceil(delayMs / 1000));

    if (nextRq && nextNum !== null) {
      return {
        action: 'next_question',
        delayMs,
        transitionKey: `leaderboard:${versionTag}:${rqTag}`,
        targetRq: nextRq,
        targetQuestionNumber: nextNum,
        statusText:
          secsLeft > 0
            ? `Next: Question ${nextNum} of ${total} in ${secsLeft}s`
            : `Starting Question ${nextNum} of ${total}...`,
      };
    }

    return {
      action: 'finish',
      delayMs,
      transitionKey: `leaderboard:${versionTag}:${rqTag}`,
      targetRq: null,
      targetQuestionNumber: null,
      statusText:
        secsLeft > 0
          ? `Next: final results in ${secsLeft}s`
          : 'Showing final results...',
    };
  }

  return {
    action: 'none',
    delayMs: 0,
    transitionKey: null,
    targetRq: null,
    targetQuestionNumber: null,
    statusText: '',
  };
}

export function isIgnorableDirectorError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('already open') ||
    lower.includes('already scored') ||
    lower.includes('already closed') ||
    lower.includes('already revealed') ||
    lower.includes('not open')
  );
}

// --- Leaderboard rank change helper (for smooth projector up/down arrows) ---

export interface RankChangeInfo {
  direction: 'up' | 'down' | 'same' | 'new';
  delta: number;
}

export function computeRankChanges(
  currentRows: IndividualLeaderboardRow[],
  previousPositions: ReadonlyMap<string, number>,
): Map<string, RankChangeInfo> {
  const result = new Map<string, RankChangeInfo>();
  if (previousPositions.size === 0) {
    for (const row of currentRows) {
      result.set(row.participant_id, { direction: 'same', delta: 0 });
    }
    return result;
  }

  for (const row of currentRows) {
    const prev = previousPositions.get(row.participant_id);
    if (prev === undefined) {
      result.set(row.participant_id, { direction: 'new', delta: 0 });
    } else if (row.position < prev) {
      result.set(row.participant_id, {
        direction: 'up',
        delta: prev - row.position,
      });
    } else if (row.position > prev) {
      result.set(row.participant_id, {
        direction: 'down',
        delta: row.position - prev,
      });
    } else {
      result.set(row.participant_id, { direction: 'same', delta: 0 });
    }
  }
  return result;
}

// --- Part E: Adaptive polling & jitter helpers ---

export function computeJitterMs(
  maxJitterMs = 500,
  randomFn: () => number = Math.random,
): number {
  const boundedMax = Math.max(0, Math.trunc(maxJitterMs));
  if (boundedMax === 0) return 0;
  const r = Math.min(0.999999, Math.max(0, randomFn()));
  return Math.floor(r * (boundedMax + 1));
}

export function computePlayerPollDelayMs(
  realtimeHealthy: boolean,
  randomFn: () => number = Math.random,
): number {
  const baseMs = realtimeHealthy ? 6000 : 2000;
  return baseMs + computeJitterMs(500, randomFn);
}
