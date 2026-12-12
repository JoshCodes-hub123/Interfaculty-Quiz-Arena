import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildOptionStats,
  buildRevealBreakdown,
  normalizeCompetitionState,
  normalizeFacultyLeaderboard,
  normalizeIndividualLeaderboard,
} from './liveQuizLogic';
import { formatSupabaseError, parseStrictCorrectOption } from './questionSave';
import { getDetectedSchema, type DetectedSchema } from './schemaAdapter';
import { getSupabaseClient, supabaseEnv } from './supabase';
import type {
  Competition,
  CompetitionPhase,
  CompetitionStateRow,
  Faculty,
  FacultyLeaderboardRow,
  IndividualLeaderboardRow,
  LeaderboardView,
  OptionLetter,
  OptionStatItem,
  Participant,
  RevealBreakdown,
  RoundQuestionItem,
} from './types';

async function resolveSchema(client: SupabaseClient): Promise<DetectedSchema> {
  const { data } = await client.auth.getSession();
  return getDetectedSchema(
    supabaseEnv.url,
    supabaseEnv.anonKey,
    data.session?.access_token ?? null,
  );
}

export interface LiveControlSnapshot {
  state: CompetitionStateRow;
  roundQuestions: RoundQuestionItem[];
  answeredCount: number;
  acceptedCount: number;
  currentRoundQuestion: RoundQuestionItem | null;
  competitionSettings: {
    mode: Competition['mode'];
    joining_open: boolean;
    auto_play: boolean;
    reveal_seconds: number;
    leaderboard_seconds: number;
  };
}

export interface ProjectorLeaderboardCache {
  key: string;
  individual: IndividualLeaderboardRow[];
  faculty: FacultyLeaderboardRow[];
}

export interface ProjectorSnapshot {
  competition: Competition | null;
  faculties: Faculty[];
  participants: Participant[];
  state: CompetitionStateRow;
  roundQuestions: RoundQuestionItem[];
  currentRoundQuestion: RoundQuestionItem | null;
  answeredCount: number;
  revealBreakdown: RevealBreakdown | null;
  optionStats: OptionStatItem[];
  totalResponses: number;
  individualLeaderboard: IndividualLeaderboardRow[];
  facultyLeaderboard: FacultyLeaderboardRow[];
  leaderboardCacheKey: string | null;
}

function mapCompetitionFromRow(
  activeRaw: Record<string, unknown>,
  schema: DetectedSchema,
): Competition {
  const rawMode = String(activeRaw.mode ?? '').trim().toLowerCase();
  const mode: Competition['mode'] = rawMode === 'game' ? 'game' : 'teams';
  const revealRaw = Number(activeRaw.reveal_seconds);
  const lbRaw = Number(activeRaw.leaderboard_seconds);

  return {
    id: String(activeRaw.id ?? ''),
    name: String(activeRaw[schema.competitions.nameCol] ?? activeRaw.name ?? ''),
    join_code: String(
      activeRaw[schema.competitions.joinCodeCol] ?? activeRaw.join_code ?? '',
    ),
    status: schema.competitions.statusCol
      ? (activeRaw[schema.competitions.statusCol] as string | null) ?? null
      : null,
    mode,
    joining_open:
      typeof activeRaw.joining_open === 'boolean'
        ? activeRaw.joining_open
        : true,
    auto_play:
      typeof activeRaw.auto_play === 'boolean' ? activeRaw.auto_play : true,
    reveal_seconds:
      Number.isInteger(revealRaw) && revealRaw >= 1 && revealRaw <= 60
        ? revealRaw
        : 5,
    leaderboard_seconds:
      Number.isInteger(lbRaw) && lbRaw >= 1 && lbRaw <= 60 ? lbRaw : 6,
    created_at: String(activeRaw.created_at ?? ''),
  };
}

async function fetchRoundQuestionsForCompetition(
  client: SupabaseClient,
  schema: DetectedSchema,
  competitionId: string,
): Promise<RoundQuestionItem[]> {
  const { data: roundsRaw, error: roundsErr } = await client
    .from('rounds')
    .select('*')
    .eq(schema.rounds.competitionIdCol, competitionId);

  if (roundsErr) {
    console.error('[QuizArena] Failed to load rounds:', roundsErr);
    throw new Error('Could not load the quiz round. Please try again.');
  }

  const rounds = (roundsRaw ?? []) as Array<Record<string, unknown>>;
  if (rounds.length === 0) return [];

  const mainRound =
    rounds.find(
      (r) =>
        String(r[schema.rounds.nameCol] ?? r.name ?? r.title ?? '')
          .trim()
          .toLowerCase() === 'main round',
    ) ?? rounds[0];

  const mainRoundId = String(mainRound.id ?? '');
  const mainRoundName = String(
    mainRound[schema.rounds.nameCol] ?? mainRound.name ?? 'Main Round',
  );

  const [rqRes, qRes, qkRes] = await Promise.all([
    client
      .from('round_questions')
      .select('*')
      .eq(schema.round_questions.roundIdCol, mainRoundId)
      .order(schema.round_questions.positionCol, { ascending: true }),
    client
      .from('questions')
      .select('*')
      .eq('competition_id', competitionId),
    client.from('question_keys').select('question_id, correct_option'),
  ]);

  if (rqRes.error) {
    console.error('[QuizArena] Failed to load round_questions:', rqRes.error);
    throw new Error('Could not load the questions for this round.');
  }
  if (qRes.error) {
    console.error('[QuizArena] Failed to load questions:', qRes.error);
    throw new Error('Could not load the competition questions.');
  }

  const questionById = new Map<string, Record<string, unknown>>();
  for (const q of (qRes.data ?? []) as Array<Record<string, unknown>>) {
    questionById.set(String(q.id ?? ''), q);
  }

  const keyByQuestionId = new Map<string, OptionLetter>();
  for (const k of (qkRes.data ?? []) as Array<Record<string, unknown>>) {
    const qId = String(k.question_id ?? '');
    const opt = parseStrictCorrectOption(String(k.correct_option ?? ''));
    if (qId && opt) keyByQuestionId.set(qId, opt);
  }

  const items: RoundQuestionItem[] = [];
  for (const [idx, rq] of (
    (rqRes.data ?? []) as Array<Record<string, unknown>>
  ).entries()) {
    const rqId = String(rq.id ?? '');
    const qId = String(rq[schema.round_questions.questionIdCol] ?? rq.question_id ?? '');
    const q = questionById.get(qId);
    if (!rqId || !q) continue;

    const posRaw = Number(rq[schema.round_questions.positionCol] ?? rq.position ?? idx + 1);
    const marksRaw = Number(q.marks);
    const secRaw = Number(
      (schema.round_questions.secondsCol
        ? rq[schema.round_questions.secondsCol]
        : null) ?? q.time_limit_seconds,
    );

    items.push({
      id: rqId,
      round_id: mainRoundId,
      round_name: mainRoundName,
      question_id: qId,
      position: Number.isFinite(posRaw) ? posRaw : idx + 1,
      text: String(q.text ?? ''),
      options: {
        A: String(q.option_a ?? ''),
        B: String(q.option_b ?? ''),
        C: String(q.option_c ?? ''),
        D: String(q.option_d ?? ''),
      },
      correct_option: keyByQuestionId.get(qId) ?? null,
      marks: Number.isInteger(marksRaw) && marksRaw >= 0 ? marksRaw : 1,
      time_limit_seconds:
        Number.isInteger(secRaw) && secRaw >= 5 && secRaw <= 600 ? secRaw : 30,
    });
  }

  items.sort((a, b) => a.position - b.position);
  return items;
}

async function fetchLeaderboardViews(
  client: SupabaseClient,
  competitionId: string,
): Promise<{
  individual: IndividualLeaderboardRow[];
  faculty: FacultyLeaderboardRow[];
}> {
  const fetchView = async (viewName: string) => {
    const first = await client
      .from(viewName)
      .select('*')
      .eq('competition_id', competitionId);
    if (!first.error) {
      return (first.data ?? []) as Array<Record<string, unknown>>;
    }
    // Fallback if view doesn't expose a competition_id column
    const fallback = await client.from(viewName).select('*');
    if (fallback.error) {
      console.error(`[QuizArena] Failed to read ${viewName}:`, fallback.error);
      return [];
    }
    return (fallback.data ?? []) as Array<Record<string, unknown>>;
  };

  const [indRaw, facRaw] = await Promise.all([
    fetchView('individual_leaderboard'),
    fetchView('faculty_leaderboard'),
  ]);

  return {
    individual: normalizeIndividualLeaderboard(indRaw),
    faculty: normalizeFacultyLeaderboard(facRaw),
  };
}

export async function fetchLeaderboardsForCsv(
  competitionId: string,
): Promise<{
  individual: IndividualLeaderboardRow[];
  faculty: FacultyLeaderboardRow[];
}> {
  const client = getSupabaseClient();
  return fetchLeaderboardViews(client, competitionId);
}

export async function fetchLiveControlSnapshot(
  competitionId: string,
): Promise<LiveControlSnapshot> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  const [compRes, stateRes, roundQuestions, participantsRes] =
    await Promise.all([
      client
        .from('competitions')
        .select('*')
        .eq('id', competitionId)
        .maybeSingle(),
      client
        .from('competition_state')
        .select('*')
        .eq('competition_id', competitionId)
        .maybeSingle(),
      fetchRoundQuestionsForCompetition(client, schema, competitionId),
      client
        .from('participants')
        .select('id')
        .eq(schema.participants.competitionIdCol, competitionId),
    ]);

  if (stateRes.error) {
    console.error('[QuizArena] Failed to load competition_state:', stateRes.error);
    throw new Error('Could not load the live status. Please try again.');
  }

  const state = normalizeCompetitionState(stateRes.data, competitionId);
  const currentRoundQuestion = state.current_round_question_id
    ? roundQuestions.find((rq) => rq.id === state.current_round_question_id) ?? null
    : null;

  const compMapped = compRes.data
    ? mapCompetitionFromRow(compRes.data as Record<string, unknown>, schema)
    : null;

  let answeredCount = 0;
  if (state.current_round_question_id) {
    const { data: subRows, error: subErr } = await client
      .from('submissions')
      .select('id, participant_id')
      .eq('round_question_id', state.current_round_question_id);
    if (!subErr && subRows) {
      const uniqueParticipants = new Set(
        (subRows as Array<Record<string, unknown>>).map((r) =>
          String(r.participant_id ?? r.id ?? ''),
        ),
      );
      answeredCount = uniqueParticipants.size;
    }
  }

  return {
    state,
    roundQuestions,
    answeredCount,
    acceptedCount: (participantsRes.data ?? []).length,
    currentRoundQuestion,
    competitionSettings: {
      mode: compMapped?.mode ?? 'teams',
      joining_open: compMapped?.joining_open ?? true,
      auto_play: compMapped?.auto_play ?? true,
      reveal_seconds: compMapped?.reveal_seconds ?? 5,
      leaderboard_seconds: compMapped?.leaderboard_seconds ?? 6,
    },
  };
}

export async function fetchProjectorSnapshot(
  prevLeaderboardCache?: ProjectorLeaderboardCache | null,
): Promise<ProjectorSnapshot> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  let compQuery = client.from('competitions').select('*');
  if (schema.competitions.hasCreatedAt) {
    compQuery = compQuery.order('created_at', { ascending: false });
  }
  const { data: compRows, error: compErr } = await compQuery;
  if (compErr) {
    console.error('[QuizArena] Projector failed to load competitions:', compErr);
    throw new Error('Could not load the competition right now.');
  }

  const allComps = (compRows ?? []) as Array<Record<string, unknown>>;
  if (allComps.length === 0) {
    return {
      competition: null,
      faculties: [],
      participants: [],
      state: normalizeCompetitionState(null, ''),
      roundQuestions: [],
      currentRoundQuestion: null,
      answeredCount: 0,
      revealBreakdown: null,
      optionStats: [],
      totalResponses: 0,
      individualLeaderboard: [],
      facultyLeaderboard: [],
      leaderboardCacheKey: null,
    };
  }

  const activeRaw =
    allComps.find((row) => {
      if (schema.competitions.isActiveCol) {
        return row[schema.competitions.isActiveCol] === true;
      }
      if (schema.competitions.statusCol) {
        const st = String(row[schema.competitions.statusCol] ?? '').toLowerCase();
        return st === 'active' || st === 'live' || st === 'open';
      }
      return false;
    }) ?? allComps[0];

  const competition = mapCompetitionFromRow(activeRaw, schema);

  let facQuery = client.from('faculties').select('*');
  if (schema.faculties.competitionIdCol) {
    facQuery = facQuery.eq(schema.faculties.competitionIdCol, competition.id);
  }
  facQuery = facQuery.order(schema.faculties.nameCol, { ascending: true });

  let pQuery = client
    .from('participants')
    .select('*')
    .eq(schema.participants.competitionIdCol, competition.id);
  if (schema.participants.hasCreatedAt) {
    pQuery = pQuery.order('created_at', { ascending: true });
  }

  const [stateRes, facRes, pRes, roundQuestions] = await Promise.all([
    client
      .from('competition_state')
      .select(
        'phase, paused, question_deadline, remaining_ms, current_round_question_id, version, leaderboard_view, updated_at',
      )
      .eq('competition_id', competition.id)
      .maybeSingle(),
    facQuery,
    pQuery,
    fetchRoundQuestionsForCompetition(client, schema, competition.id),
  ]);

  if (stateRes.error) {
    throw new Error(stateRes.error.message || 'Could not load quiz state.');
  }

  const faculties: Faculty[] = (
    (facRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id ?? ''),
    competition_id: competition.id,
    name: String(r[schema.faculties.nameCol] ?? r.name ?? ''),
    created_at: String(r.created_at ?? ''),
  }));

  const participants: Participant[] = (
    (pRes.data ?? []) as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id ?? ''),
    competition_id: competition.id,
    faculty_id: (r[schema.participants.facultyIdCol] as string | null) ?? null,
    user_id: schema.participants.userIdCol
      ? (r[schema.participants.userIdCol] as string | null) ?? null
      : null,
    name: String(r[schema.participants.nameCol] ?? r.name ?? ''),
    created_at: String(r.created_at ?? ''),
  }));

  const state = normalizeCompetitionState(stateRes.data, competition.id);
  const currentRoundQuestion = state.current_round_question_id
    ? roundQuestions.find((rq) => rq.id === state.current_round_question_id) ?? null
    : null;

  let submissionRows: Array<Record<string, unknown>> = [];
  let scoreRows: Array<Record<string, unknown>> = [];
  let answeredCount = 0;

  if (state.current_round_question_id) {
    const [subRes, scoreRes] = await Promise.all([
      client
        .from('submissions')
        .select('*')
        .eq('round_question_id', state.current_round_question_id),
      state.phase === 'answer_revealed' || state.phase === 'stats'
        ? client
            .from('scores')
            .select('*')
            .eq('round_question_id', state.current_round_question_id)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (!subRes.error && subRes.data) {
      submissionRows = subRes.data as Array<Record<string, unknown>>;
      const uniqueIds = new Set(
        submissionRows.map((r) => String(r.participant_id ?? r.id ?? '')),
      );
      answeredCount = uniqueIds.size;
    }

    if (!scoreRes.error && scoreRes.data) {
      scoreRows = scoreRes.data as Array<Record<string, unknown>>;
    }
  }

  const revealBreakdown =
    currentRoundQuestion && state.phase === 'answer_revealed'
      ? buildRevealBreakdown(
          participants,
          faculties,
          scoreRows,
          submissionRows,
          currentRoundQuestion.correct_option,
          currentRoundQuestion.options,
        )
      : null;

  const statsBuilt =
    currentRoundQuestion &&
    (state.phase === 'stats' || state.phase === 'answer_revealed')
      ? buildOptionStats(
          submissionRows,
          scoreRows,
          currentRoundQuestion.options,
          currentRoundQuestion.correct_option,
        )
      : { items: [], totalResponses: 0 };

  let individualLeaderboard: IndividualLeaderboardRow[] = [];
  let facultyLeaderboard: FacultyLeaderboardRow[] = [];
  let leaderboardCacheKey: string | null = prevLeaderboardCache?.key ?? null;

  if (state.phase === 'leaderboard' || state.phase === 'finished') {
    const nextCacheKey = `${competition.id}:${state.phase}:${state.current_round_question_id ?? ''}:${state.leaderboard_view}`;
    if (prevLeaderboardCache && prevLeaderboardCache.key === nextCacheKey) {
      individualLeaderboard = prevLeaderboardCache.individual;
      facultyLeaderboard = prevLeaderboardCache.faculty;
      leaderboardCacheKey = nextCacheKey;
    } else {
      const boards = await fetchLeaderboardViews(client, competition.id);
      individualLeaderboard = boards.individual;
      facultyLeaderboard = boards.faculty;
      leaderboardCacheKey = nextCacheKey;
    }
  } else {
    leaderboardCacheKey = null;
  }

  return {
    competition,
    faculties,
    participants,
    state,
    roundQuestions,
    currentRoundQuestion,
    answeredCount,
    revealBreakdown,
    optionStats: statsBuilt.items,
    totalResponses: statsBuilt.totalResponses,
    individualLeaderboard,
    facultyLeaderboard,
    leaderboardCacheKey,
  };
}

// --- Organiser Live Control RPCs ---

export async function adminSetDisplay(
  competitionId: string,
  phase: CompetitionPhase,
  leaderboardView: LeaderboardView | null = null,
): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_set_display', {
    p_comp: competitionId,
    p_phase: phase,
    p_leaderboard_view: leaderboardView,
  });

  if (error) {
    console.error('[QuizArena] admin_set_display failed:', error);
    throw new Error(
      formatSupabaseError(error, 'Could not update the screen right now.'),
    );
  }
}

export async function adminStartQuestion(
  competitionId: string,
  roundQuestionId: string,
): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_start_question', {
    p_comp: competitionId,
    p_rq: roundQuestionId,
  });

  if (error) {
    console.error('[QuizArena] admin_start_question failed:', error);
    throw new Error(
      formatSupabaseError(error, 'Could not start the question right now.'),
    );
  }
}

export async function adminPause(competitionId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_pause', {
    p_comp: competitionId,
  });

  if (error) {
    console.error('[QuizArena] admin_pause failed:', error);
    throw new Error(formatSupabaseError(error, 'Could not pause the timer.'));
  }
}

export async function adminResume(competitionId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_resume', {
    p_comp: competitionId,
  });

  if (error) {
    console.error('[QuizArena] admin_resume failed:', error);
    throw new Error(formatSupabaseError(error, 'Could not resume the timer.'));
  }
}

export async function adminCloseQuestion(competitionId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_close_question', {
    p_comp: competitionId,
  });

  if (error) {
    console.error('[QuizArena] admin_close_question failed:', error);
    throw new Error(formatSupabaseError(error, 'Could not close the question.'));
  }
}

export async function adminRevealAnswer(competitionId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_reveal_answer', {
    p_comp: competitionId,
  });

  if (error) {
    console.error('[QuizArena] admin_reveal_answer failed:', error);
    throw new Error(formatSupabaseError(error, 'Could not show the answers.'));
  }
}
