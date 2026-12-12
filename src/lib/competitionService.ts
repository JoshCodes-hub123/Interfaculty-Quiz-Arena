import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJoinCode } from './questionParser';
import {
  formatSupabaseError,
  parseStrictCorrectOption,
  saveQuestionsInBatches,
  validateQuestionInputForSave,
} from './questionSave';
import {
  getDetectedSchema,
  isFacultyLimitError,
  type DetectedSchema,
} from './schemaAdapter';
import { getSupabaseClient, supabaseEnv } from './supabase';
import {
  type Competition,
  type DraftQuestion,
  type Faculty,
  type JoinRequest,
  type OptionLetter,
  type Participant,
  type Round,
  type SavedQuestion,
} from './types';

export interface ActiveCompetitionSnapshot {
  competition: Competition | null;
  faculties: Faculty[];
  questions: SavedQuestion[];
  pendingRequests: JoinRequest[];
  participants: Participant[];
  mainRound: Round | null;
  mainRoundQuestionCount: number;
  hasScores: boolean;
}

async function resolveSchema(client: SupabaseClient): Promise<DetectedSchema> {
  const { data } = await client.auth.getSession();
  return getDetectedSchema(
    supabaseEnv.url,
    supabaseEnv.anonKey,
    data.session?.access_token ?? null,
  );
}

function makeFacultyCode(name: string, index: number): string {
  const letters = name
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase())
    .join('')
    .slice(0, 4);
  return letters.length >= 2 ? letters : `F${index + 1}`;
}

function mapCompetitionRow(
  row: Record<string, unknown>,
  schema: DetectedSchema,
): Competition {
  const rawMode = String(row.mode ?? '').trim().toLowerCase();
  const mode = rawMode === 'game' ? 'game' : 'teams';
  const revealRaw = Number(row.reveal_seconds);
  const leaderboardRaw = Number(row.leaderboard_seconds);

  return {
    id: String(row.id ?? ''),
    name: String(row[schema.competitions.nameCol] ?? row.name ?? row.title ?? ''),
    join_code: String(
      row[schema.competitions.joinCodeCol] ?? row.join_code ?? row.code ?? '',
    ),
    status: schema.competitions.statusCol
      ? (row[schema.competitions.statusCol] as string | null) ?? null
      : null,
    mode,
    joining_open:
      typeof row.joining_open === 'boolean' ? row.joining_open : true,
    auto_play: typeof row.auto_play === 'boolean' ? row.auto_play : true,
    reveal_seconds:
      Number.isInteger(revealRaw) && revealRaw >= 1 && revealRaw <= 60
        ? revealRaw
        : 5,
    leaderboard_seconds:
      Number.isInteger(leaderboardRaw) &&
      leaderboardRaw >= 1 &&
      leaderboardRaw <= 60
        ? leaderboardRaw
        : 6,
    created_at: String(row.created_at ?? ''),
  };
}

function mapFacultyRow(
  row: Record<string, unknown>,
  schema: DetectedSchema,
): Faculty {
  return {
    id: String(row.id ?? ''),
    competition_id: schema.faculties.competitionIdCol
      ? (row[schema.faculties.competitionIdCol] as string | null) ?? null
      : null,
    name: String(row[schema.faculties.nameCol] ?? row.name ?? ''),
    created_at: String(row.created_at ?? ''),
  };
}

function mapQuestionRow(
  row: Record<string, unknown>,
  keyMap: Map<string, OptionLetter>,
): SavedQuestion {
  const id = String(row.id ?? '');
  const marksRaw = Number(row.marks);
  const secondsRaw = Number(row.time_limit_seconds);

  return {
    id,
    competition_id: (row.competition_id as string | null) ?? null,
    prompt: String(row.text ?? ''),
    options: {
      A: String(row.option_a ?? ''),
      B: String(row.option_b ?? ''),
      C: String(row.option_c ?? ''),
      D: String(row.option_d ?? ''),
    },
    correct_option: keyMap.get(id) ?? null,
    marks: Number.isInteger(marksRaw) && marksRaw >= 0 ? marksRaw : 1,
    seconds:
      Number.isInteger(secondsRaw) && secondsRaw >= 5 && secondsRaw <= 600
        ? secondsRaw
        : 30,
    created_at: String(row.created_at ?? ''),
  };
}

function mapJoinRequestRow(
  row: Record<string, unknown>,
  schema: DetectedSchema,
): JoinRequest {
  return {
    id: String(row.id ?? ''),
    competition_id: String(row[schema.join_requests.competitionIdCol] ?? ''),
    faculty_id: (row[schema.join_requests.facultyIdCol] as string | null) ?? null,
    name: String(
      row[schema.join_requests.nameCol] ??
        row.name ??
        row.full_name ??
        row.participant_name ??
        '',
    ),
    status: String(row[schema.join_requests.statusCol] ?? row.status ?? 'pending'),
    created_at: String(row.created_at ?? ''),
  };
}

function mapParticipantRow(
  row: Record<string, unknown>,
  schema: DetectedSchema,
): Participant {
  return {
    id: String(row.id ?? ''),
    competition_id: String(row[schema.participants.competitionIdCol] ?? ''),
    faculty_id: (row[schema.participants.facultyIdCol] as string | null) ?? null,
    user_id: schema.participants.userIdCol
      ? (row[schema.participants.userIdCol] as string | null) ?? null
      : null,
    name: String(
      row[schema.participants.nameCol] ??
        row.name ??
        row.full_name ??
        row.display_name ??
        '',
    ),
    created_at: String(row.created_at ?? ''),
  };
}

export { isFacultyLimitError };

export async function fetchActiveCompetitionSnapshot(): Promise<ActiveCompetitionSnapshot> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  let compQuery = client.from('competitions').select('*');
  if (schema.competitions.hasCreatedAt) {
    compQuery = compQuery.order('created_at', { ascending: false });
  }
  const { data: compRows, error: compError } = await compQuery;
  if (compError) {
    throw new Error('Could not load your competition. Please try again.');
  }

  const allComps = (compRows ?? []) as Record<string, unknown>[];
  if (allComps.length === 0) {
    return {
      competition: null,
      faculties: [],
      questions: [],
      pendingRequests: [],
      participants: [],
      mainRound: null,
      mainRoundQuestionCount: 0,
      hasScores: false,
    };
  }

  // Pick active competition if marked, otherwise the most recently created one
  const activeRaw =
    allComps.find((row) => {
      if (schema.competitions.isActiveCol) {
        return row[schema.competitions.isActiveCol] === true;
      }
      if (schema.competitions.statusCol) {
        const status = String(row[schema.competitions.statusCol] ?? '').toLowerCase();
        return status === 'active' || status === 'live' || status === 'open';
      }
      return false;
    }) ?? allComps[0];

  const competition = mapCompetitionRow(activeRaw, schema);

  // Parallel fetches for faculties, questions, question_keys, join_requests, participants, rounds
  let facQuery = client.from('faculties').select('*');
  if (schema.faculties.competitionIdCol) {
    facQuery = facQuery.eq(schema.faculties.competitionIdCol, competition.id);
  }
  facQuery = facQuery.order(schema.faculties.nameCol, { ascending: true });

  let qQuery = client
    .from('questions')
    .select('*')
    .eq('competition_id', competition.id);
  if (schema.questions.hasCreatedAt) {
    qQuery = qQuery.order('created_at', { ascending: true });
  }

  const qkQuery = client
    .from('question_keys')
    .select('question_id, correct_option');

  let jrQuery = client
    .from('join_requests')
    .select('*')
    .eq(schema.join_requests.competitionIdCol, competition.id)
    .eq(schema.join_requests.statusCol, 'pending');
  if (schema.join_requests.hasCreatedAt) {
    jrQuery = jrQuery.order('created_at', { ascending: true });
  }

  let pQuery = client
    .from('participants')
    .select('*')
    .eq(schema.participants.competitionIdCol, competition.id);
  if (schema.participants.hasCreatedAt) {
    pQuery = pQuery.order('created_at', { ascending: true });
  }

  const roundsQuery = client
    .from('rounds')
    .select('*')
    .eq(schema.rounds.competitionIdCol, competition.id);

  const [facRes, qRes, qkRes, jrRes, pRes, roundsRes] = await Promise.all([
    facQuery,
    qQuery,
    qkQuery,
    jrQuery,
    pQuery,
    roundsQuery,
  ]);

  if (facRes.error) {
    console.error('[QuizArena] Failed to load faculties:', facRes.error);
    throw new Error(formatSupabaseError(facRes.error, 'Could not load faculties.'));
  }
  if (qRes.error) {
    console.error('[QuizArena] Failed to load questions:', qRes.error);
    throw new Error(formatSupabaseError(qRes.error, 'Could not load questions.'));
  }
  if (pRes.error) {
    console.error('[QuizArena] Failed to load participants:', pRes.error);
    throw new Error(formatSupabaseError(pRes.error, 'Could not load participants.'));
  }

  const keyMap = new Map<string, OptionLetter>();
  for (const row of (qkRes.data ?? []) as Record<string, unknown>[]) {
    const qId = String(row.question_id ?? '');
    const ans = parseStrictCorrectOption(String(row.correct_option ?? ''));
    if (qId && ans) {
      keyMap.set(qId, ans);
    }
  }

  const faculties = ((facRes.data ?? []) as Record<string, unknown>[]).map((r) =>
    mapFacultyRow(r, schema),
  );
  const questions = ((qRes.data ?? []) as Record<string, unknown>[]).map((r) =>
    mapQuestionRow(r, keyMap),
  );
  const pendingRequests = jrRes.error
    ? []
    : ((jrRes.data ?? []) as Record<string, unknown>[]).map((r) =>
        mapJoinRequestRow(r, schema),
      );
  const participants = ((pRes.data ?? []) as Record<string, unknown>[]).map((r) =>
    mapParticipantRow(r, schema),
  );

  const roundsRaw = (roundsRes.data ?? []) as Record<string, unknown>[];
  const mainRoundRaw = roundsRaw.find(
    (r) =>
      String(r[schema.rounds.nameCol] ?? r.name ?? r.title ?? '')
        .trim()
        .toLowerCase() === 'main round',
  );

  const mainRound: Round | null = mainRoundRaw
    ? {
        id: String(mainRoundRaw.id ?? ''),
        competition_id: competition.id,
        name: String(
          mainRoundRaw[schema.rounds.nameCol] ??
            mainRoundRaw.name ??
            'Main Round',
        ),
        created_at: String(mainRoundRaw.created_at ?? ''),
      }
    : null;

  let mainRoundQuestionCount = 0;
  if (mainRound) {
    const { data: rqRows } = await client
      .from('round_questions')
      .select('id')
      .eq(schema.round_questions.roundIdCol, mainRound.id);
    mainRoundQuestionCount = (rqRows ?? []).length;
  }

  const hasScores = await checkHasScores(client, schema, competition.id, mainRound?.id ?? null);

  return {
    competition,
    faculties,
    questions,
    pendingRequests,
    participants,
    mainRound,
    mainRoundQuestionCount,
    hasScores,
  };
}

async function checkHasScores(
  client: SupabaseClient,
  schema: DetectedSchema,
  competitionId: string,
  roundId: string | null,
): Promise<boolean> {
  try {
    let query = client.from('scores').select('id').limit(1);
    if (schema.scores.competitionIdCol) {
      query = query.eq(schema.scores.competitionIdCol, competitionId);
    } else if (schema.scores.roundIdCol && roundId) {
      query = query.eq(schema.scores.roundIdCol, roundId);
    }
    const { data, error } = await query;
    if (error) return false;
    return (data ?? []).length > 0;
  } catch {
    return false;
  }
}

export async function fetchJoinRequestsAndParticipants(
  competitionId: string,
): Promise<{ pendingRequests: JoinRequest[]; participants: Participant[] }> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  let jrQuery = client
    .from('join_requests')
    .select('*')
    .eq(schema.join_requests.competitionIdCol, competitionId)
    .eq(schema.join_requests.statusCol, 'pending');
  if (schema.join_requests.hasCreatedAt) {
    jrQuery = jrQuery.order('created_at', { ascending: true });
  }

  let pQuery = client
    .from('participants')
    .select('*')
    .eq(schema.participants.competitionIdCol, competitionId);
  if (schema.participants.hasCreatedAt) {
    pQuery = pQuery.order('created_at', { ascending: true });
  }

  const [jrRes, pRes] = await Promise.all([jrQuery, pQuery]);
  if (jrRes.error) throw new Error('Could not refresh waiting requests.');
  if (pRes.error) throw new Error('Could not refresh participants.');

  return {
    pendingRequests: ((jrRes.data ?? []) as Record<string, unknown>[]).map((r) =>
      mapJoinRequestRow(r, schema),
    ),
    participants: ((pRes.data ?? []) as Record<string, unknown>[]).map((r) =>
      mapParticipantRow(r, schema),
    ),
  };
}

export async function createCompetitionWithFaculties(
  name: string,
  facultyNames: string[],
): Promise<{ competition: Competition; faculties: Faculty[] }> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  // Deactivate previously active competitions if an active/status column exists
  if (schema.competitions.isActiveCol) {
    await client
      .from('competitions')
      .update({ [schema.competitions.isActiveCol]: false })
      .eq(schema.competitions.isActiveCol, true);
  } else if (schema.competitions.statusCol) {
    await client
      .from('competitions')
      .update({ [schema.competitions.statusCol]: 'ended' })
      .in(schema.competitions.statusCol, ['active', 'live', 'open']);
  }

  const compPayload: Record<string, unknown> = {
    [schema.competitions.nameCol]: name.trim(),
    [schema.competitions.joinCodeCol]: generateJoinCode(6),
    mode: 'teams',
  };
  if (schema.competitions.isActiveCol) {
    compPayload[schema.competitions.isActiveCol] = true;
  } else if (schema.competitions.statusCol) {
    compPayload[schema.competitions.statusCol] = 'active';
  }

  const { data: compData, error: compError } = await client
    .from('competitions')
    .insert(compPayload)
    .select('*')
    .single();

  if (compError || !compData) {
    console.error('[QuizArena] Failed to create competition:', compError);
    throw new Error(
      formatSupabaseError(
        compError,
        'Could not create the competition. Please try again.',
      ),
    );
  }

  const competition = mapCompetitionRow(
    compData as Record<string, unknown>,
    schema,
  );

  const facultyRows = facultyNames.map((facName, index) => {
    const row: Record<string, unknown> = {
      [schema.faculties.nameCol]: facName,
    };
    if (schema.faculties.competitionIdCol) {
      row[schema.faculties.competitionIdCol] = competition.id;
    }
    if (schema.faculties.codeCol) {
      row[schema.faculties.codeCol] = makeFacultyCode(facName, index);
    }
    return row;
  });

  const { data: insertedFacs, error: facError } = await client
    .from('faculties')
    .insert(facultyRows)
    .select('*');

  if (facError) {
    console.error('[QuizArena] Failed to create faculties:', facError);
    throw new Error(
      formatSupabaseError(
        facError,
        'Competition created, but faculties could not be saved.',
      ),
    );
  }

  return {
    competition,
    faculties: ((insertedFacs ?? []) as Record<string, unknown>[]).map((r) =>
      mapFacultyRow(r, schema),
    ),
  };
}

export async function createGameCompetition(name: string): Promise<Competition> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  if (schema.competitions.isActiveCol) {
    await client
      .from('competitions')
      .update({ [schema.competitions.isActiveCol]: false })
      .eq(schema.competitions.isActiveCol, true);
  } else if (schema.competitions.statusCol) {
    await client
      .from('competitions')
      .update({ [schema.competitions.statusCol]: 'ended' })
      .in(schema.competitions.statusCol, ['active', 'live', 'open']);
  }

  const compPayload: Record<string, unknown> = {
    [schema.competitions.nameCol]: name.trim(),
    [schema.competitions.joinCodeCol]: generateJoinCode(6),
    mode: 'game',
    joining_open: true,
    auto_play: true,
    reveal_seconds: 5,
    leaderboard_seconds: 6,
  };
  if (schema.competitions.isActiveCol) {
    compPayload[schema.competitions.isActiveCol] = true;
  } else if (schema.competitions.statusCol) {
    compPayload[schema.competitions.statusCol] = 'active';
  }

  const { data: compData, error: compError } = await client
    .from('competitions')
    .insert(compPayload)
    .select('*')
    .single();

  if (compError || !compData) {
    console.error('[QuizArena] Failed to create game:', compError);
    throw new Error(
      formatSupabaseError(
        compError,
        'Could not create the game. Please try again.',
      ),
    );
  }

  return mapCompetitionRow(compData as Record<string, unknown>, schema);
}

export async function updateCompetitionSettings(
  competitionId: string,
  updates: {
    name?: string;
    joining_open?: boolean;
    auto_play?: boolean;
    reveal_seconds?: number;
    leaderboard_seconds?: number;
  },
): Promise<void> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    payload[schema.competitions.nameCol] = updates.name.trim();
  }
  if (updates.joining_open !== undefined) {
    payload.joining_open = updates.joining_open;
  }
  if (updates.auto_play !== undefined) {
    payload.auto_play = updates.auto_play;
  }
  if (updates.reveal_seconds !== undefined) {
    payload.reveal_seconds = updates.reveal_seconds;
  }
  if (updates.leaderboard_seconds !== undefined) {
    payload.leaderboard_seconds = updates.leaderboard_seconds;
  }

  if (Object.keys(payload).length === 0) return;

  const { error } = await client
    .from('competitions')
    .update(payload)
    .eq('id', competitionId);

  if (error) {
    console.error('[QuizArena] Failed to update competition settings:', error);
    throw new Error(
      formatSupabaseError(error, 'Could not save your changes. Please try again.'),
    );
  }
}

export async function updateCompetitionAndFaculties(
  competitionId: string,
  newName: string,
  desiredFacultyNames: string[],
  existingFaculties: Faculty[],
): Promise<void> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  const { error: updateCompErr } = await client
    .from('competitions')
    .update({ [schema.competitions.nameCol]: newName.trim() })
    .eq('id', competitionId);

  if (updateCompErr) {
    console.error('[QuizArena] Failed to update competition:', updateCompErr);
    throw new Error(
      formatSupabaseError(updateCompErr, 'Could not save competition name.'),
    );
  }

  const existingByLower = new Map(
    existingFaculties.map((f) => [f.name.trim().toLowerCase(), f]),
  );
  const desiredLowerSet = new Set(
    desiredFacultyNames.map((n) => n.trim().toLowerCase()),
  );

  const toAdd = desiredFacultyNames.filter(
    (name) => !existingByLower.has(name.trim().toLowerCase()),
  );
  const toRemove = existingFaculties.filter(
    (f) => !desiredLowerSet.has(f.name.trim().toLowerCase()),
  );

  if (toAdd.length > 0) {
    const addRows = toAdd.map((facName, index) => {
      const row: Record<string, unknown> = {
        [schema.faculties.nameCol]: facName,
      };
      if (schema.faculties.competitionIdCol) {
        row[schema.faculties.competitionIdCol] = competitionId;
      }
      if (schema.faculties.codeCol) {
        row[schema.faculties.codeCol] = makeFacultyCode(
          facName,
          existingFaculties.length + index,
        );
      }
      return row;
    });
    const { error: addErr } = await client.from('faculties').insert(addRows);
    if (addErr) {
      console.error('[QuizArena] Failed to add faculties:', addErr);
      throw new Error(
        formatSupabaseError(addErr, 'Could not add the new faculties.'),
      );
    }
  }

  if (toRemove.length > 0) {
    const removeIds = toRemove.map((f) => f.id);
    const { error: delErr } = await client
      .from('faculties')
      .delete()
      .in('id', removeIds);
    if (delErr) {
      console.error('[QuizArena] Failed to remove faculties:', delErr);
      throw new Error(
        formatSupabaseError(
          delErr,
          'Some removed faculties already have contestants and could not be deleted.',
        ),
      );
    }
  }
}

export async function deleteCompetition(competitionId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client
    .from('competitions')
    .delete()
    .eq('id', competitionId);

  if (error) {
    console.error('[QuizArena] Failed to delete competition:', error);
    throw new Error(
      formatSupabaseError(
        error,
        'Could not delete this competition. Please try again.',
      ),
    );
  }
}

export async function saveDraftQuestions(
  competitionId: string | null | undefined,
  validDrafts: DraftQuestion[],
  onProgress?: (savedCount: number, totalCount: number) => void,
): Promise<{ savedCount: number; savedTempIds: string[] }> {
  if (!competitionId || !competitionId.trim()) {
    throw new Error('Create a competition first');
  }
  if (validDrafts.length === 0) {
    return { savedCount: 0, savedTempIds: [] };
  }

  const client = getSupabaseClient();

  return saveQuestionsInBatches(
    {
      insertQuestions: async (rows) => {
        const { data, error } = await client
          .from('questions')
          .insert(rows)
          .select('id');
        return {
          data: (data as Array<{ id: string | number }> | null) ?? null,
          error,
        };
      },
      insertQuestionKeys: async (rows) => {
        const { error } = await client.from('question_keys').insert(rows);
        return { error };
      },
      deleteQuestionsByIds: async (ids) => {
        const { error } = await client.from('questions').delete().in('id', ids);
        return { error };
      },
    },
    competitionId,
    validDrafts,
    {
      batchSize: 50,
      onProgress,
      logger: (msg, err) => console.error(`[QuizArena] ${msg}`, err),
    },
  );
}

export async function updateSavedQuestion(
  competitionId: string | null | undefined,
  questionId: string,
  updates: {
    prompt: string;
    options: Record<OptionLetter, string>;
    correctOption: OptionLetter;
    marks: number;
    seconds: number;
  },
): Promise<void> {
  const { questionRow, correctOption } = validateQuestionInputForSave(
    competitionId,
    updates,
  );

  const client = getSupabaseClient();

  const { error: qError } = await client
    .from('questions')
    .update({
      competition_id: questionRow.competition_id,
      text: questionRow.text,
      option_a: questionRow.option_a,
      option_b: questionRow.option_b,
      option_c: questionRow.option_c,
      option_d: questionRow.option_d,
      marks: questionRow.marks,
      time_limit_seconds: questionRow.time_limit_seconds,
    })
    .eq('id', questionId);

  if (qError) {
    console.error('[QuizArena] Failed to update question:', qError);
    throw new Error(formatSupabaseError(qError, 'Could not update this question.'));
  }

  const { data: updatedKeys, error: keyUpdateError } = await client
    .from('question_keys')
    .update({ correct_option: correctOption })
    .eq('question_id', questionId)
    .select('question_id');

  if (keyUpdateError) {
    console.error('[QuizArena] Failed to update question_keys:', keyUpdateError);
    throw new Error(
      formatSupabaseError(keyUpdateError, 'Could not update the correct answer.'),
    );
  }

  if (!updatedKeys || updatedKeys.length === 0) {
    const { error: keyInsertError } = await client
      .from('question_keys')
      .insert({
        question_id: questionId,
        correct_option: correctOption,
      });

    if (keyInsertError) {
      console.error('[QuizArena] Failed to insert question_keys on update:', keyInsertError);
      throw new Error(
        formatSupabaseError(keyInsertError, 'Could not save the correct answer.'),
      );
    }
  }
}

export async function deleteSavedQuestion(questionId: string): Promise<void> {
  const client = getSupabaseClient();

  const { error: keyDelErr } = await client
    .from('question_keys')
    .delete()
    .eq('question_id', questionId);

  if (keyDelErr) {
    console.error('[QuizArena] Failed to delete question_keys:', keyDelErr);
    throw new Error(formatSupabaseError(keyDelErr, 'Could not delete answer key.'));
  }

  const { error } = await client.from('questions').delete().eq('id', questionId);
  if (error) {
    console.error('[QuizArena] Failed to delete question:', error);
    throw new Error(formatSupabaseError(error, 'Could not delete this question.'));
  }
}

export async function deleteAllSavedQuestions(
  competitionId: string,
  questionIds: string[],
): Promise<void> {
  const client = getSupabaseClient();

  // Delete question_keys in safe chunks of 100 first
  for (let i = 0; i < questionIds.length; i += 100) {
    const chunk = questionIds.slice(i, i + 100);
    const { error: keyDelErr } = await client
      .from('question_keys')
      .delete()
      .in('question_id', chunk);

    if (keyDelErr) {
      console.error('[QuizArena] Failed to delete question_keys batch:', keyDelErr);
      throw new Error(
        formatSupabaseError(keyDelErr, 'Could not delete answer keys.'),
      );
    }
  }

  const { error } = await client
    .from('questions')
    .delete()
    .eq('competition_id', competitionId);

  if (error) {
    console.error('[QuizArena] Failed to delete all questions:', error);
    throw new Error(
      formatSupabaseError(error, 'Could not delete all questions.'),
    );
  }
}

export async function acceptJoinRequest(requestId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_accept_request', {
    p_request: requestId,
  });

  if (error) {
    if (isFacultyLimitError(error.message ?? '')) {
      throw new Error('That faculty already has 2 representatives.');
    }
    throw new Error(error.message || 'Could not accept this request.');
  }
}

export async function rejectJoinRequest(requestId: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.rpc('admin_reject_request', {
    p_request: requestId,
  });

  if (error) {
    throw new Error(error.message || 'Could not decline this request.');
  }
}

export async function removeParticipant(
  participant: Pick<Participant, 'id' | 'competition_id' | 'user_id' | 'name' | 'faculty_id'>,
): Promise<void> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  const { error } = await client
    .from('participants')
    .delete()
    .eq('id', participant.id);

  if (error) {
    console.error('[QuizArena] Failed to delete participant:', error);
    throw new Error(
      formatSupabaseError(
        error,
        'Could not remove this participant. Please try again.',
      ),
    );
  }

  // Also set that person's join_requests status to 'rejected' so they cannot rejoin with the same code
  let rejectQuery = client
    .from('join_requests')
    .update({ [schema.join_requests.statusCol]: 'rejected' })
    .eq(schema.join_requests.competitionIdCol, participant.competition_id);

  if (participant.user_id) {
    rejectQuery = rejectQuery.eq('user_id', participant.user_id);
  } else {
    rejectQuery = rejectQuery.eq(schema.join_requests.nameCol, participant.name);
    if (participant.faculty_id) {
      rejectQuery = rejectQuery.eq(
        schema.join_requests.facultyIdCol,
        participant.faculty_id,
      );
    }
  }

  const { error: rejectErr } = await rejectQuery;
  if (rejectErr) {
    console.error('[QuizArena] Failed to mark join_request rejected:', rejectErr);
    throw new Error(
      formatSupabaseError(
        rejectErr,
        'Participant removed, but could not block their join request.',
      ),
    );
  }
}

export async function saveMainRoundSetup(
  competitionId: string,
  savedQuestions: SavedQuestion[],
  questionCount: number,
  secondsPerQuestion: number,
): Promise<{ roundId: string; skippedReplacingBecauseScored: boolean }> {
  const client = getSupabaseClient();
  const schema = await resolveSchema(client);

  // 1. Find or create 'Main Round'
  const { data: existingRounds, error: roundFetchErr } = await client
    .from('rounds')
    .select('*')
    .eq(schema.rounds.competitionIdCol, competitionId);

  if (roundFetchErr) {
    console.error('[QuizArena] Failed to load rounds:', roundFetchErr);
    throw new Error(formatSupabaseError(roundFetchErr, 'Could not load competition rounds.'));
  }

  let mainRoundRow = ((existingRounds ?? []) as Record<string, unknown>[]).find(
    (r) =>
      String(r[schema.rounds.nameCol] ?? r.name ?? r.title ?? '')
        .trim()
        .toLowerCase() === 'main round',
  );

  if (!mainRoundRow) {
    const newRoundPayload: Record<string, unknown> = {
      [schema.rounds.competitionIdCol]: competitionId,
      [schema.rounds.nameCol]: 'Main Round',
    };
    if (schema.rounds.orderCol) {
      newRoundPayload[schema.rounds.orderCol] = 1;
    }

    const { data: createdRound, error: createRoundErr } = await client
      .from('rounds')
      .insert(newRoundPayload)
      .select('*')
      .single();

    if (createRoundErr || !createdRound) {
      console.error('[QuizArena] Failed to create Main Round:', createRoundErr);
      throw new Error(formatSupabaseError(createRoundErr, 'Could not create Main Round.'));
    }
    mainRoundRow = createdRound as Record<string, unknown>;
  }

  const roundId = String(mainRoundRow.id);
  const selectedQuestions = savedQuestions.slice(0, questionCount);

  // 2. Check if scores already exist
  const hasScores = await checkHasScores(client, schema, competitionId, roundId);

  // 3. Replace round_questions only if no scores exist yet
  if (!hasScores) {
    const { error: deleteRqErr } = await client
      .from('round_questions')
      .delete()
      .eq(schema.round_questions.roundIdCol, roundId);

    if (deleteRqErr) {
      console.error('[QuizArena] Failed to clear round_questions:', deleteRqErr);
      throw new Error(formatSupabaseError(deleteRqErr, 'Could not update the round questions.'));
    }

    if (selectedQuestions.length > 0) {
      const rqPayloads = selectedQuestions.map((q, idx) => {
        const row: Record<string, unknown> = {
          [schema.round_questions.roundIdCol]: roundId,
          [schema.round_questions.questionIdCol]: q.id,
          [schema.round_questions.positionCol]: idx + 1,
        };
        if (schema.round_questions.secondsCol) {
          row[schema.round_questions.secondsCol] = secondsPerQuestion;
        }
        return row;
      });

      const { error: insertRqErr } = await client
        .from('round_questions')
        .insert(rqPayloads);

      if (insertRqErr) {
        console.error('[QuizArena] Failed to insert round_questions:', insertRqErr);
        throw new Error(formatSupabaseError(insertRqErr, 'Could not save the round questions.'));
      }
    }
  }

  // 4. Set chosen seconds on the selected questions using exact column name
  if (selectedQuestions.length > 0) {
    const ids = selectedQuestions.map((q) => q.id);
    const { error: updateSecErr } = await client
      .from('questions')
      .update({ time_limit_seconds: secondsPerQuestion })
      .in('id', ids);

    if (updateSecErr) {
      console.error('[QuizArena] Failed to update question time limits:', updateSecErr);
      throw new Error(formatSupabaseError(updateSecErr, 'Could not update seconds per question.'));
    }
  }

  return {
    roundId,
    skippedReplacingBecauseScored: hasScores,
  };
}
