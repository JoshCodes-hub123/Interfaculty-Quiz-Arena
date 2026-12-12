import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Clock,
  Download,
  ExternalLink,
  Flag,
  Monitor,
  Pause,
  Play,
  Square,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Button,
  CountdownOverlay,
  Modal,
  Spinner,
  useToast,
} from '../../../components';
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
  formatCountdownSeconds,
  getNextRoundQuestion,
  getPhaseLabel,
  type CountdownBroadcastPayload,
} from '../../../lib/liveQuizLogic';
import { supabase } from '../../../lib/supabase';
import {
  OPTION_LETTERS,
  type LeaderboardView,
  type RoundQuestionItem,
} from '../../../lib/types';
import { computeRemainingMs } from '../../../lib/timeSync';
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
  const { competition, faculties, participants, loading: compLoading } =
    useCompetition();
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

  const autoClosedKeyRef = useRef<string | null>(null);
  const autoRevealedClosedKeyRef = useRef<string | null>(null);
  const autoRevealTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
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
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(poll);
      void client.removeChannel(dbChannel);
      void client.removeChannel(presenceChannel);
    };
  }, [competition?.id, refreshLive]);

  const state = snapshot?.state ?? null;
  const roundQuestions = snapshot?.roundQuestions ?? [];
  const currentRq = snapshot?.currentRoundQuestion ?? null;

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
    async (actionName: string, fn: () => Promise<void>) => {
      setActionError(null);
      setBusyAction(actionName);
      try {
        await fn();
        await refreshLive();
      } catch (err) {
        console.error(`[QuizArena] Live action "${actionName}" failed:`, err);
        setActionError(
          err instanceof Error
            ? err.message
            : 'That action could not be completed. Please try again.',
        );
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
    async (targetRq: RoundQuestionItem, questionNumber: number, actionKey: string) => {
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
            console.error('[QuizArena] Start question failed:', err);
            setActionError(
              err instanceof Error
                ? err.message
                : 'Could not start the question. Please try again.',
            );
          } finally {
            setCountdownOverlay(null);
            setBusyAction(null);
          }
        })();
      }, durationMs);
    },
    [competition?.id, offsetMs, refreshLive],
  );

  // Automatic reveal: when server-synced countdown reaches 0, wait ~1s then call admin_close_question -> admin_reveal_answer once
  useEffect(() => {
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
      void runAction('auto-close-reveal', async () => {
        await adminCloseQuestion(compId);
        await adminRevealAnswer(compId);
      });
    }, 1000);
  }, [
    competition?.id,
    state,
    remainingMs,
    offsetMs,
    timeSynced,
    runAction,
  ]);

  // If organiser refreshes while phase is already question_closed, automatically finish the reveal once
  useEffect(() => {
    if (!competition?.id || !state || state.phase !== 'question_closed' || isBusy) {
      return;
    }
    const closedKey = state.current_round_question_id ?? 'closed';
    if (autoRevealedClosedKeyRef.current === closedKey) return;
    autoRevealedClosedKeyRef.current = closedKey;

    void runAction('auto-reveal', () => adminRevealAnswer(competition.id));
  }, [competition?.id, state, isBusy, runAction]);

  const handleDownloadResults = async () => {
    if (!competition?.id) return;
    setActionError(null);
    setDownloadingCsv(true);
    try {
      const { faculty, individual } = await fetchLeaderboardsForCsv(
        competition.id,
      );
      const csv = buildResultsCsv(competition.name, faculty, individual);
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
          <h1 className="text-3xl font-bold text-ink-primary">Live control</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Run the competition step by step from here.
          </p>
        </div>

        <section className="flex flex-col items-center justify-center rounded-2xl bg-surface px-6 py-20 text-center">
          <h2 className="text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Set up your competition and questions before opening live control.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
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
            <h1 className="text-3xl font-bold text-ink-primary">Live control</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">
              {competition.name}
            </p>
          </div>
          <a
            href="/projector"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface-elevated px-3.5 text-xs font-medium text-ink-primary transition-colors hover:bg-surface-hover whitespace-nowrap shrink-0"
          >
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open projector screen</span>
            <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
          </a>
        </div>

        <section className="flex flex-col items-center justify-center rounded-2xl bg-surface px-6 py-20 text-center">
          <h2 className="text-lg font-semibold text-ink-primary">
            No questions ready for the round
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Choose how many questions to play on the Go live page first.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/go-live"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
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

  const projectorSummary = (() => {
    switch (phase) {
      case 'not_started':
      case 'waiting':
        return `Showing the welcome screen for ${competition.name} with ${totalAcceptedCount} accepted ${totalAcceptedCount === 1 ? 'participant' : 'participants'}.`;
      case 'question_open':
        return state?.is_paused
          ? `Showing Question ${currentQuestionIndex + 1} of ${roundQuestions.length} (Paused).`
          : `Showing Question ${currentQuestionIndex + 1} of ${roundQuestions.length} with live countdown and ${snapshot?.answeredCount ?? 0} of ${totalAcceptedCount} answered.`;
      case 'question_closed':
        return `Showing TIME'S UP for Question ${currentQuestionIndex + 1}.`;
      case 'answer_revealed':
        return `Showing the correct answer (${currentRq?.correct_option ?? '—'}) and every participant's result.`;
      case 'stats':
        return 'Showing the A, B, C, D answer chart with percentages.';
      case 'leaderboard':
        return state?.leaderboard_view === 'faculty'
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
          <h1 className="text-3xl font-bold text-ink-primary">Live control</h1>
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
              <Users className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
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
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium text-ink-primary transition-colors hover:bg-surface-elevated whitespace-nowrap shrink-0"
        >
          <Monitor className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          <span>Open projector screen</span>
          <ExternalLink className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
        </a>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl bg-danger-subtle px-4 py-3 text-sm text-red-200"
        >
          {loadError}
        </div>
      )}

      {/* Main Live Stage Card */}
      <section className="space-y-6 rounded-2xl bg-surface p-6 sm:p-8">
        {/* Top strip: Question progress & giant countdown */}
        <div className="flex flex-wrap items-center justify-between gap-6 border-b border-border-subtle pb-6">
          <div>
            <p className="text-xs font-medium text-ink-muted">Current status</p>
            <p className="mt-1 text-2xl font-bold text-white">{phaseLabel}</p>
            {currentRq && phase !== 'not_started' && phase !== 'waiting' && phase !== 'finished' && (
              <p className="mt-1 text-sm text-ink-secondary tabular-nums">
                {currentRq.round_name} &middot; Question {currentQuestionIndex + 1} of{' '}
                {roundQuestions.length}
              </p>
            )}
          </div>

          {(phase === 'question_open' || phase === 'question_closed') && (
            <div className="flex items-center gap-6">
              <div className="text-right">
                <p className="text-xs font-medium text-ink-muted">Answered</p>
                <p
                  data-testid="live-answered-counter"
                  className="mt-1 text-2xl font-bold text-ink-primary tabular-nums"
                >
                  {snapshot?.answeredCount ?? 0} of {totalAcceptedCount} answered
                </p>
              </div>

              <div
                data-testid="live-countdown"
                className={[
                  'flex min-w-[7.5rem] items-center justify-center gap-2 rounded-2xl bg-canvas px-5 py-3 text-4xl font-bold tabular-nums sm:text-5xl',
                  phase === 'question_closed' ||
                  (!state?.is_paused && remainingMs <= 5000)
                    ? 'text-red-400'
                    : state?.is_paused
                      ? 'text-amber-300'
                      : 'text-white',
                ].join(' ')}
              >
                <Clock className="h-7 w-7 opacity-70" aria-hidden="true" />
                <span>
                  {phase === 'question_closed'
                    ? '0s'
                    : `${formatCountdownSeconds(remainingMs)}s`}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Current question preview (visible whenever a question is active / closed / revealed / stats) */}
        {currentRq &&
          (phase === 'question_open' ||
            phase === 'question_closed' ||
            phase === 'answer_revealed' ||
            phase === 'stats') && (
            <div className="space-y-4">
              <p className="text-xl font-semibold leading-snug text-white sm:text-2xl">
                {currentRq.text}
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {OPTION_LETTERS.map((letter) => {
                  const isCorrect =
                    (phase === 'answer_revealed' || phase === 'stats') &&
                    currentRq.correct_option === letter;
                  return (
                    <div
                      key={letter}
                      className={[
                        'flex items-center gap-3 rounded-xl px-4 py-3 text-sm',
                        isCorrect
                          ? 'bg-success-subtle text-emerald-200 ring-1 ring-emerald-400/50'
                          : 'bg-canvas text-ink-secondary',
                      ].join(' ')}
                    >
                      <span
                        className={[
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                          isCorrect
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-surface text-ink-primary',
                        ].join(' ')}
                      >
                        {letter}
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

        {/* Phase-specific controls — ONLY buttons valid right now */}
        <div className="space-y-4 pt-2">
          {/* WAITING ROOM READINESS LIST (not_started / waiting) */}
          {(phase === 'not_started' || phase === 'waiting') && (
            <div
              data-testid="live-ready-panel"
              className="space-y-3 rounded-xl bg-canvas p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  data-testid="live-ready-count"
                  className="text-sm font-semibold text-ink-primary tabular-nums"
                >
                  {readyAcceptedCount} of {totalAcceptedCount} participants ready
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
                      className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3.5 py-2.5 text-sm"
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
                Open the waiting room
              </Button>
            </div>
          )}

          {/* WAITING */}
          {phase === 'waiting' && (
            <div className="flex flex-wrap items-center gap-4">
              <Button
                variant="primary"
                size="lg"
                loading={busyAction === 'start-q1'}
                disabled={isBusy || roundQuestions.length === 0}
                leftIcon={<Play className="h-5 w-5" />}
                onClick={() => {
                  const first = roundQuestions[0];
                  if (!first) return;
                  void startQuestionWithCountdown(first, 1, 'start-q1');
                }}
                className="h-12 px-7 text-base"
              >
                Start question 1
              </Button>
            </div>
          )}

          {/* QUESTION RUNNING / PAUSED */}
          {phase === 'question_open' && (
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

          {/* TIME IS UP (automatically revealing) */}
          {phase === 'question_closed' && (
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

          {/* ANSWERS SHOWN / STATS / LEADERBOARD */}
          {inPostRevealStage && (
            <div className="space-y-5">
              {/* Secondary display buttons + leaderboard view toggle */}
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

              {/* Single clear main button: Next question OR Finish quiz */}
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
      <section className="rounded-2xl bg-surface p-5 sm:p-6">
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
            className="text-xs font-medium text-accent transition-colors hover:text-blue-300 whitespace-nowrap shrink-0"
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
