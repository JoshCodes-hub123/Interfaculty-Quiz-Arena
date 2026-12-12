import { parseStrictCorrectOption } from './questionSave';
import {
  OPTION_LETTERS,
  type CompetitionPhase,
  type CompetitionStateRow,
  type Faculty,
  type FacultyLeaderboardRow,
  type IndividualLeaderboardRow,
  type JoinInfo,
  type JoinRequestStatus,
  type LeaderboardView,
  type LiveQuestionData,
  type OptionLetter,
  type OptionStatItem,
  type Participant,
  type ParticipantJoinStatus,
  type ParticipantResultData,
  type RevealBreakdown,
  type RevealParticipantRow,
  type RoundQuestionItem,
  type SubmitAnswerOutcome,
} from './types';

function unwrapSingleRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (Array.isArray(raw)) {
    const first = raw[0];
    return first && typeof first === 'object'
      ? (first as Record<string, unknown>)
      : null;
  }
  if (typeof raw === 'object') {
    return raw as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

function asNullableString(value: unknown): string | null {
  const s = asString(value).trim();
  return s ? s : null;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizePhase(raw: unknown): CompetitionPhase {
  const value = asString(raw).trim().toLowerCase();
  switch (value) {
    case 'waiting':
    case 'lobby':
    case 'ready':
      return 'waiting';
    case 'question_open':
    case 'question':
    case 'question_active':
    case 'question_live':
    case 'open':
    case 'active':
    case 'asking':
    case 'in_progress':
    case 'running':
    case 'paused':
    case 'live':
      return 'question_open';
    case 'question_closed':
    case 'closed':
    case 'time_up':
    case 'times_up':
      return 'question_closed';
    case 'answer_revealed':
    case 'reveal':
    case 'revealed':
    case 'reveal_answer':
    case 'show_answer':
    case 'answer_shown':
      return 'answer_revealed';
    case 'stats':
    case 'statistics':
      return 'stats';
    case 'leaderboard':
    case 'standings':
      return 'leaderboard';
    case 'finished':
    case 'ended':
    case 'complete':
    case 'completed':
    case 'done':
      return 'finished';
    default:
      return 'not_started';
  }
}

export function normalizeLeaderboardView(raw: unknown): LeaderboardView {
  const value = asString(raw).trim().toLowerCase();
  return value === 'faculty' ? 'faculty' : 'individual';
}

export function normalizeCompetitionState(
  raw: unknown,
  fallbackCompetitionId: string = '',
): CompetitionStateRow {
  const row = unwrapSingleRecord(raw);
  if (!row) {
    return {
      competition_id: fallbackCompetitionId,
      phase: 'not_started',
      current_round_question_id: null,
      leaderboard_view: 'individual',
      question_deadline: null,
      remaining_ms: null,
      is_paused: false,
      updated_at: '',
    };
  }

  const rawPhase = asString(row.phase).trim().toLowerCase();
  const phase = normalizePhase(row.phase);
  const questionDeadline = asNullableString(
    row.question_deadline ?? row.deadline_at ?? row.deadline,
  );
  const remainingMs = asNullableNumber(
    row.remaining_ms ?? row.paused_remaining_ms,
  );

  const explicitPaused =
    row.is_paused === true ||
    row.paused === true ||
    Boolean(row.paused_at) ||
    rawPhase === 'paused';

  const inferredPaused =
    phase === 'question_open' &&
    !questionDeadline &&
    remainingMs !== null &&
    remainingMs >= 0;

  return {
    competition_id: asString(row.competition_id, fallbackCompetitionId),
    phase,
    current_round_question_id: asNullableString(
      row.current_round_question_id ??
        row.active_round_question_id ??
        row.round_question_id,
    ),
    leaderboard_view: normalizeLeaderboardView(row.leaderboard_view),
    question_deadline: questionDeadline,
    remaining_ms: remainingMs,
    is_paused: phase === 'question_open' && (explicitPaused || inferredPaused),
    version: asNullableNumber(row.version),
    updated_at: asString(row.updated_at),
  };
}

export function getPhaseLabel(state: CompetitionStateRow): string {
  switch (state.phase) {
    case 'not_started':
      return 'Not started';
    case 'waiting':
      return 'Waiting room open';
    case 'question_open':
      return state.is_paused ? 'Question paused' : 'Question running';
    case 'question_closed':
      return 'Time is up';
    case 'answer_revealed':
      return 'Answers shown';
    case 'stats':
      return 'Showing statistics';
    case 'leaderboard':
      return state.leaderboard_view === 'faculty'
        ? 'Showing faculty leaderboard'
        : 'Showing individual leaderboard';
    case 'finished':
      return 'Quiz finished';
  }
}

export function getNextRoundQuestion(
  roundQuestions: RoundQuestionItem[],
  currentRoundQuestionId: string | null,
): RoundQuestionItem | null {
  if (roundQuestions.length === 0) return null;
  const sorted = [...roundQuestions].sort((a, b) => a.position - b.position);
  if (!currentRoundQuestionId) return sorted[0];

  const currentIndex = sorted.findIndex((rq) => rq.id === currentRoundQuestionId);
  if (currentIndex === -1) return sorted[0];
  return sorted[currentIndex + 1] ?? null;
}

export function parseJoinInfoResponse(
  raw: unknown,
  fallbackCode: string = '',
): JoinInfo | null {
  if (!raw) return null;

  if (Array.isArray(raw)) {
    if (raw.length === 0) return null;
    const first = raw[0] as Record<string, unknown>;
    // Could be a 1-row wrapper with a nested faculties array, or 1 row per faculty
    if (Array.isArray(first.faculties)) {
      return parseJoinInfoResponse(first, fallbackCode);
    }

    const compId = asString(first.competition_id ?? first.id);
    const compName = asString(first.competition_name ?? first.name);
    if (!compId && !compName) return null;

    const facultiesMap = new Map<string, { id: string; name: string }>();
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const fid = asString(rec.faculty_id);
      const fname = asString(rec.faculty_name);
      if (fid && fname && !facultiesMap.has(fid)) {
        facultiesMap.set(fid, { id: fid, name: fname });
      }
    }

    return {
      competition_id: compId,
      competition_name: compName,
      join_code: asString(first.join_code, fallbackCode).toUpperCase(),
      faculties: Array.from(facultiesMap.values()),
    };
  }

  if (typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const compId = asString(rec.competition_id ?? rec.id);
    const compName = asString(rec.competition_name ?? rec.name ?? rec.title);
    if (!compId && !compName) return null;

    const rawFaculties = Array.isArray(rec.faculties) ? rec.faculties : [];
    const faculties: Array<{ id: string; name: string }> = [];
    for (const f of rawFaculties) {
      if (!f || typeof f !== 'object') continue;
      const fRec = f as Record<string, unknown>;
      const id = asString(fRec.id ?? fRec.faculty_id);
      const name = asString(fRec.name ?? fRec.faculty_name);
      if (id && name) {
        faculties.push({ id, name });
      }
    }

    return {
      competition_id: compId,
      competition_name: compName,
      join_code: asString(rec.join_code, fallbackCode).toUpperCase(),
      faculties,
    };
  }

  return null;
}

export function parseJoinStatusResponse(raw: unknown): ParticipantJoinStatus {
  const rec = unwrapSingleRecord(raw);
  if (!rec) {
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

  const rawStatus = asString(rec.status ?? rec.request_status)
    .trim()
    .toLowerCase();
  const participantId = asNullableString(rec.participant_id);

  let status: JoinRequestStatus = 'none';
  if (rawStatus === 'accepted' || rawStatus === 'approved' || rawStatus === 'active') {
    status = 'accepted';
  } else if (rawStatus === 'pending' || rawStatus === 'waiting') {
    status = 'pending';
  } else if (rawStatus === 'rejected' || rawStatus === 'declined') {
    status = 'rejected';
  } else if (rawStatus === 'removed' || rawStatus === 'kicked') {
    status = 'removed';
  } else if (participantId) {
    status = 'accepted';
  }

  const rawMode = asString(rec.mode ?? rec.competition_mode).trim().toLowerCase();
  const mode =
    rawMode === 'game' ? 'game' : rawMode === 'teams' ? 'teams' : null;

  return {
    status,
    request_id: asNullableString(rec.request_id ?? rec.id),
    competition_id: asNullableString(rec.competition_id ?? rec.comp_id),
    competition_name: asString(rec.competition_name ?? rec.competition),
    participant_id: participantId,
    name: asString(rec.name ?? rec.participant_name ?? rec.full_name),
    faculty_id: asNullableString(rec.faculty_id),
    faculty_name: asString(rec.faculty_name ?? rec.faculty),
    ...(mode ? { mode } : {}),
  };
}

function extractOptionRecord(
  primary: Record<string, unknown>,
  nested: Record<string, unknown> | null,
): Record<OptionLetter, string> {
  const readFrom = (obj: Record<string, unknown> | null): Record<OptionLetter, string> | null => {
    if (!obj) return null;

    // 1. Flat option_a / choice_a / a columns
    const flatA = asString(obj.option_a ?? obj.choice_a ?? obj.a);
    const flatB = asString(obj.option_b ?? obj.choice_b ?? obj.b);
    const flatC = asString(obj.option_c ?? obj.choice_c ?? obj.c);
    const flatD = asString(obj.option_d ?? obj.choice_d ?? obj.d);
    if (flatA || flatB || flatC || flatD) {
      return { A: flatA, B: flatB, C: flatC, D: flatD };
    }

    // 2. JSON options array: ["Venus", "Mars", "Jupiter", "Saturn"]
    if (Array.isArray(obj.options) && obj.options.length > 0) {
      return {
        A: asString(obj.options[0]),
        B: asString(obj.options[1]),
        C: asString(obj.options[2]),
        D: asString(obj.options[3]),
      };
    }

    // 3. JSON options object: { A: "...", B: "..." } or { a: "...", b: "..." }
    if (obj.options && typeof obj.options === 'object' && !Array.isArray(obj.options)) {
      const optObj = obj.options as Record<string, unknown>;
      const objA = asString(optObj.A ?? optObj.a ?? optObj.option_a);
      const objB = asString(optObj.B ?? optObj.b ?? optObj.option_b);
      const objC = asString(optObj.C ?? optObj.c ?? optObj.option_c);
      const objD = asString(optObj.D ?? optObj.d ?? optObj.option_d);
      if (objA || objB || objC || objD) {
        return { A: objA, B: objB, C: objC, D: objD };
      }
    }

    return null;
  };

  return (
    readFrom(primary) ??
    readFrom(nested) ?? { A: '', B: '', C: '', D: '' }
  );
}

export function extractRawPhaseFromLiveQuestion(raw: unknown): CompetitionPhase | null {
  const rec = unwrapSingleRecord(raw);
  if (!rec) return null;
  const rawPhase = asNullableString(rec.phase ?? rec.state);
  if (!rawPhase) return null;
  return normalizePhase(rawPhase);
}

export function parseLiveQuestionResponse(raw: unknown): LiveQuestionData | null {
  const rec = unwrapSingleRecord(raw);
  if (!rec) return null;

  if (
    rec.active === false ||
    rec.open === false ||
    rec.has_question === false ||
    rec.is_open === false
  ) {
    return null;
  }

  const nestedQuestion =
    rec.question && typeof rec.question === 'object' && !Array.isArray(rec.question)
      ? (rec.question as Record<string, unknown>)
      : rec.current_question &&
          typeof rec.current_question === 'object' &&
          !Array.isArray(rec.current_question)
        ? (rec.current_question as Record<string, unknown>)
        : rec.data && typeof rec.data === 'object' && !Array.isArray(rec.data)
          ? (rec.data as Record<string, unknown>)
          : null;

  const text = asString(
    rec.text ??
      rec.prompt ??
      rec.question_text ??
      (typeof rec.question === 'string' ? rec.question : undefined) ??
      rec.body ??
      nestedQuestion?.text ??
      nestedQuestion?.prompt ??
      nestedQuestion?.question_text ??
      nestedQuestion?.question ??
      nestedQuestion?.body,
  ).trim();

  const options = extractOptionRecord(rec, nestedQuestion);
  const hasAnyOption = Boolean(options.A || options.B || options.C || options.D);
  const rqId = asString(
    rec.round_question_id ??
      nestedQuestion?.round_question_id ??
      rec.question_id ??
      nestedQuestion?.question_id ??
      rec.id ??
      nestedQuestion?.id,
  );

  // Must contain actual question text or options so empty/waiting wrappers return null
  if (!text && !hasAnyOption) return null;

  const questionNumber = Math.max(
    1,
    Math.trunc(
      Number(
        rec.question_number ??
          rec.position ??
          rec.order_index ??
          nestedQuestion?.question_number ??
          nestedQuestion?.position ??
          1,
      ),
    ) || 1,
  );
  const totalQuestions = Math.max(
    questionNumber,
    Math.trunc(
      Number(
        rec.total_questions ??
          rec.question_count ??
          nestedQuestion?.total_questions ??
          questionNumber,
      ),
    ) || questionNumber,
  );

  const deadline = asNullableString(
    rec.question_deadline ??
      rec.deadline_at ??
      rec.deadline ??
      nestedQuestion?.question_deadline,
  );
  const remainingMs = asNullableNumber(
    rec.remaining_ms ?? rec.paused_remaining_ms ?? nestedQuestion?.remaining_ms,
  );
  const isPaused =
    rec.is_paused === true ||
    rec.paused === true ||
    nestedQuestion?.is_paused === true ||
    nestedQuestion?.paused === true ||
    Boolean(rec.paused_at) ||
    (!deadline && remainingMs !== null && remainingMs >= 0);

  return {
    round_question_id: rqId,
    round_name: asString(
      rec.round_name ?? rec.round ?? nestedQuestion?.round_name,
      'Main Round',
    ),
    question_number: questionNumber,
    total_questions: totalQuestions,
    text,
    options,
    marks: Math.max(
      0,
      Math.trunc(Number(rec.marks ?? nestedQuestion?.marks ?? 1)) || 0,
    ),
    time_limit_seconds: Math.max(
      5,
      Math.trunc(
        Number(
          rec.time_limit_seconds ??
            rec.seconds ??
            nestedQuestion?.time_limit_seconds ??
            nestedQuestion?.seconds ??
            30,
        ),
      ) || 30,
    ),
    question_deadline: deadline,
    remaining_ms: remainingMs,
    is_paused: isPaused,
    my_answer: parseStrictCorrectOption(
      asNullableString(
        rec.my_answer ??
          rec.selected_option ??
          rec.chosen_option ??
          rec.submitted_option ??
          nestedQuestion?.my_answer,
      ),
    ),
  };
}

export function parseSubmitAnswerResponse(raw: unknown): SubmitAnswerOutcome {
  if (typeof raw === 'string') {
    const val = raw.trim().toLowerCase();
    if (val === 'closed' || val === 'late' || val === 'too_late' || val === 'expired') {
      return { status: 'closed' };
    }
    if (val === 'already_submitted' || val === 'duplicate') {
      return { status: 'already_submitted' };
    }
    return { status: 'accepted' };
  }

  const rec = unwrapSingleRecord(raw);
  if (!rec) return { status: 'accepted' };

  const statusStr = asString(rec.status ?? rec.result ?? rec.outcome)
    .trim()
    .toLowerCase();
  if (
    statusStr === 'closed' ||
    statusStr === 'late' ||
    statusStr === 'too_late' ||
    statusStr === 'expired' ||
    rec.closed === true
  ) {
    return { status: 'closed', message: asString(rec.message) || undefined };
  }
  if (statusStr === 'already_submitted' || statusStr === 'duplicate') {
    return { status: 'already_submitted' };
  }
  if (rec.accepted === false || rec.ok === false) {
    return { status: 'closed', message: asString(rec.message) || undefined };
  }
  return { status: 'accepted' };
}

export function parseMyResultResponse(raw: unknown): ParticipantResultData | null {
  const rec = unwrapSingleRecord(raw);
  if (!rec) return null;

  const correctOption = parseStrictCorrectOption(
    asNullableString(rec.correct_option ?? rec.correct_answer),
  );
  const myAnswer = parseStrictCorrectOption(
    asNullableString(
      rec.my_answer ?? rec.selected_option ?? rec.chosen_option ?? rec.option,
    ),
  );

  const optionTexts: Record<OptionLetter, string> = {
    A: asString(rec.option_a),
    B: asString(rec.option_b),
    C: asString(rec.option_c),
    D: asString(rec.option_d),
  };

  const marksAwarded = Math.max(
    0,
    Math.trunc(Number(rec.marks_awarded ?? rec.marks ?? rec.points ?? 0)) || 0,
  );
  const isCorrect =
    typeof rec.is_correct === 'boolean'
      ? rec.is_correct
      : typeof rec.correct === 'boolean'
        ? rec.correct
        : Boolean(correctOption && myAnswer && correctOption === myAnswer);

  return {
    round_question_id: asNullableString(rec.round_question_id),
    is_correct: isCorrect,
    marks_awarded: marksAwarded,
    correct_option: correctOption,
    correct_option_text:
      asString(rec.correct_option_text) ||
      (correctOption ? optionTexts[correctOption] : ''),
    my_answer: myAnswer,
    my_answer_text:
      asString(rec.my_answer_text) || (myAnswer ? optionTexts[myAnswer] : ''),
  };
}

export function extractSubmissionOption(
  row: Record<string, unknown>,
): OptionLetter | null {
  return parseStrictCorrectOption(
    asNullableString(
      row.selected_option ??
        row.chosen_option ??
        row.option ??
        row.answer ??
        row.submitted_option,
    ),
  );
}

export function buildRevealBreakdown(
  participants: Participant[],
  faculties: Faculty[],
  scoreRows: Array<Record<string, unknown>>,
  submissionRows: Array<Record<string, unknown>>,
  correctOption: OptionLetter | null,
  options: Record<OptionLetter, string>,
): RevealBreakdown {
  const facultyById = new Map<string, string>();
  for (const f of faculties) {
    facultyById.set(f.id, f.name);
  }

  const scoreByParticipant = new Map<string, Record<string, unknown>>();
  for (const row of scoreRows) {
    const pid = asString(row.participant_id);
    if (pid) scoreByParticipant.set(pid, row);
  }

  const submissionByParticipant = new Map<string, OptionLetter>();
  for (const row of submissionRows) {
    const pid = asString(row.participant_id);
    const opt = extractSubmissionOption(row);
    if (pid && opt) submissionByParticipant.set(pid, opt);
  }

  const answeredRows: RevealParticipantRow[] = [];
  const noAnswerRows: RevealParticipantRow[] = [];

  for (const p of participants) {
    const score = scoreByParticipant.get(p.id);
    const chosenOption =
      (score ? extractSubmissionOption(score) : null) ??
      submissionByParticipant.get(p.id) ??
      null;

    const facultyName =
      (p.faculty_id && facultyById.get(p.faculty_id)) || 'Other';

    if (!chosenOption) {
      noAnswerRows.push({
        participant_id: p.id,
        name: p.name,
        faculty_name: facultyName,
        chosen_option: null,
        is_correct: false,
        marks_awarded: 0,
      });
      continue;
    }

    const marksAwarded = score
      ? Math.max(
          0,
          Math.trunc(
            Number(score.marks_awarded ?? score.marks ?? score.points ?? 0),
          ) || 0,
        )
      : 0;

    const isCorrect =
      score && typeof score.is_correct === 'boolean'
        ? score.is_correct
        : score && typeof score.correct === 'boolean'
          ? score.correct
          : Boolean(correctOption && chosenOption === correctOption);

    answeredRows.push({
      participant_id: p.id,
      name: p.name,
      faculty_name: facultyName,
      chosen_option: chosenOption,
      is_correct: isCorrect,
      marks_awarded: marksAwarded,
    });
  }

  // Sort answered rows: correct first, then by faculty, then by name
  answeredRows.sort((a, b) => {
    if (a.is_correct !== b.is_correct) return a.is_correct ? -1 : 1;
    const facCmp = a.faculty_name.localeCompare(b.faculty_name);
    if (facCmp !== 0) return facCmp;
    return a.name.localeCompare(b.name);
  });

  noAnswerRows.sort((a, b) => {
    const facCmp = a.faculty_name.localeCompare(b.faculty_name);
    if (facCmp !== 0) return facCmp;
    return a.name.localeCompare(b.name);
  });

  const correctCount = answeredRows.filter((r) => r.is_correct).length;
  const wrongCount = answeredRows.length - correctCount;

  return {
    correct_option: correctOption,
    correct_option_text: correctOption ? options[correctOption] : '',
    answeredRows,
    noAnswerRows,
    correctCount,
    wrongCount,
    noAnswerCount: noAnswerRows.length,
  };
}

export function buildOptionStats(
  submissionRows: Array<Record<string, unknown>>,
  scoreRows: Array<Record<string, unknown>>,
  options: Record<OptionLetter, string>,
  correctOption: OptionLetter | null,
): { items: OptionStatItem[]; totalResponses: number } {
  const counts: Record<OptionLetter, number> = { A: 0, B: 0, C: 0, D: 0 };

  // Prefer submissions rows; fall back to score rows if submissions list is empty
  const source = submissionRows.length > 0 ? submissionRows : scoreRows;
  let totalResponses = 0;

  for (const row of source) {
    const opt = extractSubmissionOption(row);
    if (opt) {
      counts[opt] += 1;
      totalResponses += 1;
    }
  }

  const items: OptionStatItem[] = OPTION_LETTERS.map((letter) => {
    const count = counts[letter];
    const percentage =
      totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0;
    return {
      option: letter,
      text: options[letter],
      count,
      percentage,
      isCorrect: correctOption === letter,
    };
  });

  return { items, totalResponses };
}

export function normalizeIndividualLeaderboard(
  rows: Array<Record<string, unknown>>,
): IndividualLeaderboardRow[] {
  const mapped = rows.map((row, index) => ({
    position:
      Math.trunc(Number(row.position ?? row.rank ?? index + 1)) || index + 1,
    participant_id: asString(
      row.participant_id ?? row.id,
      `ind-${index + 1}`,
    ),
    name: asString(
      row.participant_name ?? row.name ?? row.full_name,
      'Contestant',
    ),
    faculty_name: asString(row.faculty_name ?? row.faculty, 'Other'),
    marks:
      Number(row.total_marks ?? row.marks ?? row.score ?? row.points ?? 0) || 0,
  }));

  mapped.sort((a, b) => a.position - b.position || b.marks - a.marks);
  return mapped;
}

export function normalizeFacultyLeaderboard(
  rows: Array<Record<string, unknown>>,
): FacultyLeaderboardRow[] {
  const mapped = rows.map((row, index) => ({
    position:
      Math.trunc(Number(row.position ?? row.rank ?? index + 1)) || index + 1,
    faculty_id: asString(row.faculty_id ?? row.id, `fac-${index + 1}`),
    faculty_name: asString(row.faculty_name ?? row.name ?? row.faculty, 'Faculty'),
    marks:
      Number(row.total_marks ?? row.marks ?? row.score ?? row.points ?? 0) || 0,
  }));

  mapped.sort((a, b) => a.position - b.position || b.marks - a.marks);
  return mapped;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildResultsCsv(
  competitionName: string,
  facultyRows: FacultyLeaderboardRow[],
  individualRows: IndividualLeaderboardRow[],
): string {
  const lines: string[] = [];

  lines.push(escapeCsvCell(competitionName || 'Quiz Results'));
  lines.push('');
  lines.push('Faculty Totals');
  lines.push('Position,Faculty,Marks');
  for (const row of facultyRows) {
    lines.push(
      [row.position, row.faculty_name, row.marks]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push('Individual Totals');
  lines.push('Position,Name,Faculty,Marks');
  for (const row of individualRows) {
    lines.push(
      [row.position, row.name, row.faculty_name, row.marks]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return `${lines.join('\r\n')}\r\n`;
}

export function formatCountdownSeconds(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  if (totalSeconds >= 60) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }
  return String(totalSeconds);
}

export function extractOnlineIdsFromPresence(
  presenceState: Record<string, Array<Record<string, unknown>>>,
): Set<string> {
  return extractPresenceStatus(presenceState).onlineIds;
}

export function extractPresenceStatus(
  presenceState: Record<string, Array<Record<string, unknown>>>,
): { onlineIds: Set<string>; readyIds: Set<string> } {
  const onlineIds = new Set<string>();
  const readyIds = new Set<string>();

  for (const [key, presences] of Object.entries(presenceState)) {
    if (key) onlineIds.add(key);
    for (const meta of presences) {
      const candidateIds: string[] = [];
      if (key) candidateIds.push(key);
      if (typeof meta.participant_id === 'string' && meta.participant_id) {
        candidateIds.push(meta.participant_id);
      }
      if (typeof meta.user_id === 'string' && meta.user_id) {
        candidateIds.push(meta.user_id);
      }
      if (typeof meta.id === 'string' && meta.id) {
        candidateIds.push(meta.id);
      }

      for (const id of candidateIds) {
        onlineIds.add(id);
        if (meta.ready === true) {
          readyIds.add(id);
        }
      }
    }
  }

  return { onlineIds, readyIds };
}

export interface CountdownBroadcastPayload {
  target_server_ms: number;
  question_number: number;
  round_question_id: string;
  duration_ms: number;
}

export type CountdownStepLabel = '3' | '2' | '1' | 'GO!';

export function parseCountdownBroadcast(
  raw: unknown,
): CountdownBroadcastPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const inner =
    obj.payload && typeof obj.payload === 'object'
      ? (obj.payload as Record<string, unknown>)
      : obj;

  const target = Number(inner.target_server_ms);
  if (!Number.isFinite(target) || target <= 0) return null;

  const questionNumber = Math.max(
    1,
    Math.trunc(Number(inner.question_number ?? 1)) || 1,
  );
  const durationMs = Math.max(
    1000,
    Math.trunc(Number(inner.duration_ms ?? 3000)) || 3000,
  );

  return {
    target_server_ms: target,
    question_number: questionNumber,
    round_question_id:
      typeof inner.round_question_id === 'string' ? inner.round_question_id : '',
    duration_ms: durationMs,
  };
}

export function computeCountdownOverlayStep(
  targetServerMs: number,
  serverNowMs: number,
): CountdownStepLabel | null {
  const remainingMs = targetServerMs - serverNowMs;
  if (remainingMs > 2000) return '3';
  if (remainingMs > 1000) return '2';
  if (remainingMs > 0) return '1';
  if (remainingMs > -650) return 'GO!';
  return null;
}
