import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  fetchActiveCompetitionSnapshot,
  fetchJoinRequestsAndParticipants,
  type ActiveCompetitionSnapshot,
} from '../../lib/competitionService';

const DEFAULT_MARKS_KEY = 'quiz_arena_default_marks';
const DEFAULT_SECONDS_KEY = 'quiz_arena_default_seconds';

function readNumberPref(
  key: string,
  fallback: number,
  min: number,
  max?: number,
): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null || raw.trim() === '') return fallback;
    const num = Number(raw);
    if (
      Number.isInteger(num) &&
      num >= min &&
      (max === undefined || num <= max)
    ) {
      return num;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export interface StepCompletion {
  competition: boolean;
  questions: boolean;
  participants: boolean;
  goLive: boolean;
}

export interface CompetitionContextValue extends ActiveCompetitionSnapshot {
  loading: boolean;
  error: string | null;
  stepsDone: StepCompletion;
  defaultMarks: number;
  defaultSeconds: number;
  setDefaultMarks: (value: number) => void;
  setDefaultSeconds: (value: number) => void;
  refresh: () => Promise<void>;
  refreshWaitingAndParticipants: () => Promise<void>;
}

const EMPTY_SNAPSHOT: ActiveCompetitionSnapshot = {
  competition: null,
  faculties: [],
  questions: [],
  pendingRequests: [],
  participants: [],
  mainRound: null,
  mainRoundQuestionCount: 0,
  hasScores: false,
};

const CompetitionContext = createContext<CompetitionContextValue | null>(null);

export const CompetitionProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [snapshot, setSnapshot] =
    useState<ActiveCompetitionSnapshot>(EMPTY_SNAPSHOT);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [defaultMarks, setDefaultMarksState] = useState<number>(() =>
    readNumberPref(DEFAULT_MARKS_KEY, 1, 0),
  );
  const [defaultSeconds, setDefaultSecondsState] = useState<number>(() =>
    readNumberPref(DEFAULT_SECONDS_KEY, 30, 5, 600),
  );

  const setDefaultMarks = useCallback((value: number) => {
    const safe =
      Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 1;
    setDefaultMarksState(safe);
    try {
      window.localStorage.setItem(DEFAULT_MARKS_KEY, String(safe));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setDefaultSeconds = useCallback((value: number) => {
    const rounded = Number.isFinite(value) ? Math.trunc(value) : 30;
    const safe = rounded >= 5 && rounded <= 600 ? rounded : 30;
    setDefaultSecondsState(safe);
    try {
      window.localStorage.setItem(DEFAULT_SECONDS_KEY, String(safe));
    } catch {
      // ignore storage errors
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const next = await fetchActiveCompetitionSnapshot();
      setSnapshot(next);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load competition details. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshWaitingAndParticipants = useCallback(async () => {
    if (!snapshot.competition?.id) return;
    try {
      const { pendingRequests, participants } =
        await fetchJoinRequestsAndParticipants(snapshot.competition.id);
      setSnapshot((prev) => ({
        ...prev,
        pendingRequests,
        participants,
      }));
    } catch {
      // Background refresh failure should not disrupt the screen
    }
  }, [snapshot.competition?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stepsDone = useMemo<StepCompletion>(
    () => ({
      competition: Boolean(
        snapshot.competition &&
          (snapshot.competition.mode === 'game' ||
            snapshot.faculties.length > 0),
      ),
      questions: snapshot.questions.length > 0,
      participants: snapshot.participants.length > 0,
      goLive: snapshot.mainRoundQuestionCount > 0,
    }),
    [
      snapshot.competition,
      snapshot.faculties.length,
      snapshot.questions.length,
      snapshot.participants.length,
      snapshot.mainRoundQuestionCount,
    ],
  );

  const value = useMemo<CompetitionContextValue>(
    () => ({
      ...snapshot,
      loading,
      error,
      stepsDone,
      defaultMarks,
      defaultSeconds,
      setDefaultMarks,
      setDefaultSeconds,
      refresh,
      refreshWaitingAndParticipants,
    }),
    [
      snapshot,
      loading,
      error,
      stepsDone,
      defaultMarks,
      defaultSeconds,
      setDefaultMarks,
      setDefaultSeconds,
      refresh,
      refreshWaitingAndParticipants,
    ],
  );

  return (
    <CompetitionContext.Provider value={value}>
      {children}
    </CompetitionContext.Provider>
  );
};

export function useCompetition(): CompetitionContextValue {
  const ctx = useContext(CompetitionContext);
  if (!ctx) {
    throw new Error('useCompetition must be used within CompetitionProvider.');
  }
  return ctx;
}
