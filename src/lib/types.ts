export type OptionLetter = 'A' | 'B' | 'C' | 'D';

export const OPTION_LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D'];

export type CompetitionPhase =
  | 'not_started'
  | 'waiting'
  | 'question_open'
  | 'question_closed'
  | 'answer_revealed'
  | 'stats'
  | 'leaderboard'
  | 'finished';

export type LeaderboardView = 'individual' | 'faculty';

export type CompetitionMode = 'game' | 'teams';

export interface CompetitionStateRow {
  competition_id: string;
  phase: CompetitionPhase;
  current_round_question_id: string | null;
  leaderboard_view: LeaderboardView;
  question_deadline: string | null;
  remaining_ms: number | null;
  is_paused: boolean;
  version?: number | null;
  updated_at: string;
}

export interface Competition {
  id: string;
  name: string;
  join_code: string;
  status: string | null;
  mode: CompetitionMode;
  joining_open: boolean;
  auto_play: boolean;
  reveal_seconds: number;
  leaderboard_seconds: number;
  created_at: string;
}

export interface OpenGameInfo {
  competition_id: string;
  name: string;
  joinable: boolean;
  joining_open: boolean;
  player_count: number | null;
}

export interface MyStandingTopEntry {
  rank: number;
  participant_id: string;
  name: string;
  marks: number;
  is_me: boolean;
}

export interface MyStandingData {
  rank: number | null;
  total_players: number;
  marks: number;
  participant_id: string | null;
  name: string;
  top5: MyStandingTopEntry[];
}

export interface Faculty {
  id: string;
  competition_id: string | null;
  name: string;
  created_at: string;
}

export interface JoinRequest {
  id: string;
  competition_id: string;
  faculty_id: string | null;
  name: string;
  status: string;
  created_at: string;
}

export interface Participant {
  id: string;
  competition_id: string;
  faculty_id: string | null;
  user_id: string | null;
  name: string;
  created_at: string;
}

export interface Round {
  id: string;
  competition_id: string;
  name: string;
  created_at: string;
}

export interface SavedQuestion {
  id: string;
  competition_id: string | null;
  prompt: string;
  options: Record<OptionLetter, string>;
  correct_option: OptionLetter | null;
  marks: number;
  seconds: number;
  created_at: string;
}

export interface DraftQuestion {
  tempId: string;
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter | null;
  marks: number;
  seconds: number;
  marksOverridden: boolean;
  secondsOverridden: boolean;
  adjustmentNote?: string | null;
}

export interface RoundQuestionItem {
  id: string;
  round_id: string;
  round_name: string;
  question_id: string;
  position: number;
  text: string;
  options: Record<OptionLetter, string>;
  correct_option: OptionLetter | null;
  marks: number;
  time_limit_seconds: number;
}

export interface JoinInfo {
  competition_id: string;
  competition_name: string;
  join_code: string;
  faculties: Array<{ id: string; name: string }>;
}

export type JoinRequestStatus =
  | 'none'
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'removed';

export interface ParticipantJoinStatus {
  status: JoinRequestStatus;
  request_id: string | null;
  competition_id: string | null;
  competition_name: string;
  participant_id: string | null;
  name: string;
  faculty_id: string | null;
  faculty_name: string;
  mode?: CompetitionMode | null;
}

export interface LiveQuestionData {
  round_question_id: string;
  round_name: string;
  question_number: number;
  total_questions: number;
  text: string;
  options: Record<OptionLetter, string>;
  marks: number;
  time_limit_seconds: number;
  question_deadline: string | null;
  remaining_ms: number | null;
  is_paused: boolean;
  my_answer: OptionLetter | null;
}

export interface SubmitAnswerOutcome {
  status: 'accepted' | 'closed' | 'already_submitted';
  message?: string;
}

export interface ParticipantResultData {
  round_question_id: string | null;
  is_correct: boolean;
  marks_awarded: number;
  correct_option: OptionLetter | null;
  correct_option_text: string;
  my_answer: OptionLetter | null;
  my_answer_text: string;
}

export interface RevealParticipantRow {
  participant_id: string;
  name: string;
  faculty_name: string;
  chosen_option: OptionLetter | null;
  is_correct: boolean;
  marks_awarded: number;
}

export interface RevealBreakdown {
  correct_option: OptionLetter | null;
  correct_option_text: string;
  answeredRows: RevealParticipantRow[];
  noAnswerRows: RevealParticipantRow[];
  correctCount: number;
  wrongCount: number;
  noAnswerCount: number;
}

export interface OptionStatItem {
  option: OptionLetter;
  text: string;
  count: number;
  percentage: number;
  isCorrect: boolean;
}

export interface IndividualLeaderboardRow {
  position: number;
  participant_id: string;
  name: string;
  faculty_name: string;
  marks: number;
}

export interface FacultyLeaderboardRow {
  position: number;
  faculty_id: string;
  faculty_name: string;
  marks: number;
}

export interface TimeSample {
  serverTimeMs: number;
  clientMidpointMs: number;
  rttMs: number;
  offsetMs: number;
}

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
