import { OPTION_LETTERS, type DraftQuestion, type OptionLetter } from './types';

export interface SupabaseErrorLike {
  message?: string | null;
  details?: string | null;
  hint?: string | null;
  code?: string | null;
}

export interface QuestionInsertRow {
  competition_id: string;
  text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  marks: number;
  time_limit_seconds: number;
}

export interface QuestionUpdateRow {
  text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  marks: number;
  time_limit_seconds: number;
}

export interface QuestionKeyInsertRow {
  question_id: string;
  correct_option: OptionLetter;
}

export interface QuestionInputFields {
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: string | null | undefined;
  marks: number;
  seconds: number;
}

export function formatSupabaseError(
  error: unknown,
  fallback: string = 'Could not save right now.',
): string {
  if (!error) return fallback;

  if (typeof error === 'string') {
    const trimmed = error.trim();
    return trimmed || fallback;
  }

  if (typeof error === 'object') {
    const err = error as SupabaseErrorLike;
    const message = typeof err.message === 'string' ? err.message.trim() : '';
    const details = typeof err.details === 'string' ? err.details.trim() : '';

    if (message && details && details !== message) {
      return `${message} (${details})`;
    }
    if (message) return message;
    if (details) return details;
  }

  return fallback;
}

export function parseStrictCorrectOption(
  raw: string | null | undefined,
): OptionLetter | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D') {
    return upper;
  }
  return null;
}

export function isValidMarks(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

export function isValidTimeLimitSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= 5 && value <= 600;
}

export function validateQuestionInputForSave(
  competitionId: string | null | undefined,
  item: QuestionInputFields,
  indexLabel?: string,
): {
  questionRow: QuestionInsertRow;
  correctOption: OptionLetter;
} {
  const compId = typeof competitionId === 'string' ? competitionId.trim() : '';
  if (!compId) {
    throw new Error('Create a competition first');
  }

  const prefix = indexLabel ? `${indexLabel}: ` : '';
  const text = item.prompt.trim();
  if (!text) {
    throw new Error(`${prefix}Question text is required.`);
  }

  const option_a = item.options.A.trim();
  const option_b = item.options.B.trim();
  const option_c = item.options.C.trim();
  const option_d = item.options.D.trim();

  for (const letter of OPTION_LETTERS) {
    if (!item.options[letter]?.trim()) {
      throw new Error(`${prefix}Option ${letter} is required.`);
    }
  }

  const correctOption = parseStrictCorrectOption(item.correctOption);
  if (!correctOption) {
    throw new Error(`${prefix}Correct option must be A, B, C, or D.`);
  }

  if (!isValidMarks(item.marks)) {
    throw new Error(`${prefix}Marks must be a whole number of 0 or more.`);
  }

  if (!isValidTimeLimitSeconds(item.seconds)) {
    throw new Error(
      `${prefix}Seconds per question must be a whole number between 5 and 600.`,
    );
  }

  return {
    questionRow: {
      competition_id: compId,
      text,
      option_a,
      option_b,
      option_c,
      option_d,
      marks: item.marks,
      time_limit_seconds: item.seconds,
    },
    correctOption,
  };
}

export interface QuestionSaveRepository {
  insertQuestions: (
    rows: QuestionInsertRow[],
  ) => Promise<{ data: Array<{ id: string | number }> | null; error: SupabaseErrorLike | null }>;
  insertQuestionKeys: (
    rows: QuestionKeyInsertRow[],
  ) => Promise<{ error: SupabaseErrorLike | null }>;
  deleteQuestionsByIds: (
    ids: string[],
  ) => Promise<{ error: SupabaseErrorLike | null }>;
}

export async function saveQuestionsTransaction(
  repo: QuestionSaveRepository,
  competitionId: string | null | undefined,
  drafts: DraftQuestion[],
  logger: (message: string, err: unknown) => void = (msg, err) =>
    console.error(msg, err),
): Promise<number> {
  const compId = typeof competitionId === 'string' ? competitionId.trim() : '';
  if (!compId) {
    throw new Error('Create a competition first');
  }

  if (drafts.length === 0) return 0;

  const validated = drafts.map((draft, idx) =>
    validateQuestionInputForSave(
      compId,
      draft,
      drafts.length > 1 ? `Question ${idx + 1}` : undefined,
    ),
  );

  const questionRows = validated.map((v) => v.questionRow);

  const { data: insertedQuestions, error: qError } =
    await repo.insertQuestions(questionRows);

  if (qError || !insertedQuestions) {
    logger('Failed to insert into questions:', qError);
    throw new Error(
      formatSupabaseError(qError, 'Could not save questions.'),
    );
  }

  const insertedIds = insertedQuestions.map((row) => String(row.id));

  if (insertedIds.length !== validated.length) {
    const mismatchErr = {
      message: `Expected ${validated.length} saved question IDs but received ${insertedIds.length}.`,
      details: null,
    };
    logger('Question insert returned unexpected row count:', mismatchErr);
    if (insertedIds.length > 0) {
      const { error: rollbackErr } = await repo.deleteQuestionsByIds(insertedIds);
      if (rollbackErr) {
        logger('Failed to roll back inserted questions:', rollbackErr);
      }
    }
    throw new Error(formatSupabaseError(mismatchErr, 'Could not save questions.'));
  }

  const keyRows: QuestionKeyInsertRow[] = insertedIds.map((id, index) => ({
    question_id: id,
    correct_option: validated[index].correctOption,
  }));

  const { error: keyError } = await repo.insertQuestionKeys(keyRows);

  if (keyError) {
    logger('Failed to insert into question_keys:', keyError);
    if (insertedIds.length > 0) {
      const { error: rollbackErr } = await repo.deleteQuestionsByIds(insertedIds);
      if (rollbackErr) {
        logger('Failed to roll back inserted questions:', rollbackErr);
      }
    }
    throw new Error(
      formatSupabaseError(keyError, 'Could not save answer keys.'),
    );
  }

  return insertedIds.length;
}

export interface BatchSaveOptions {
  batchSize?: number;
  onProgress?: (savedCount: number, totalCount: number) => void;
  logger?: (message: string, err: unknown) => void;
}

export interface BatchSaveResult {
  savedCount: number;
  savedTempIds: string[];
}

export async function saveQuestionsInBatches(
  repo: QuestionSaveRepository,
  competitionId: string | null | undefined,
  drafts: DraftQuestion[],
  options: BatchSaveOptions = {},
): Promise<BatchSaveResult> {
  const compId = typeof competitionId === 'string' ? competitionId.trim() : '';
  if (!compId) {
    throw new Error('Create a competition first');
  }
  if (drafts.length === 0) {
    return { savedCount: 0, savedTempIds: [] };
  }

  const batchSize = Math.max(1, Math.floor(options.batchSize ?? 50));
  const total = drafts.length;
  const savedTempIds: string[] = [];
  let savedCount = 0;

  options.onProgress?.(0, total);

  for (let start = 0; start < total; start += batchSize) {
    const chunk = drafts.slice(start, start + batchSize);
    const inserted = await saveQuestionsTransaction(
      repo,
      compId,
      chunk,
      options.logger,
    );
    savedCount += inserted;
    for (const item of chunk) {
      savedTempIds.push(item.tempId);
    }
    options.onProgress?.(savedCount, total);
  }

  return { savedCount, savedTempIds };
}

