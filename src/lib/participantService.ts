import {
  formatJoinGameError,
  parseMyStandingResponse,
  parseOpenGameResponse,
} from './gameModeLogic';
import {
  extractRawPhaseFromLiveQuestion,
  normalizeCompetitionState,
  parseJoinInfoResponse,
  parseJoinStatusResponse,
  parseLiveQuestionResponse,
  parseMyResultResponse,
  parseSubmitAnswerResponse,
} from './liveQuizLogic';
import {
  formatAnonymousSignInError,
  isAuthRequiredError,
  isSessionExpired,
  isTransientConnectError,
  normalizeJoinCodeInput,
} from './participantAuthLogic';
import { getSupabaseClient, syncRealtimeAuth } from './supabase';
import type {
  CompetitionStateRow,
  JoinInfo,
  LiveQuestionData,
  MyStandingData,
  OpenGameInfo,
  OptionLetter,
  ParticipantJoinStatus,
  ParticipantResultData,
  SubmitAnswerOutcome,
} from './types';

function friendlyParticipantError(
  rawMessage: string | null | undefined,
  fallback: string,
): string {
  const msg = (rawMessage ?? '').trim();
  if (!msg) return fallback;
  const lower = msg.toLowerCase();
  if (lower.includes('not found') || lower.includes('invalid join') || lower.includes('no competition')) {
    return 'That join code was not found. Please check the code and try again.';
  }
  if (lower.includes('already') && lower.includes('2')) {
    return 'That faculty already has the maximum number of representatives.';
  }
  if (lower.includes('already') && lower.includes('request')) {
    return 'You have already asked to join this competition.';
  }
  if (lower.includes('closed') || lower.includes('expired') || lower.includes('time')) {
    return 'Too late';
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('load failed')) {
    return 'Unable to reach the quiz right now. Check your internet connection.';
  }
  if (lower.includes('anonymous') && lower.includes('disabled')) {
    return formatAnonymousSignInError({ message: msg });
  }
  return `${fallback} (${msg})`;
}

export async function getCurrentSessionUserId(): Promise<string | null> {
  const client = getSupabaseClient();
  const { data } = await client.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function ensureAnonymousSession(): Promise<string> {
  const client = getSupabaseClient();
  const { data: existing } = await client.auth.getSession();

  if (existing.session?.user?.id) {
    if (!isSessionExpired(existing.session.expires_at)) {
      syncRealtimeAuth(existing.session.access_token);
      return existing.session.user.id;
    }
    const { data: refreshed } = await client.auth.refreshSession();
    if (refreshed.session?.user?.id) {
      syncRealtimeAuth(refreshed.session.access_token);
      return refreshed.session.user.id;
    }
    try {
      await client.auth.signOut({ scope: 'local' });
    } catch {
      // Ignore cleanup failures
    }
  }

  let firstAttempt = await client.auth.signInAnonymously();
  if (!firstAttempt.error && firstAttempt.data.user) {
    syncRealtimeAuth(firstAttempt.data.session?.access_token);
    return firstAttempt.data.user.id;
  }

  if (isTransientConnectError(firstAttempt.error)) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    firstAttempt = await client.auth.signInAnonymously();
    if (!firstAttempt.error && firstAttempt.data.user) {
      syncRealtimeAuth(firstAttempt.data.session?.access_token);
      return firstAttempt.data.user.id;
    }
  }

  console.error('[QuizArena] Anonymous sign-in failed:', firstAttempt.error);
  throw new Error(formatAnonymousSignInError(firstAttempt.error));
}

export async function resetParticipantSession(): Promise<string> {
  const client = getSupabaseClient();
  await client.auth.signOut({ scope: 'local' });
  return ensureAnonymousSession();
}

export async function fetchMyJoinStatus(): Promise<ParticipantJoinStatus> {
  const client = getSupabaseClient();
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) {
    return {
      status: 'none',
      request_id: null,
      competition_id: null,
      competition_name: '',
      participant_id: null,
      name: '',
      faculty_id: null,
      faculty_name: '',
    };
  }

  const { data, error } = await client.rpc('my_join_status');
  if (error) {
    if (isAuthRequiredError(error)) {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore cleanup failures
      }
      return {
        status: 'none',
        request_id: null,
        competition_id: null,
        competition_name: '',
        participant_id: null,
        name: '',
        faculty_id: null,
        faculty_name: '',
      };
    }

    console.error('[QuizArena] my_join_status failed:', error);
    throw new Error(
      friendlyParticipantError(
        error.message,
        'Could not check your join status. Please try again.',
      ),
    );
  }

  return parseJoinStatusResponse(data);
}

export async function fetchOpenGame(): Promise<OpenGameInfo | null> {
  const client = getSupabaseClient();
  let { data, error } = await client.rpc('get_open_game');

  if (error && isAuthRequiredError(error)) {
    await ensureAnonymousSession();
    const retry = await client.rpc('get_open_game');
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error('[QuizArena] get_open_game failed:', error);
    throw new Error(
      friendlyParticipantError(
        error.message,
        'Could not check for an open game right now.',
      ),
    );
  }

  return parseOpenGameResponse(data);
}

export async function joinOpenGame(name: string): Promise<void> {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    throw new Error('Please enter a name with at least 2 characters.');
  }

  await ensureAnonymousSession();
  const client = getSupabaseClient();
  const { error } = await client.rpc('join_game', {
    p_name: trimmed,
  });

  if (error) {
    console.error('[QuizArena] join_game failed:', error);
    throw new Error(formatJoinGameError(error.message));
  }
}

export async function fetchJoinInfo(joinCode: string): Promise<JoinInfo> {
  const cleaned = normalizeJoinCodeInput(joinCode);
  if (!cleaned) {
    throw new Error('Please enter the join code.');
  }

  const client = getSupabaseClient();
  let { data, error } = await client.rpc('get_join_info', {
    p_join_code: cleaned,
  });

  // If get_join_info requires an authenticated session in this project, sign in anonymously and retry once
  if (error && isAuthRequiredError(error)) {
    await ensureAnonymousSession();
    const retry = await client.rpc('get_join_info', {
      p_join_code: cleaned,
    });
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error('[QuizArena] get_join_info failed:', error);
    throw new Error(
      friendlyParticipantError(
        error.message,
        'That join code was not found. Please check the code and try again.',
      ),
    );
  }

  const parsed = parseJoinInfoResponse(data, cleaned);
  if (!parsed) {
    throw new Error(
      'That join code was not found. Please check the code and try again.',
    );
  }

  return parsed;
}

export async function submitJoinRequest(
  joinCode: string,
  name: string,
  facultyId: string,
): Promise<void> {
  await ensureAnonymousSession();
  const client = getSupabaseClient();
  const { error } = await client.rpc('request_join', {
    p_join_code: normalizeJoinCodeInput(joinCode),
    p_name: name.trim(),
    p_faculty_id: facultyId,
  });

  if (error) {
    console.error('[QuizArena] request_join failed:', error);
    throw new Error(
      friendlyParticipantError(
        error.message,
        'Could not send your join request. Please try again.',
      ),
    );
  }
}

export interface OwnCompetitionStateResult {
  state: CompetitionStateRow;
  hasRow: boolean;
  rawPhase: string | null;
}

export async function fetchOwnCompetitionState(
  competitionId: string | null,
): Promise<OwnCompetitionStateResult> {
  const client = getSupabaseClient();
  const columns =
    'competition_id, phase, paused, question_deadline, remaining_ms, current_round_question_id, version, leaderboard_view, updated_at';

  let data: Record<string, unknown> | null = null;
  let error: { message?: string } | null = null;

  if (competitionId) {
    const res = await client
      .from('competition_state')
      .select(columns)
      .eq('competition_id', competitionId)
      .maybeSingle();
    data = (res.data as Record<string, unknown> | null) ?? null;
    error = res.error;
  }

  // Fallback: RLS already scopes competition_state to the participant's own competition row
  if (!error && !data) {
    const fallbackRes = await client
      .from('competition_state')
      .select(columns)
      .limit(1)
      .maybeSingle();
    data = (fallbackRes.data as Record<string, unknown> | null) ?? null;
    error = fallbackRes.error;
  }

  if (error) {
    console.error('[QuizArena] competition_state read failed:', error);
    throw new Error(error.message || 'Could not check the quiz screen right now.');
  }

  const rawPhase =
    data && typeof data.phase === 'string' && data.phase.trim()
      ? data.phase.trim()
      : null;

  return {
    state: normalizeCompetitionState(data, competitionId ?? ''),
    hasRow: Boolean(data),
    rawPhase,
  };
}

export interface LiveQuestionFetchResult {
  question: LiveQuestionData | null;
  inferredPhase: CompetitionStateRow['phase'] | null;
  rawKeys: string | null;
}

export async function fetchLiveQuestionDetailed(): Promise<LiveQuestionFetchResult> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('get_live_question');

  if (error) {
    console.error('[QuizArena] get_live_question failed:', error);
    throw new Error(error.message || 'Could not load the current question.');
  }

  const question = parseLiveQuestionResponse(data);
  const inferredPhase = extractRawPhaseFromLiveQuestion(data);

  let rawKeys: string | null = null;
  if (!question && data && typeof data === 'object') {
    const sample = Array.isArray(data) ? data[0] : data;
    if (sample && typeof sample === 'object') {
      const keys = Object.keys(sample as Record<string, unknown>);
      if (keys.length > 0) {
        rawKeys = keys.slice(0, 8).join(',');
      }
    }
  }

  return { question, inferredPhase, rawKeys };
}

export async function fetchLiveQuestion(): Promise<LiveQuestionData | null> {
  const res = await fetchLiveQuestionDetailed();
  return res.question;
}

export async function submitParticipantAnswer(
  option: OptionLetter,
): Promise<SubmitAnswerOutcome> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('submit_answer', {
    p_option: option,
  });

  if (error) {
    console.error('[QuizArena] submit_answer failed:', error);
    const lower = (error.message ?? '').toLowerCase();
    if (
      lower.includes('closed') ||
      lower.includes('late') ||
      lower.includes('time') ||
      lower.includes('expired')
    ) {
      return { status: 'closed' };
    }
    if (lower.includes('already') || lower.includes('duplicate')) {
      return { status: 'already_submitted' };
    }
    throw new Error('Could not submit your answer. Please try again.');
  }

  return parseSubmitAnswerResponse(data);
}

export async function fetchMyResult(): Promise<ParticipantResultData | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('get_my_result');

  if (error) {
    console.error('[QuizArena] get_my_result failed:', error);
    throw new Error('Could not load your answer result right now.');
  }

  return parseMyResultResponse(data);
}

export async function fetchMyStanding(
  participantId?: string | null,
  playerName?: string | null,
): Promise<MyStandingData | null> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('get_my_standing');

  if (error) {
    console.error('[QuizArena] get_my_standing failed:', error);
    return null;
  }

  return parseMyStandingResponse(data, participantId, playerName);
}
