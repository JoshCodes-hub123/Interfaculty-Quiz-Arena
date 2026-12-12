import type { OptionLetter } from './types';

export interface TableColumnsMap {
  [table: string]: Set<string>;
}

export interface DetectedSchema {
  competitions: {
    nameCol: string;
    joinCodeCol: string;
    statusCol: string | null;
    isActiveCol: string | null;
    hasCreatedAt: boolean;
  };
  faculties: {
    nameCol: string;
    competitionIdCol: string | null;
    codeCol: string | null;
    hasCreatedAt: boolean;
  };
  questions: {
    competitionIdCol: string | null;
    promptCol: string;
    optionsMode: 'columns' | 'json';
    optionsJsonCol: string;
    optionCols: Record<OptionLetter, string>;
    marksCol: string | null;
    secondsCol: string | null;
    hasCreatedAt: boolean;
  };
  question_keys: {
    questionIdCol: string;
    answerCol: string;
  };
  join_requests: {
    competitionIdCol: string;
    facultyIdCol: string;
    nameCol: string;
    statusCol: string;
    hasCreatedAt: boolean;
  };
  participants: {
    competitionIdCol: string;
    facultyIdCol: string;
    nameCol: string;
    userIdCol: string | null;
    hasCreatedAt: boolean;
  };
  rounds: {
    competitionIdCol: string;
    nameCol: string;
    orderCol: string | null;
    hasCreatedAt: boolean;
  };
  round_questions: {
    roundIdCol: string;
    questionIdCol: string;
    positionCol: string;
    secondsCol: string | null;
  };
  scores: {
    competitionIdCol: string | null;
    roundIdCol: string | null;
    questionIdCol: string | null;
  };
}

function pickCol(
  cols: Set<string> | undefined,
  candidates: string[],
  fallback: string,
): string {
  if (!cols || cols.size === 0) return fallback;
  for (const name of candidates) {
    if (cols.has(name)) return name;
  }
  return fallback;
}

function pickOptionalCol(
  cols: Set<string> | undefined,
  candidates: string[],
  fallback: string | null,
): string | null {
  if (!cols || cols.size === 0) return fallback;
  for (const name of candidates) {
    if (cols.has(name)) return name;
  }
  return null;
}

export function buildSchemaFromColumns(columnsMap: TableColumnsMap): DetectedSchema {
  const compCols = columnsMap.competitions;
  const facCols = columnsMap.faculties;
  const qCols = columnsMap.questions;
  const qkCols = columnsMap.question_keys;
  const jrCols = columnsMap.join_requests;
  const pCols = columnsMap.participants;
  const rCols = columnsMap.rounds;
  const rqCols = columnsMap.round_questions;
  const sCols = columnsMap.scores;

  const hasSeparateOptionCols =
    qCols !== undefined &&
    qCols.size > 0 &&
    (qCols.has('option_a') || qCols.has('choice_a'));

  const hasOptionsJsonCol =
    qCols !== undefined &&
    qCols.size > 0 &&
    (qCols.has('options') || qCols.has('choices'));

  const optionsMode: 'columns' | 'json' = hasSeparateOptionCols
    ? 'columns'
    : hasOptionsJsonCol
      ? 'json'
      : 'columns';

  return {
    competitions: {
      nameCol: pickCol(compCols, ['name', 'title'], 'name'),
      joinCodeCol: pickCol(compCols, ['join_code', 'code'], 'join_code'),
      statusCol: pickOptionalCol(compCols, ['status'], 'status'),
      isActiveCol: pickOptionalCol(compCols, ['is_active', 'active'], null),
      hasCreatedAt: !compCols || compCols.size === 0 || compCols.has('created_at'),
    },
    faculties: {
      nameCol: pickCol(facCols, ['name', 'title'], 'name'),
      competitionIdCol: pickOptionalCol(
        facCols,
        ['competition_id'],
        'competition_id',
      ),
      codeCol: pickOptionalCol(facCols, ['code', 'short_code', 'short_name'], null),
      hasCreatedAt: !facCols || facCols.size === 0 || facCols.has('created_at'),
    },
    questions: {
      competitionIdCol: pickOptionalCol(
        qCols,
        ['competition_id'],
        'competition_id',
      ),
      promptCol: pickCol(
        qCols,
        ['text', 'prompt', 'question_text', 'body', 'question', 'stem'],
        'text',
      ),
      optionsMode,
      optionsJsonCol: pickCol(qCols, ['options', 'choices'], 'options'),
      optionCols: {
        A: pickCol(qCols, ['option_a', 'choice_a'], 'option_a'),
        B: pickCol(qCols, ['option_b', 'choice_b'], 'option_b'),
        C: pickCol(qCols, ['option_c', 'choice_c'], 'option_c'),
        D: pickCol(qCols, ['option_d', 'choice_d'], 'option_d'),
      },
      marksCol: pickOptionalCol(
        qCols,
        ['marks', 'points', 'score', 'weight', 'max_marks'],
        'marks',
      ),
      secondsCol: pickOptionalCol(
        qCols,
        [
          'time_limit_seconds',
          'seconds',
          'time_seconds',
          'duration_seconds',
          'time_limit',
          'duration',
        ],
        'time_limit_seconds',
      ),
      hasCreatedAt: !qCols || qCols.size === 0 || qCols.has('created_at'),
    },
    question_keys: {
      questionIdCol: pickCol(qkCols, ['question_id', 'id'], 'question_id'),
      answerCol: pickCol(
        qkCols,
        ['correct_option', 'correct_answer', 'answer', 'answer_key', 'key'],
        'correct_option',
      ),
    },
    join_requests: {
      competitionIdCol: pickCol(jrCols, ['competition_id'], 'competition_id'),
      facultyIdCol: pickCol(jrCols, ['faculty_id'], 'faculty_id'),
      nameCol: pickCol(
        jrCols,
        ['name', 'full_name', 'participant_name', 'display_name'],
        'name',
      ),
      statusCol: pickCol(jrCols, ['status'], 'status'),
      hasCreatedAt: !jrCols || jrCols.size === 0 || jrCols.has('created_at'),
    },
    participants: {
      competitionIdCol: pickCol(pCols, ['competition_id'], 'competition_id'),
      facultyIdCol: pickCol(pCols, ['faculty_id'], 'faculty_id'),
      nameCol: pickCol(
        pCols,
        ['name', 'full_name', 'display_name', 'participant_name'],
        'name',
      ),
      userIdCol: pickOptionalCol(pCols, ['user_id', 'auth_user_id'], 'user_id'),
      hasCreatedAt: !pCols || pCols.size === 0 || pCols.has('created_at'),
    },
    rounds: {
      competitionIdCol: pickCol(rCols, ['competition_id'], 'competition_id'),
      nameCol: pickCol(rCols, ['name', 'title'], 'name'),
      orderCol: pickOptionalCol(
        rCols,
        ['position', 'order_index', 'round_number', 'sort_order'],
        null,
      ),
      hasCreatedAt: !rCols || rCols.size === 0 || rCols.has('created_at'),
    },
    round_questions: {
      roundIdCol: pickCol(rqCols, ['round_id'], 'round_id'),
      questionIdCol: pickCol(rqCols, ['question_id'], 'question_id'),
      positionCol: pickCol(
        rqCols,
        ['position', 'order_index', 'question_order', 'sort_order'],
        'position',
      ),
      secondsCol: pickOptionalCol(
        rqCols,
        ['time_limit_seconds', 'seconds', 'time_seconds', 'duration_seconds'],
        null,
      ),
    },
    scores: {
      competitionIdCol: pickOptionalCol(sCols, ['competition_id'], 'competition_id'),
      roundIdCol: pickOptionalCol(sCols, ['round_id'], null),
      questionIdCol: pickOptionalCol(sCols, ['question_id', 'round_question_id'], null),
    },
  };
}

export function extractColumnsFromOpenApi(
  openApiDoc: Record<string, unknown>,
): TableColumnsMap {
  const definitions = openApiDoc.definitions;
  if (!definitions || typeof definitions !== 'object') {
    return {};
  }

  const map: TableColumnsMap = {};
  for (const [tableName, tableDef] of Object.entries(
    definitions as Record<string, unknown>,
  )) {
    if (!tableDef || typeof tableDef !== 'object') continue;
    const properties = (tableDef as Record<string, unknown>).properties;
    if (!properties || typeof properties !== 'object') continue;
    map[tableName] = new Set(Object.keys(properties as Record<string, unknown>));
  }
  return map;
}

let cachedSchema: DetectedSchema | null = null;
let inflightPromise: Promise<DetectedSchema> | null = null;

export function resetDetectedSchemaCache(): void {
  cachedSchema = null;
  inflightPromise = null;
}

export async function getDetectedSchema(
  supabaseUrl: string,
  anonKey: string,
  accessToken?: string | null,
): Promise<DetectedSchema> {
  if (cachedSchema) return cachedSchema;
  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const headers: Record<string, string> = {
        apikey: anonKey,
        Accept: 'application/openapi+json',
      };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/`, {
        headers,
      });
      if (!response.ok) {
        cachedSchema = buildSchemaFromColumns({});
        return cachedSchema;
      }
      const doc = (await response.json()) as Record<string, unknown>;
      const colsMap = extractColumnsFromOpenApi(doc);
      cachedSchema = buildSchemaFromColumns(colsMap);
      return cachedSchema;
    } catch {
      cachedSchema = buildSchemaFromColumns({});
      return cachedSchema;
    } finally {
      inflightPromise = null;
    }
  })();

  return inflightPromise;
}

export function isFacultyLimitError(errorMessage: string): boolean {
  return /already has 2|2 representatives|max.*(2|rep|faculty)|faculty.*(full|limit|2)|representative.*limit/i.test(
    errorMessage,
  );
}
