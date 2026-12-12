import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Check,
  Download,
  ExternalLink,
  FileQuestion,
  Flag,
  Monitor,
  Pause,
  Play,
  Radio,
  SkipForward,
  Square,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Button,
  CircularTimer,
  CountdownOverlay,
  Modal,
  Spinner,
  useToast,
} from '../../../components';
import { updateCompetitionSettings } from '../../../lib/competitionService';
import {
  computeDirectorPlan,
  isIgnorableDirectorError,
} from '../../../lib/gameModeLogic';
import {
  adminCloseQuestion,
  adminPause,
  adminResume,
  adminRevealAnswer,
  adminSetDisplay,
  adminStartQuestion,
  fetchLeaderboardsForCsv,
  fetchLiveControlSnapshot,
  type LiveControlSnapshot,
} from '../../../lib/liveAdminService';
import {
  buildResultsCsv,
  extractPresenceStatus,
  getNextRoundQuestion,
  getPhaseLabel,
  type CountdownBroadcastPayload,
} from '../../../lib/liveQuizLogic';
import { OPTION_THEMES } from '../../../lib/optionColors';
import { supabase } from '../../../lib/supabase';
import { computeRemainingMs } from '../../../lib/timeSync';
import {
  OPTION_LETTERS,
  type LeaderboardView,
  type RoundQuestionItem,
} from '../../../lib/types';
import {
  useServerCountdown,
  useServerTimeOffset,
} from '../../../lib/useServerTimeOffset';
import { useCompetition } from '../CompetitionContext';

function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const LiveControlPage: React.FC = () => {
  const {
    competition,
    faculties,
    participants,
    loading: compLoading,
    refresh: refreshCompetitionContext,
  } = useCompetition();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { offsetMs, synced: timeSynced } = useServerTimeOffset();

  const [snapshot, setSnapshot] = useState<LiveControlSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [readyIds, setReadyIds] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [leaderboardChoice, setLeaderboardChoice] =
    useState<LeaderboardView>('individual');

  const [countdownOverlay, setCountdownOverlay] =
    useState<CountdownBroadcastPayload | null>(null);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);

  // Smooth tick for Game Director status countdown ("Next: leaderboard in 4s")
  const [directorClockMs, setDirectorClockMs] = useState<number>(() => Date.now());

  const autoClosedKeyRef = useRef<string | null>(null);
  const autoRevealedClosedKeyRef = useRef<string | null>(null);
  const autoRevealTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const directorTimerRef = useRef<number | null>(null);
  const firedDirectorKeysRef = useRef<Set<string>>(new Set());
  const autostartHandledRef = useRef<boolean>(false);
  const competitionChannelRef = useRef<
    ReturnType<NonNullable<typeof supabase>['channel']> | null
  >(null);
  const isBusy = busyAction !== null;

  const refreshLive = useCallback(async () => {
    if (!competition?.id) return;
    try {
      const next = await fetchLiveControlSnapshot(competition.id);
      setSnapshot(next);
      setLoadError(null);
      if (next.state.phase === 'leaderboard') {
        setLeaderboardChoice(next.state.leaderboard_view);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not load live control right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [competition?.id]);

  // Initial load + realtime on competition_state, submissions, participants + Presence + focus + 3s poll
  useEffect(() => {
    if (!competition?.id || !supabase) {
      setLoading(false);
      return;
    }

    const client = supabase;
    const compId = competition.id;
    let active = true;

    const safeRefresh = () => {
      if (active) void refreshLive();
    };

    safeRefresh();

    const dbChannel = client
      .channel(`live-control-${compId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'competition_state',
          filter: `competition_id=eq.${compId}`,
        },
        safeRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'submissions',
        },
        safeRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'participants',
          filter: `competition_id=eq.${compId}`,
        },
        safeRefresh,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') safeRefresh();
      });

    const presenceChannel = client.channel(`competition:${compId}`, {
      config: {
        broadcast: { self: false },
      },
    });
    competitionChannelRef.current = presenceChannel;

    const syncPresence = () => {
      if (!active) return;
      const presenceState = presenceChannel.presenceState() as Record<
        string,
        Array<Record<string, unknown>>
      >;
      const status = extractPresenceStatus(presenceState);
      setOnlineIds(status.onlineIds);
      setReadyIds(status.readyIds);
    };

    presenceChannel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') safeRefresh();
    };
    const handleFocus = () => safeRefresh();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    const poll = window.setInterval(safeRefresh, 3000);

    return () => {
      active = false;
      competitionChannelRef.current = null;
      if (autoRevealTimerRef.current !== null) {
        window.clearTimeout(autoRevealTimerRef.current);
        autoRevealTimerRef.current = null;
      }
      if (countdownTimerRef.current !== null) {
        window.clearTimeout(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (directorTimerRef.current !== null) {
        window.clearTimeout(directorTimerRef.current);
        directorTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(poll);
      void client.removeChannel(dbChannel);
      void client.removeChannel(presenceChannel);
    };
  }, [competition?.id, refreshLive]);

  const state = snapshot?.state ?? null;
  const roundQuestions = useMemo(
    () =>
      [...(snapshot?.roundQuestions ?? [])].sort(
        (a, b) => a.position - b.position,
      ),
    [snapshot?.roundQuestions],
  );
  const currentRq = snapshot?.currentRoundQuestion ?? null;

  const liveSettings = snapshot?.competitionSettings ?? {
    mode: competition?.mode ?? 'teams',
    joining_open: competition?.joining_open ?? true,
    auto_play: competition?.auto_play ?? true,
    reveal_seconds: competition?.reveal_seconds ?? 5,
    leaderboard_seconds: competition?.leaderboard_seconds ?? 6,
  };
  const isGameMode = liveSettings.mode === 'game';
  const autoPlayEnabled = isGameMode && liveSettings.auto_play;

  // 250ms tick for live status text countdown when in game mode
  useEffect(() => {
    if (!isGameMode) return;
    const id = window.setInterval(() => {
      setDirectorClockMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [isGameMode]);

  const currentQuestionIndex = useMemo(() => {
    if (!currentRq) return -1;
    return roundQuestions.findIndex((rq) => rq.id === currentRq.id);
  }, [roundQuestions, currentRq]);

  const nextRq = useMemo(
    () =>
      getNextRoundQuestion(
        roundQuestions,
        state?.current_round_question_id ?? null,
      ),
    [roundQuestions, state?.current_round_question_id],
  );

  const facultyNameById = useMemo(() => {
    const map = new Map<string, string>();
    faculties.forEach((f) => map.set(f.id, f.name));
    return map;
  }, [faculties]);

  const onlineAcceptedCount = useMemo(() => {
    return participants.filter(
      (p) => onlineIds.has(p.id) || Boolean(p.user_id && onlineIds.has(p.user_id)),
    ).length;
  }, [participants, onlineIds]);

  const readyParticipantsList = useMemo(() => {
    return participants.map((p) => ({
      id: p.id,
      name: p.name,
      facultyName: (p.faculty_id && facultyNameById.get(p.faculty_id)) || '',
      ready: readyIds.has(p.id) || Boolean(p.user_id && readyIds.has(p.user_id)),
      online:
        onlineIds.has(p.id) || Boolean(p.user_id && onlineIds.has(p.user_id)),
    }));
  }, [participants, facultyNameById, readyIds, onlineIds]);

  const readyAcceptedCount = useMemo(
    () => readyParticipantsList.filter((p) => p.ready).length,
    [readyParticipantsList],
  );

  const totalAcceptedCount = Math.max(
    participants.length,
    snapshot?.acceptedCount ?? 0,
  );

  // Server-synced countdown
  const remainingMs = useServerCountdown(
    state?.question_deadline ?? null,
    state?.is_paused ?? false,
    state?.remaining_ms ?? null,
    offsetMs,
    state?.phase === 'question_open',
  );

  const runAction = useCallback(
    async (
      actionName: string,
      fn: () => Promise<void>,
      options?: { ignoreAlreadyDone?: boolean },
    ) => {
      setActionError(null);
      setBusyAction(actionName);
      try {
        await fn();
        await refreshLive();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'That action could not be completed. Please try again.';
        if (options?.ignoreAlreadyDone && isIgnorableDirectorError(message)) {
          await refreshLive();
        } else {
          console.error(`[QuizArena] Live action "${actionName}" failed:`, err);
          setActionError(message);
        }
      } finally {
        setBusyAction(null);
      }
    },
    [refreshLive],
  );

  // Dismiss countdown overlay automatically once question_open begins
  useEffect(() => {
    if (state?.phase === 'question_open' && countdownOverlay) {
      if (
        !countdownOverlay.round_question_id ||
        state.current_round_question_id === countdownOverlay.round_question_id
      ) {
        setCountdownOverlay(null);
      }
    }
  }, [state?.phase, state?.current_round_question_id, countdownOverlay]);

  // 3, 2, 1, GO! Broadcast countdown before starting a question
  const startQuestionWithCountdown = useCallback(
    async (
      targetRq: RoundQuestionItem,
      questionNumber: number,
      actionKey: string,
      options?: { ignoreAlreadyDone?: boolean },
    ) => {
      if (!competition?.id) return;
      if (countdownTimerRef.current !== null) {
        window.clearTimeout(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }

      setActionError(null);
      setBusyAction(actionKey);

      const durationMs = 3000;
      const payload: CountdownBroadcastPayload = {
        target_server_ms: Date.now() + offsetMs + durationMs,
        question_number: questionNumber,
        round_question_id: targetRq.id,
        duration_ms: durationMs,
      };

      setCountdownOverlay(payload);

      try {
        const channel = competitionChannelRef.current;
        if (channel) {
          await channel.send({
            type: 'broadcast',
            event: 'countdown',
            payload,
          });
        }
      } catch (err) {
        console.error('[QuizArena] Countdown broadcast failed:', err);
      }

      countdownTimerRef.current = window.setTimeout(() => {
        countdownTimerRef.current = null;
        void (async () => {
          try {
            await adminStartQuestion(competition.id, targetRq.id);
            await refreshLive();
          } catch (err) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Could not start the question. Please try again.';
            if (options?.ignoreAlreadyDone && isIgnorableDirectorError(msg)) {
              await refreshLive();
            } else {
              console.error('[QuizArena] Start question failed:', err);
              setActionError(msg);
            }
          } finally {
            setCountdownOverlay(null);
            setBusyAction(null);
          }
        })();
      }, durationMs);
    },
    [competition?.id, offsetMs, refreshLive],
  );

  // Handle ?autostart=1 from Step 4's "Start game" button
  useEffect(() => {
    if (
      autostartHandledRef.current ||
      !isGameMode ||
      !competition?.id ||
      !state ||
      roundQuestions.length === 0 ||
      isBusy
    ) {
      return;
    }

    if (searchParams.get('autostart') !== '1') return;

    autostartHandledRef.current = true;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('autostart');
    setSearchParams(nextParams, { replace: true });

    if (state.phase === 'waiting' || state.phase === 'not_started') {
      const first = roundQuestions[0];
      if (first) {
        void startQuestionWithCountdown(first, 1, 'start-game', {
          ignoreAlreadyDone: true,
        });
      }
    }
  }, [
    isGameMode,
    competition?.id,
    state,
    roundQuestions,
    isBusy,
    searchParams,
    setSearchParams,
    startQuestionWithCountdown,
  ]);

  // --- PART C: GAME DIRECTOR (auto-play) — runs ONLY here on LiveControlPage ---
  const directorPlan = useMemo(
    () =>
      computeDirectorPlan({
        mode: liveSettings.mode,
        autoPlay: liveSettings.auto_play,
        state,
        roundQuestions,
        revealSeconds: liveSettings.reveal_seconds,
        leaderboardSeconds: liveSettings.leaderboard_seconds,
        nowServerMs: directorClockMs + offsetMs,
      }),
    [
      liveSettings.mode,
      liveSettings.auto_play,
      liveSettings.reveal_seconds,
      liveSettings.leaderboard_seconds,
      state,
      roundQuestions,
      directorClockMs,
      offsetMs,
    ],
  );

  useEffect(() => {
    if (directorTimerRef.current !== null) {
      window.clearTimeout(directorTimerRef.current);
      directorTimerRef.current = null;
    }

    if (
      !isGameMode ||
      !autoPlayEnabled ||
      !competition?.id ||
      !state ||
      !timeSynced
    ) {
      return;
    }

    const freshPlan = computeDirectorPlan({
      mode: liveSettings.mode,
      autoPlay: liveSettings.auto_play,
      state,
      roundQuestions,
      revealSeconds: liveSettings.reveal_seconds,
      leaderboardSeconds: liveSettings.leaderboard_seconds,
      nowServerMs: Date.now() + offsetMs,
    });

    if (freshPlan.action === 'none' || !freshPlan.transitionKey) {
      return;
    }

    if (firedDirectorKeysRef.current.has(freshPlan.transitionKey)) {
      return;
    }

    const compId = competition.id;
    const transitionKey = freshPlan.transitionKey;

    directorTimerRef.current = window.setTimeout(() => {
      directorTimerRef.current = null;
      if (firedDirectorKeysRef.current.has(transitionKey)) return;
      firedDirectorKeysRef.current.add(transitionKey);

      if (freshPlan.action === 'close_and_reveal') {
        void runAction(
          'director-close-reveal',
          async () => {
            try {
              await adminCloseQuestion(compId);
            } catch (err) {
              const msg = err instanceof Error ? err.message : '';
              if (!isIgnorableDirectorError(msg)) throw err;
            }
            await adminRevealAnswer(compId);
          },
          { ignoreAlreadyDone: true },
        );
      } else if (freshPlan.action === 'reveal_only') {
        void runAction(
          'director-reveal',
          () => adminRevealAnswer(compId),
          { ignoreAlreadyDone: true },
        );
      } else if (freshPlan.action === 'show_leaderboard') {
        void runAction(
          'director-leaderboard',
          () => adminSetDisplay(compId, 'leaderboard', 'individual'),
          { ignoreAlreadyDone: true },
        );
      } else if (
        freshPlan.action === 'next_question' &&
        freshPlan.targetRq &&
        freshPlan.targetQuestionNumber !== null
      ) {
        void startQuestionWithCountdown(
          freshPlan.targetRq,
          freshPlan.targetQuestionNumber,
          'director-next-question',
          { ignoreAlreadyDone: true },
        );
      } else if (freshPlan.action === 'finish') {
        void runAction(
          'director-finish',
          () => adminSetDisplay(compId, 'finished', null),
          { ignoreAlreadyDone: true },
        );
      }
    }, freshPlan.delayMs);

    return () => {
      if (directorTimerRef.current !== null) {
        window.clearTimeout(directorTimerRef.current);
        directorTimerRef.current = null;
      }
    };
  }, [
    isGameMode,
    autoPlayEnabled,
    competition?.id,
    state?.phase,
    state?.version,
    state?.updated_at,
    state?.question_deadline,
    state?.is_paused,
    state?.current_round_question_id,
    roundQuestions,
    liveSettings.mode,
    liveSettings.auto_play,
    liveSettings.reveal_seconds,
    liveSettings.leaderboard_seconds,
    offsetMs,
    timeSynced,
    runAction,
    startQuestionWithCountdown,
  ]);

  // --- TEAMS MODE (and manual game mode) automatic close + reveal on timer expiry ---
  useEffect(() => {
    if (autoPlayEnabled) return; // Game Director handles this when auto-play is active
    if (
      !competition?.id ||
      !state ||
      state.phase !== 'question_open' ||
      state.is_paused ||
      !state.question_deadline ||
      !timeSynced
    ) {
      return;
    }

    if (remainingMs > 0) return;
    if (computeRemainingMs(state.question_deadline, offsetMs, Date.now()) > 0) {
      return;
    }

    const autoKey = `${state.current_round_question_id ?? 'q'}:${state.question_deadline}`;
    if (autoClosedKeyRef.current === autoKey) return;
    autoClosedKeyRef.current = autoKey;

    const compId = competition.id;
    autoRevealTimerRef.current = window.setTimeout(() => {
      autoRevealTimerRef.current = null;
      void runAction(
        'auto-close-reveal',
        async () => {
          await adminCloseQuestion(compId);
          await adminRevealAnswer(compId);
        },
        { ignoreAlreadyDone: true },
      );
    }, 1000);
  }, [
    autoPlayEnabled,
    competition?.id,
    state,
    remainingMs,
    offsetMs,
    timeSynced,
    runAction,
  ]);

  // If organiser refreshes while phase is already question_closed (non-auto-play), finish reveal once
  useEffect(() => {
    if (autoPlayEnabled) return;
    if (!competition?.id || !state || state.phase !== 'question_closed' || isBusy) {
      return;
    }
    const closedKey = state.current_round_question_id ?? 'closed';
    if (autoRevealedClosedKeyRef.current === closedKey) return;
    autoRevealedClosedKeyRef.current = closedKey;

    void runAction(
      'auto-reveal',
      () => adminRevealAnswer(competition.id),
      { ignoreAlreadyDone: true },
    );
  }, [autoPlayEnabled, competition?.id, state, isBusy, runAction]);

  // Game Mode controls: Pause game, Resume, Skip
  const handlePauseGame = async () => {
    if (!competition?.id) return;
    if (directorTimerRef.current !== null) {
      window.clearTimeout(directorTimerRef.current);
      directorTimerRef.current = null;
    }
    await runAction('pause-game', async () => {
      await updateCompetitionSettings(competition.id, { auto_play: false });
      if (state?.phase === 'question_open' && !state.is_paused) {
        await adminPause(competition.id);
      }
      await refreshCompetitionContext();
    });
  };

  const handleResumeGame = async () => {
    if (!competition?.id) return;
    // Allow re-scheduling transitions cleanly after resume
    firedDirectorKeysRef.current.clear();
    await runAction('resume-game', async () => {
      await updateCompetitionSettings(competition.id, { auto_play: true });
      if (state?.phase === 'question_open' && state.is_paused) {
        await adminResume(competition.id);
      }
      await refreshCompetitionContext();
    });
  };

  const handleSkipStep = async () => {
    if (!competition?.id || !state) return;
    if (directorTimerRef.current !== null) {
      window.clearTimeout(directorTimerRef.current);
      directorTimerRef.current = null;
    }
    if (directorPlan.transitionKey) {
      firedDirectorKeysRef.current.add(directorPlan.transitionKey);
    }

    if (state.phase === 'question_open') {
      await runAction(
        'skip-step',
        async () => {
          try {
            await adminCloseQuestion(competition.id);
          } catch (err) {
            const msg = err instanceof Error ? err.message : '';
            if (!isIgnorableDirectorError(msg)) throw err;
          }
          await adminRevealAnswer(competition.id);
        },
        { ignoreAlreadyDone: true },
      );
      return;
    }

    if (state.phase === 'question_closed') {
      await runAction(
        'skip-step',
        () => adminRevealAnswer(competition.id),
        { ignoreAlreadyDone: true },
      );
      return;
    }

    if (state.phase === 'answer_revealed' || state.phase === 'stats') {
      await runAction(
        'skip-step',
        () => adminSetDisplay(competition.id, 'leaderboard', 'individual'),
        { ignoreAlreadyDone: true },
      );
      return;
    }

    if (state.phase === 'leaderboard') {
      if (nextRq) {
        const nextNum = Math.max(
          1,
          roundQuestions.findIndex((rq) => rq.id === nextRq.id) + 1,
        );
        await startQuestionWithCountdown(nextRq, nextNum, 'skip-step', {
          ignoreAlreadyDone: true,
        });
      } else {
        await runAction(
          'skip-step',
          () => adminSetDisplay(competition.id, 'finished', null),
          { ignoreAlreadyDone: true },
        );
      }
    }
  };

  const handleDownloadResults = async () => {
    if (!competition?.id) return;
    setActionError(null);
    setDownloadingCsv(true);
    try {
      const { faculty, individual } = await fetchLeaderboardsForCsv(
        competition.id,
      );
      const csv = buildResultsCsv(
        competition.name,
        isGameMode ? [] : faculty,
        individual,
      );
      const safeName =
        competition.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'quiz';
      triggerCsvDownload(`${safeName}-results.csv`, csv);
      toast.success('Results downloaded');
    } catch (err) {
      console.error('[QuizArena] Download results failed:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Could not download results right now.',
      );
    } finally {
      setDownloadingCsv(false);
    }
  };

  if (compLoading || loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading live control..." />
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Live control
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Run the quiz step by step from here.
          </p>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <Radio className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Set up your competition and questions before opening live control.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (roundQuestions.length === 0) {
    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
              Live control
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {competition.name}
            </p>
          </div>
          <a
            href="/projector"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-strong bg-surface-elevated px-4 text-xs font-medium text-ink-primary transition-colors duration-200 hover:bg-surface-hover whitespace-nowrap shrink-0"
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open projector screen</span>
            <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
          </a>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <FileQuestion className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            No questions ready for the round
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Choose how many questions to play on the Go live page first.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/go-live"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover"
            >
              Go to Go live
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const phase = state?.phase ?? 'not_started';
  const phaseLabel = state ? getPhaseLabel(state) : 'Not started';
  const isLastQuestion = currentRq !== null && nextRq === null;
  const inPostRevealStage =
    phase === 'answer_revealed' ||
    phase === 'stats' ||
    phase === 'leaderboard';
  const isGameActive =
    phase === 'question_open' ||
    phase === 'question_closed' ||
    phase === 'answer_revealed' ||
    phase === 'stats' ||
    phase === 'leaderboard';

  const projectorSummary = (() => {
    switch (phase) {
      case 'not_started':
      case 'waiting':
        return isGameMode
          ? `Showing the join address, QR code, and ${totalAcceptedCount} ${totalAcceptedCount === 1 ? 'player' : 'players'} in the lobby.`
          : `Showing the welcome screen for ${competition.name} with ${totalAcceptedCount} accepted ${totalAcceptedCount === 1 ? 'participant' : 'participants'}.`;
      case 'question_open':
        return state?.is_paused
          ? `Showing Question ${currentQuestionIndex + 1} of ${roundQuestions.length} (Paused).`
          : `Showing Question ${currentQuestionIndex + 1} of ${roundQuestions.length} with live countdown and ${snapshot?.answeredCount ?? 0} of ${totalAcceptedCount} answered.`;
      case 'question_closed':
        return `Showing TIME'S UP for Question ${currentQuestionIndex + 1}.`;
      case 'answer_revealed':
        return `Showing the correct answer (${currentRq?.correct_option ?? '—'}) and player results.`;
      case 'stats':
        return 'Showing the A, B, C, D answer chart with percentages.';
      case 'leaderboard':
        return isGameMode
          ? `Showing the top 10 players after Question ${currentQuestionIndex + 1} of ${roundQuestions.length}.`
          : state?.leaderboard_view === 'faculty'
            ? 'Showing the faculty leaderboard.'
            : 'Showing the individual leaderboard.';
      case 'finished':
        return 'Showing the winner podium and final results.';
    }
  })();

  return (
    <div className="space-y-8">
      {/* Header row with always-visible Open projector screen + online count */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Live control
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-secondary">
            <span>{competition.name}</span>
            <span aria-hidden="true">&middot;</span>
            <span
              data-testid="live-phase-label"
              className="font-semibold text-ink-primary"
            >
              {phaseLabel}
            </span>
            <span aria-hidden="true">&middot;</span>
            <span
              data-testid="live-online-count"
              className="inline-flex items-center gap-1.5 tabular-nums"
            >
              <Users className="h-3.5 w-3.5 text-accent-light" aria-hidden="true" />
              <span>
                {onlineAcceptedCount} of {totalAcceptedCount} online
              </span>
            </span>
          </div>
        </div>

        <a
          href="/projector"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-strong bg-surface-elevated px-4 text-sm font-medium text-ink-primary transition-colors duration-200 hover:bg-surface-hover whitespace-nowrap shrink-0"
        >
          <Monitor className="h-4 w-4 text-accent-light" aria-hidden="true" />
          <span>Open projector screen</span>
          <ExternalLink className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
        </a>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-sm text-red-200"
        >
          {loadError}
        </div>
      )}

      {/* Main Live Stage Card */}
      <section className="arena-card space-y-6 p-6 sm:p-8">
        {/* Top strip: Question progress, Game Director status line, & circular countdown */}
        <div className="flex flex-wrap items-center justify-between gap-6 border-b border-border-subtle pb-6">
          <div>
            <p className="text-xs font-medium text-ink-muted">Current status</p>
            <p className="mt-1 font-display text-2xl font-bold text-white">
              {phaseLabel}
            </p>
            {currentRq &&
              phase !== 'not_started' &&
              phase !== 'waiting' &&
              phase !== 'finished' && (
                <p className="mt-1 text-sm text-ink-secondary tabular-nums">
                  {isGameMode
                    ? `Question ${currentQuestionIndex + 1} of ${roundQuestions.length}`
                    : `${currentRq.round_name} · Question ${currentQuestionIndex + 1} of ${roundQuestions.length}`}
                </p>
              )}
            {isGameMode && directorPlan.statusText && (
              <p
                data-testid="director-status-line"
                className="mt-2 text-sm font-medium text-accent-light tabular-nums"
              >
                {directorPlan.statusText}
              </p>
            )}
          </div>

          {(phase === 'question_open' || phase === 'question_closed') && (
            <div className="flex items-center gap-6">
              <div className="text-right">
                <p className="text-xs font-medium text-ink-muted">Answered</p>
                <p
                  data-testid="live-answered-counter"
                  className="mt-1 font-display text-2xl font-bold text-ink-primary tabular-nums"
                >
                  {snapshot?.answeredCount ?? 0} of {totalAcceptedCount} answered
                </p>
              </div>

              <div data-testid="live-countdown">
                <CircularTimer
                  remainingMs={phase === 'question_closed' ? 0 : remainingMs}
                  totalSeconds={currentRq?.time_limit_seconds ?? 30}
                  isPaused={Boolean(state?.is_paused)}
                  isClosed={phase === 'question_closed'}
                  size="sm"
                  showUnit
                />
              </div>
            </div>
          )}
        </div>

        {/* Current question preview */}
        {currentRq &&
          (phase === 'question_open' ||
            phase === 'question_closed' ||
            phase === 'answer_revealed' ||
            phase === 'stats') && (
            <div className="space-y-4">
              <p className="font-display text-xl font-semibold leading-snug text-white sm:text-2xl">
                {currentRq.text}
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                {OPTION_LETTERS.map((letter) => {
                  const isRevealed =
                    phase === 'answer_revealed' || phase === 'stats';
                  const isCorrect =
                    isRevealed && currentRq.correct_option === letter;
                  const theme = OPTION_THEMES[letter];

                  return (
                    <div
                      key={letter}
                      className={[
                        'flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-all duration-200',
                        isCorrect
                          ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100 shadow-[0_0_24px_-6px_rgba(16,185,129,0.45)]'
                          : isRevealed
                            ? 'border-border-subtle bg-canvas/60 text-ink-muted opacity-60'
                            : `${theme.border} ${theme.bg} text-ink-primary`,
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-xs font-bold',
                          isCorrect
                            ? 'bg-emerald-500 text-slate-950'
                            : isRevealed
                              ? 'bg-surface text-ink-muted'
                              : theme.badge,
                        ].join(' ')}
                      >
                        {isCorrect ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          letter
                        )}
                      </span>
                      <span className="font-medium text-ink-primary">
                        {currentRq.options[letter]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        {/* Phase-specific controls */}
        <div className="space-y-4 pt-2">
          {/* LOBBY / WAITING ROOM LIST */}
          {(phase === 'not_started' || phase === 'waiting') && (
            <div
              data-testid="live-ready-panel"
              className="space-y-3 rounded-xl border border-border-subtle bg-canvas/70 p-4 sm:p-5"
            >
              {isGameMode ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      data-testid="live-ready-count"
                      className="text-sm font-semibold text-ink-primary tabular-nums"
                    >
                      {totalAcceptedCount}{' '}
                      {totalAcceptedCount === 1 ? 'player' : 'players'} in the
                      lobby
                    </p>
                    <p className="text-xs text-ink-muted">
                      Press Start game whenever you are ready.
                    </p>
                  </div>

                  {participants.length === 0 ? (
                    <p className="text-sm text-ink-secondary">
                      Waiting for players to join...
                    </p>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {participants.slice(0, 30).map((member) => {
                        const isOnline =
                          onlineIds.has(member.id) ||
                          Boolean(member.user_id && onlineIds.has(member.user_id));
                        return (
                          <li
                            key={member.id}
                            className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-sm text-ink-primary"
                          >
                            <span
                              aria-hidden="true"
                              className={[
                                'h-2 w-2 rounded-full',
                                isOnline ? 'bg-emerald-400' : 'bg-border-strong',
                              ].join(' ')}
                            />
                            <span className="max-w-[12rem] truncate font-medium">
                              {member.name}
                            </span>
                          </li>
                        );
                      })}
                      {participants.length > 30 && (
                        <li className="inline-flex items-center rounded-xl border border-border-subtle bg-surface px-3.5 py-2 text-sm text-ink-secondary tabular-nums">
                          +{participants.length - 30} more
                        </li>
                      )}
                    </ul>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      data-testid="live-ready-count"
                      className="text-sm font-semibold text-ink-primary tabular-nums"
                    >
                      {readyAcceptedCount} of {totalAcceptedCount} participants
                      ready
                    </p>
                    <p className="text-xs text-ink-muted">
                      You can start whenever you are ready.
                    </p>
                  </div>

                  {readyParticipantsList.length === 0 ? (
                    <p className="text-sm text-ink-secondary">
                      No accepted participants yet.
                    </p>
                  ) : (
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {readyParticipantsList.map((member) => (
                        <li
                          key={member.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-sm"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              aria-hidden="true"
                              className={[
                                'h-2.5 w-2.5 shrink-0 rounded-full',
                                member.ready
                                  ? 'bg-emerald-400'
                                  : 'bg-border-strong',
                              ].join(' ')}
                            />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink-primary">
                                {member.name}
                              </p>
                              {member.facultyName && (
                                <p className="truncate text-xs text-ink-muted">
                                  {member.facultyName}
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            className={[
                              'text-xs font-medium shrink-0',
                              member.ready
                                ? 'text-emerald-300'
                                : 'text-ink-muted',
                            ].join(' ')}
                          >
                            {member.ready ? 'Ready' : 'Waiting'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          {/* NOT STARTED */}
          {phase === 'not_started' && (
            <div className="flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                loading={busyAction === 'open-waiting'}
                disabled={isBusy}
                onClick={() =>
                  void runAction('open-waiting', () =>
                    adminSetDisplay(competition.id, 'waiting', null),
                  )
                }
                className="h-12 px-7 text-base"
              >
                {isGameMode ? 'Open lobby' : 'Open the waiting room'}
              </Button>
            </div>
          )}

          {/* WAITING */}
          {phase === 'waiting' && (
            <div className="flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                loading={busyAction === 'start-q1' || busyAction === 'start-game'}
                disabled={isBusy || roundQuestions.length === 0}
                leftIcon={<Play className="h-5 w-5" />}
                onClick={() => {
                  const first = roundQuestions[0];
                  if (!first) return;
                  void startQuestionWithCountdown(
                    first,
                    1,
                    isGameMode ? 'start-game' : 'start-q1',
                    { ignoreAlreadyDone: isGameMode },
                  );
                }}
                className="h-12 px-7 text-base"
              >
                {isGameMode ? 'Start game' : 'Start question 1'}
              </Button>
            </div>
          )}

          {/* GAME MODE DIRECTOR CONTROLS */}
          {isGameMode && isGameActive && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                {autoPlayEnabled ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    loading={busyAction === 'pause-game'}
                    disabled={isBusy}
                    leftIcon={<Pause className="h-4 w-4" />}
                    onClick={() => void handlePauseGame()}
                    className="h-12 px-6 text-base"
                  >
                    Pause game
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    loading={busyAction === 'resume-game'}
                    disabled={isBusy}
                    leftIcon={<Play className="h-4 w-4" />}
                    onClick={() => void handleResumeGame()}
                    className="h-12 px-6 text-base"
                  >
                    Resume
                  </Button>
                )}

                <Button
                  variant="secondary"
                  size="lg"
                  loading={busyAction === 'skip-step'}
                  disabled={isBusy}
                  leftIcon={<SkipForward className="h-4 w-4" />}
                  onClick={() => void handleSkipStep()}
                  className="h-12 px-6 text-base"
                >
                  Skip
                </Button>

                {phase === 'question_open' && (
                  <Button
                    variant="ghost"
                    size="md"
                    loading={busyAction === 'close-early'}
                    disabled={isBusy}
                    leftIcon={<Square className="h-4 w-4" />}
                    onClick={() =>
                      void runAction(
                        'close-early',
                        async () => {
                          await adminCloseQuestion(competition.id);
                          await adminRevealAnswer(competition.id);
                        },
                        { ignoreAlreadyDone: true },
                      )
                    }
                    className="border border-border-strong"
                  >
                    Close early
                  </Button>
                )}
              </div>

              {/* Manual buttons shown whenever auto-play is turned off in game mode */}
              {!autoPlayEnabled && inPostRevealStage && (
                <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-4">
                  <Button
                    variant={phase === 'leaderboard' ? 'secondary' : 'ghost'}
                    size="md"
                    loading={busyAction === 'show-leaderboard'}
                    disabled={isBusy}
                    leftIcon={<Trophy className="h-4 w-4" />}
                    onClick={() =>
                      void runAction('show-leaderboard', () =>
                        adminSetDisplay(
                          competition.id,
                          'leaderboard',
                          'individual',
                        ),
                      )
                    }
                    className="border border-border-strong"
                  >
                    Show leaderboard
                  </Button>

                  {!isLastQuestion && nextRq ? (
                    <Button
                      variant="primary"
                      size="md"
                      loading={busyAction === 'next-question'}
                      disabled={isBusy}
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                      onClick={() =>
                        void startQuestionWithCountdown(
                          nextRq,
                          Math.max(2, currentQuestionIndex + 2),
                          'next-question',
                          { ignoreAlreadyDone: true },
                        )
                      }
                    >
                      Next question
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="md"
                      loading={busyAction === 'finish'}
                      disabled={isBusy}
                      leftIcon={<Flag className="h-4 w-4" />}
                      onClick={() => setConfirmFinishOpen(true)}
                    >
                      Finish quiz
                    </Button>
                  )}
                </div>
              )}

              <p
                data-testid="director-laptop-note"
                className="text-xs text-ink-muted"
              >
                Keep this page open on the organiser laptop while the game runs.
              </p>
            </div>
          )}

          {/* TEAMS MODE CONTROLS (unchanged) */}
          {!isGameMode && phase === 'question_open' && (
            <div className="flex flex-wrap items-center gap-3">
              {state?.is_paused ? (
                <Button
                  variant="primary"
                  size="lg"
                  loading={busyAction === 'resume'}
                  disabled={isBusy}
                  leftIcon={<Play className="h-4 w-4" />}
                  onClick={() =>
                    void runAction('resume', () => adminResume(competition.id))
                  }
                  className="h-12 px-6 text-base"
                >
                  Resume
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="lg"
                  loading={busyAction === 'pause'}
                  disabled={isBusy}
                  leftIcon={<Pause className="h-4 w-4" />}
                  onClick={() =>
                    void runAction('pause', () => adminPause(competition.id))
                  }
                  className="h-12 px-6 text-base"
                >
                  Pause
                </Button>
              )}

              <Button
                variant="ghost"
                size="md"
                loading={busyAction === 'close-early'}
                disabled={isBusy}
                leftIcon={<Square className="h-4 w-4" />}
                onClick={() =>
                  void runAction('close-early', async () => {
                    await adminCloseQuestion(competition.id);
                    await adminRevealAnswer(competition.id);
                  })
                }
                className="border border-border-strong"
              >
                Close early
              </Button>
            </div>
          )}

          {!isGameMode && phase === 'question_closed' && (
            <div className="flex flex-wrap items-center gap-4">
              <Spinner size="sm" label="Revealing answers..." />
              {actionError && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBusy}
                  onClick={() =>
                    void runAction('retry-reveal', () =>
                      adminRevealAnswer(competition.id),
                    )
                  }
                >
                  Try again
                </Button>
              )}
            </div>
          )}

          {!isGameMode && inPostRevealStage && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant={phase === 'stats' ? 'secondary' : 'ghost'}
                  size="md"
                  loading={busyAction === 'show-stats'}
                  disabled={isBusy}
                  leftIcon={<BarChart3 className="h-4 w-4" />}
                  onClick={() =>
                    void runAction('show-stats', () =>
                      adminSetDisplay(competition.id, 'stats', null),
                    )
                  }
                  className={
                    phase === 'stats'
                      ? 'border-accent/60 bg-accent-subtle text-white'
                      : 'border border-border-strong'
                  }
                >
                  Show statistics
                </Button>

                <div className="inline-flex flex-wrap items-center gap-2 rounded-xl bg-canvas p-1.5">
                  <Button
                    variant={phase === 'leaderboard' ? 'secondary' : 'ghost'}
                    size="sm"
                    loading={busyAction === 'show-leaderboard'}
                    disabled={isBusy}
                    leftIcon={<Trophy className="h-4 w-4" />}
                    onClick={() =>
                      void runAction('show-leaderboard', () =>
                        adminSetDisplay(
                          competition.id,
                          'leaderboard',
                          leaderboardChoice,
                        ),
                      )
                    }
                    className={
                      phase === 'leaderboard'
                        ? 'border-accent/60 bg-accent-subtle text-white'
                        : ''
                    }
                  >
                    Show leaderboard
                  </Button>

                  <div
                    role="group"
                    aria-label="Leaderboard view"
                    className="inline-flex items-center rounded-lg bg-surface p-0.5"
                  >
                    {(['individual', 'faculty'] as const).map((view) => {
                      const active = leaderboardChoice === view;
                      return (
                        <button
                          key={view}
                          type="button"
                          disabled={isBusy}
                          aria-pressed={active}
                          onClick={() => {
                            setLeaderboardChoice(view);
                            if (phase === 'leaderboard') {
                              void runAction(`leaderboard-${view}`, () =>
                                adminSetDisplay(
                                  competition.id,
                                  'leaderboard',
                                  view,
                                ),
                              );
                            }
                          }}
                          className={[
                            'rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer disabled:opacity-50',
                            active
                              ? 'bg-accent text-white'
                              : 'text-ink-secondary hover:text-ink-primary',
                          ].join(' ')}
                        >
                          {view}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="border-t border-border-subtle pt-5">
                {!isLastQuestion && nextRq ? (
                  <Button
                    variant="primary"
                    size="lg"
                    loading={busyAction === 'next-question'}
                    disabled={isBusy}
                    rightIcon={<ArrowRight className="h-5 w-5" />}
                    onClick={() =>
                      void startQuestionWithCountdown(
                        nextRq,
                        Math.max(2, currentQuestionIndex + 2),
                        'next-question',
                      )
                    }
                    className="h-12 px-7 text-base"
                  >
                    Next question
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    loading={busyAction === 'finish'}
                    disabled={isBusy}
                    leftIcon={<Flag className="h-5 w-5" />}
                    onClick={() => setConfirmFinishOpen(true)}
                    className="h-12 px-7 text-base"
                  >
                    Finish quiz
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* FINISHED */}
          {phase === 'finished' && (
            <div className="flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                loading={downloadingCsv}
                disabled={downloadingCsv}
                leftIcon={<Download className="h-5 w-5" />}
                onClick={() => void handleDownloadResults()}
                className="h-12 px-7 text-base"
              >
                {downloadingCsv ? 'Preparing file...' : 'Download results'}
              </Button>
            </div>
          )}

          {actionError && (
            <p
              role="alert"
              data-testid="live-action-error"
              className="text-sm text-red-300"
            >
              {actionError}
            </p>
          )}
        </div>
      </section>

      {/* Compact Projector Preview Strip */}
      <section className="arena-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-ink-muted">
              On the projector screen right now
            </p>
            <p className="text-sm text-ink-primary">{projectorSummary}</p>
          </div>

          <a
            href="/projector"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-accent-light transition-colors duration-200 hover:text-white whitespace-nowrap shrink-0"
          >
            View big screen
          </a>
        </div>
      </section>

      {/* Confirm Finish Quiz Modal */}
      <Modal
        open={confirmFinishOpen}
        onClose={isBusy ? () => {} : () => setConfirmFinishOpen(false)}
        title="Finish the quiz?"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setConfirmFinishOpen(false)}
              disabled={isBusy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busyAction === 'finish'}
              disabled={isBusy}
              onClick={async () => {
                await runAction('finish', () =>
                  adminSetDisplay(competition.id, 'finished', null),
                );
                setConfirmFinishOpen(false);
              }}
            >
              {busyAction === 'finish' ? 'Finishing...' : 'Yes, finish quiz'}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-secondary">
          This will end the quiz for everyone and show the winner podium on the
          projector screen.
        </p>
      </Modal>

      <CountdownOverlay
        countdown={countdownOverlay}
        offsetMs={offsetMs}
        onFinished={() => setCountdownOverlay(null)}
      />
    </div>
  );
};
