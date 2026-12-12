import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Check,
  Clock,
  Monitor,
  RefreshCw,
  Sparkles,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import { Button, CountdownOverlay, Spinner } from '../../components';
import {
  computeJitterMs,
  computePlayerPollDelayMs,
} from '../../lib/gameModeLogic';
import {
  extractPresenceStatus,
  parseCountdownBroadcast,
  type CountdownBroadcastPayload,
} from '../../lib/liveQuizLogic';
import {
  isPollConnected,
  shouldFetchLiveQuestionForPhase,
} from '../../lib/participantAuthLogic';
import {
  ensureAnonymousSession,
  fetchLiveQuestionDetailed,
  fetchMyJoinStatus,
  fetchMyResult,
  fetchMyStanding,
  fetchOpenGame,
  fetchOwnCompetitionState,
  getCurrentSessionUserId,
  resetParticipantSession,
  submitParticipantAnswer,
} from '../../lib/participantService';
import { supabase, syncRealtimeAuth } from '../../lib/supabase';
import type {
  CompetitionStateRow,
  LiveQuestionData,
  MyStandingData,
  OpenGameInfo,
  OptionLetter,
  ParticipantJoinStatus,
  ParticipantResultData,
} from '../../lib/types';
import {
  useServerCountdown,
  useServerTimeOffset,
} from '../../lib/useServerTimeOffset';
import { GameJoinView } from './components/GameJoinView';
import { JoinView } from './components/JoinView';
import { LiveQuestionView } from './components/LiveQuestionView';
import { ResultView } from './components/ResultView';
import { StandingCard } from './components/StandingCard';

export const PlayPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const prefilledCode = (searchParams.get('code') ?? '').trim().toUpperCase();

  const { offsetMs } = useServerTimeOffset();

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [openGame, setOpenGame] = useState<OpenGameInfo | null>(null);
  const [checkingGame, setCheckingGame] = useState(false);
  const [useTeamCodeJoin, setUseTeamCodeJoin] = useState(Boolean(prefilledCode));

  const [joinStatus, setJoinStatus] = useState<ParticipantJoinStatus>({
    status: 'none',
    request_id: null,
    competition_id: null,
    competition_name: '',
    participant_id: null,
    name: '',
    faculty_id: null,
    faculty_name: '',
    mode: null,
  });
  const [wasAcceptedPreviously, setWasAcceptedPreviously] = useState(false);

  const [compState, setCompState] = useState<CompetitionStateRow | null>(null);
  const [resolvedCompId, setResolvedCompId] = useState<string | null>(null);
  const [consecutivePollFailures, setConsecutivePollFailures] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [presencePlayerCount, setPresencePlayerCount] = useState(1);
  const [countdownOverlay, setCountdownOverlay] =
    useState<CountdownBroadcastPayload | null>(null);

  const [liveQuestion, setLiveQuestion] = useState<LiveQuestionData | null>(null);
  const [loadingQuestion, setLoadingQuestion] = useState(false);
  const [selectedOption, setSelectedOption] = useState<OptionLetter | null>(null);
  const [lockedAnswer, setLockedAnswer] = useState<OptionLetter | null>(null);
  const [tooLate, setTooLate] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [myResult, setMyResult] = useState<ParticipantResultData | null>(null);
  const [loadingResult, setLoadingResult] = useState(false);
  const [myStanding, setMyStanding] = useState<MyStandingData | null>(null);
  const [loadingStanding, setLoadingStanding] = useState(false);
  const [restarting, setRestarting] = useState(false);

  const activeQuestionIdRef = useRef<string | null>(null);
  const lastFetchedRevealRqRef = useRef<string | null>(null);
  const lastFetchedStandingKeyRef = useRef<string | null>(null);
  const realtimeHealthyRef = useRef(false);
  const isReadyRef = useRef(false);
  const currentPhaseRef = useRef<string>('not_started');
  const joinStatusRef = useRef<ParticipantJoinStatus>(joinStatus);
  joinStatusRef.current = joinStatus;
  const presenceChannelRef = useRef<
    ReturnType<NonNullable<typeof supabase>['channel']> | null
  >(null);

  const connected = isPollConnected(consecutivePollFailures);

  // Determine whether the joined player is in Game Mode vs Team Mode
  const isGameMode =
    joinStatus.mode === 'game' ||
    (joinStatus.mode !== 'teams' &&
      !joinStatus.faculty_id &&
      !joinStatus.faculty_name);

  const loadOpenGame = useCallback(async () => {
    setCheckingGame(true);
    try {
      const game = await fetchOpenGame();
      setOpenGame(game);
      setBootError(null);
      return game;
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Could not connect to the quiz right now.',
      );
      return null;
    } finally {
      setCheckingGame(false);
    }
  }, []);

  const loadJoinStatus = useCallback(
    async (checkOpenGameWhenNone = false) => {
      try {
        // Sign in anonymously first so RPCs have a valid session
        await ensureAnonymousSession();
        const next = await fetchMyJoinStatus();
        setBootError(null);
        setJoinStatus((prev) => {
          // If previously accepted and now disappeared, show removed state
          if (prev.status === 'accepted' && next.status === 'none') {
            return { ...prev, status: 'removed' };
          }
          return next;
        });

        if (next.status === 'accepted') {
          setWasAcceptedPreviously(true);
          if (next.competition_id) {
            try {
              window.localStorage.setItem(
                `quiz_was_accepted:${next.competition_id}`,
                '1',
              );
            } catch {
              // ignore storage errors
            }
          }
        } else if (next.status === 'none' && checkOpenGameWhenNone && !prefilledCode) {
          const game = await fetchOpenGame();
          setOpenGame(game);
        }

        return next;
      } catch (err) {
        setBootError(
          err instanceof Error
            ? err.message
            : 'Could not connect to the quiz right now.',
        );
        return null;
      } finally {
        setBooting(false);
      }
    },
    [prefilledCode],
  );

  // Initial boot: sign in anonymously -> my_join_status -> if none & no ?code=, get_open_game
  useEffect(() => {
    void loadJoinStatus(true);
  }, [loadJoinStatus]);

  // While waiting to be accepted (Team Mode only): subscribe to own join_requests + focus + 3s poll
  useEffect(() => {
    if (joinStatus.status !== 'pending' || !supabase) return;

    const client = supabase;
    let active = true;
    let channel: ReturnType<typeof client.channel> | null = null;

    const safeRefresh = () => {
      if (active) {
        void loadJoinStatus(false);
      }
    };

    const setup = async () => {
      const userId = await getCurrentSessionUserId();
      if (!active) return;

      const filter = joinStatus.request_id
        ? `id=eq.${joinStatus.request_id}`
        : userId
          ? `user_id=eq.${userId}`
          : undefined;

      channel = client
        .channel(
          `participant-join-request-${joinStatus.request_id ?? userId ?? 'self'}`,
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'join_requests',
            ...(filter ? { filter } : {}),
          },
          safeRefresh,
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            safeRefresh();
          }
        });
    };

    void setup();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') safeRefresh();
    };
    const handleFocus = () => safeRefresh();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    const poll = window.setInterval(safeRefresh, 3000);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(poll);
      if (channel) void client.removeChannel(channel);
    };
  }, [joinStatus.status, joinStatus.request_id, loadJoinStatus]);

  // Once accepted: adaptive polling (6s + jitter when Realtime healthy; 2s + jitter when down)
  // + immediate check on focus / online + jittered refresh on Realtime competition_state event.
  // Players subscribe ONLY to their own competition_state row and Presence.
  const effectiveCompId =
    joinStatus.competition_id || resolvedCompId || openGame?.competition_id || null;

  useEffect(() => {
    if (joinStatus.status !== 'accepted' || !supabase) {
      return;
    }

    const client = supabase;
    const compId = effectiveCompId;
    const participantId = joinStatus.participant_id ?? '';
    const participantName = joinStatus.name;
    let active = true;
    let pollInFlight = false;
    let pollTimer: number | null = null;
    let realtimeJitterTimer: number | null = null;
    realtimeHealthyRef.current = false;

    const isBenignNoQuestionError = (message: string): boolean => {
      const lower = message.toLowerCase();
      return (
        lower.includes('no active') ||
        lower.includes('no live') ||
        lower.includes('no open') ||
        lower.includes('not open') ||
        lower.includes('no question') ||
        lower.includes('waiting')
      );
    };

    const runPoll = async () => {
      if (!active || pollInFlight) return;
      pollInFlight = true;

      let stateSucceeded = false;
      let liveQuestionSucceeded = false;

      try {
        // 1. Read participant's own competition_state row
        let nextState: CompetitionStateRow | null = null;
        let stateHasRow = false;

        try {
          const fetched = await fetchOwnCompetitionState(compId);
          nextState = fetched.state;
          stateHasRow = fetched.hasRow;
          stateSucceeded = true;

          if (active) {
            if (!compId && nextState.competition_id) {
              setResolvedCompId(nextState.competition_id);
            }
            currentPhaseRef.current = nextState.phase;
            setCompState(nextState);
            if (nextState.phase === 'question_open') {
              setCountdownOverlay(null);
            }
          }
        } catch {
          // Handled via consecutive poll failure tracking below
        }

        // 2. Fetch live question via RPC when open/closed/revealed, or while waiting/no-row
        const shouldCheckLiveQuestion =
          !nextState ||
          !stateHasRow ||
          shouldFetchLiveQuestionForPhase(nextState.phase) ||
          (Boolean(nextState.current_round_question_id) &&
            (nextState.phase === 'waiting' ||
              nextState.phase === 'not_started')) ||
          nextState.phase === 'waiting' ||
          nextState.phase === 'not_started';

        if (active && shouldCheckLiveQuestion) {
          const nextRqId = nextState?.current_round_question_id ?? null;
          const isNewQuestion =
            nextRqId !== null && activeQuestionIdRef.current !== nextRqId;

          if (isNewQuestion) {
            activeQuestionIdRef.current = nextRqId;
            setSelectedOption(null);
            setLockedAnswer(null);
            setTooLate(false);
            setSubmitError(null);
            setMyResult(null);
            lastFetchedRevealRqRef.current = null;
            setLoadingQuestion(true);
          }

          try {
            const qRes = await fetchLiveQuestionDetailed();
            liveQuestionSucceeded = true;
            const q = qRes.question;

            if (active && q) {
              if (
                activeQuestionIdRef.current &&
                q.round_question_id &&
                activeQuestionIdRef.current !== q.round_question_id
              ) {
                activeQuestionIdRef.current = q.round_question_id;
                setSelectedOption(null);
                setLockedAnswer(null);
                setTooLate(false);
                setSubmitError(null);
                setMyResult(null);
                lastFetchedRevealRqRef.current = null;
              } else if (!activeQuestionIdRef.current && q.round_question_id) {
                activeQuestionIdRef.current = q.round_question_id;
              }

              setLiveQuestion(q);
              if (q.my_answer) {
                setLockedAnswer(q.my_answer);
                setSelectedOption(q.my_answer);
              }

              const promotedPhase =
                qRes.inferredPhase === 'question_closed' ||
                qRes.inferredPhase === 'answer_revealed'
                  ? qRes.inferredPhase
                  : 'question_open';

              if (
                !nextState ||
                !stateHasRow ||
                nextState.phase === 'waiting' ||
                nextState.phase === 'not_started'
              ) {
                const syntheticState: CompetitionStateRow = {
                  competition_id: nextState?.competition_id || compId || '',
                  phase: promotedPhase,
                  current_round_question_id:
                    q.round_question_id ||
                    nextState?.current_round_question_id ||
                    null,
                  leaderboard_view: nextState?.leaderboard_view ?? 'individual',
                  question_deadline:
                    q.question_deadline ?? nextState?.question_deadline ?? null,
                  remaining_ms:
                    q.remaining_ms ?? nextState?.remaining_ms ?? null,
                  is_paused: q.is_paused,
                  version: nextState?.version ?? null,
                  updated_at: nextState?.updated_at ?? '',
                };
                nextState = syntheticState;
                currentPhaseRef.current = promotedPhase;
                setCompState(syntheticState);
                if (promotedPhase === 'question_open') {
                  setCountdownOverlay(null);
                }
              }
            } else if (active) {
              if (
                nextState &&
                (nextState.phase === 'waiting' ||
                  nextState.phase === 'not_started')
              ) {
                setLiveQuestion(null);
              }
            }
          } catch (err) {
            const msg =
              err instanceof Error ? err.message : 'get_live_question failed';
            const expectedWaitingState =
              stateHasRow &&
              nextState &&
              (nextState.phase === 'waiting' ||
                nextState.phase === 'not_started');

            if (!expectedWaitingState || !isBenignNoQuestionError(msg)) {
              console.error('[QuizArena] Live question poll error:', msg);
            }
          } finally {
            if (active) {
              setLoadingQuestion(false);
            }
          }
        }

        // 3. When phase is answer_revealed, fetch participant's result via get_my_result
        if (active && nextState && nextState.phase === 'answer_revealed') {
          const revealKey = nextState.current_round_question_id ?? 'current';
          if (lastFetchedRevealRqRef.current !== revealKey) {
            setLoadingResult(true);
            try {
              const res = await fetchMyResult();
              if (active && res) {
                lastFetchedRevealRqRef.current = revealKey;
                setMyResult(res);
              }
            } catch (err) {
              console.error('[QuizArena] Result fetch error:', err);
            } finally {
              if (active) {
                setLoadingResult(false);
              }
            }
          }
        }

        // 4. When phase is answer_revealed, leaderboard, or finished, fetch standing via get_my_standing()
        if (
          active &&
          nextState &&
          (nextState.phase === 'answer_revealed' ||
            nextState.phase === 'leaderboard' ||
            nextState.phase === 'finished')
        ) {
          const standingKey = `${nextState.phase}:${nextState.current_round_question_id ?? 'none'}:${nextState.version ?? ''}`;
          if (lastFetchedStandingKeyRef.current !== standingKey) {
            setLoadingStanding(true);
            try {
              const standing = await fetchMyStanding(
                participantId || null,
                participantName || null,
              );
              if (active) {
                lastFetchedStandingKeyRef.current = standingKey;
                if (standing) {
                  setMyStanding(standing);
                }
              }
            } catch (err) {
              console.error('[QuizArena] Standing fetch error:', err);
            } finally {
              if (active) {
                setLoadingStanding(false);
              }
            }
          }
        }

        // 5. Check my_join_status so organiser removal is detected promptly
        if (active) {
          try {
            const latestStatus = await fetchMyJoinStatus();
            if (active && latestStatus.status !== 'accepted') {
              setJoinStatus(
                latestStatus.status === 'none'
                  ? { ...joinStatusRef.current, status: 'removed' }
                  : latestStatus,
              );
            }
          } catch {
            // Keep state polling independent of status check errors
          }
        }
      } catch {
        // Keep poll loop running even on unexpected failures
      } finally {
        pollInFlight = false;
        if (active) {
          if (stateSucceeded || liveQuestionSucceeded) {
            setConsecutivePollFailures(0);
          } else {
            setConsecutivePollFailures((prev) => prev + 1);
          }
        }
      }
    };

    const scheduleNextPoll = () => {
      if (!active) return;
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
      }
      const delayMs = computePlayerPollDelayMs(realtimeHealthyRef.current);
      pollTimer = window.setTimeout(() => {
        if (!active) return;
        void runPoll().finally(() => {
          scheduleNextPoll();
        });
      }, delayMs);
    };

    const triggerJitteredPoll = () => {
      if (!active) return;
      if (realtimeJitterTimer !== null) {
        window.clearTimeout(realtimeJitterTimer);
      }
      const jitterMs = computeJitterMs(500);
      realtimeJitterTimer = window.setTimeout(() => {
        realtimeJitterTimer = null;
        if (active) {
          void runPoll();
        }
      }, jitterMs);
    };

    // Ensure Realtime WebSocket uses the signed-in participant's JWT before subscribing
    void client.auth
      .getSession()
      .then(({ data }) => {
        if (data.session?.access_token) {
          syncRealtimeAuth(data.session.access_token);
        }
      })
      .catch(() => {
        // Ignore session lookup errors; polling loop runs regardless
      });

    void runPoll().finally(() => {
      scheduleNextPoll();
    });

    // Subscribe ONLY to own competition_state row and Presence channel
    let stateChannel: ReturnType<typeof client.channel> | null = null;
    let presenceChannel: ReturnType<typeof client.channel> | null = null;

    if (compId) {
      stateChannel = client
        .channel(`participant-state-${compId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'competition_state',
            filter: `competition_id=eq.${compId}`,
          },
          () => {
            // Stagger fetches with 0..500ms jitter so many phones don't burst at once
            triggerJitteredPoll();
          },
        )
        .subscribe((status) => {
          if (!active) return;
          const isHealthy = status === 'SUBSCRIBED';
          realtimeHealthyRef.current = isHealthy;
          if (isHealthy) {
            triggerJitteredPoll();
          }
          // Reschedule poll loop whenever Realtime health changes (6s healthy vs 2s down)
          scheduleNextPoll();
        });

      // Join shared competition Presence + Broadcast channel
      presenceChannel = client.channel(`competition:${compId}`, {
        config: {
          presence: {
            key: participantId || 'participant',
          },
          broadcast: {
            self: false,
          },
        },
      });
      presenceChannelRef.current = presenceChannel;

      const syncLobbyPresence = () => {
        if (!active || !presenceChannel) return;
        const presenceState = presenceChannel.presenceState() as Record<
          string,
          Array<Record<string, unknown>>
        >;
        const { onlineIds } = extractPresenceStatus(presenceState);
        setPresencePlayerCount(Math.max(1, onlineIds.size));
      };

      presenceChannel
        .on('presence', { event: 'sync' }, syncLobbyPresence)
        .on('presence', { event: 'join' }, syncLobbyPresence)
        .on('presence', { event: 'leave' }, syncLobbyPresence)
        .on('broadcast', { event: 'countdown' }, (message) => {
          if (!active) return;
          if (currentPhaseRef.current === 'question_open') return;
          const parsed = parseCountdownBroadcast(message);
          if (parsed) {
            setCountdownOverlay(parsed);
          }
        })
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED' && participantId) {
            void presenceChannel?.track({
              participant_id: participantId,
              name: participantName,
              ready: isReadyRef.current,
            });
          }
        });
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runPoll();
      }
    };
    const handleFocus = () => {
      void runPoll();
    };
    const handleOnline = () => {
      void runPoll();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      realtimeHealthyRef.current = false;
      presenceChannelRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (realtimeJitterTimer !== null) {
        window.clearTimeout(realtimeJitterTimer);
      }
      if (stateChannel) void client.removeChannel(stateChannel);
      if (presenceChannel) void client.removeChannel(presenceChannel);
    };
  }, [
    joinStatus.status,
    effectiveCompId,
    joinStatus.participant_id,
    joinStatus.name,
  ]);

  // Dismiss countdown overlay automatically once the question opens
  const currentPhase = compState?.phase ?? 'not_started';
  const currentRqId = compState?.current_round_question_id ?? null;
  currentPhaseRef.current = currentPhase;

  useEffect(() => {
    if (currentPhase === 'question_open') {
      setCountdownOverlay(null);
    }
  }, [currentPhase, currentRqId]);

  const handleToggleReady = () => {
    const nextReady = !isReady;
    setIsReady(nextReady);
    isReadyRef.current = nextReady;

    const channel = presenceChannelRef.current;
    if (channel && joinStatus.participant_id) {
      void channel.track({
        participant_id: joinStatus.participant_id,
        name: joinStatus.name,
        ready: nextReady,
      });
    }
  };

  // Server-synced countdown for the live question
  const activeDeadline =
    compState?.question_deadline ?? liveQuestion?.question_deadline ?? null;
  const activePaused = compState?.is_paused ?? liveQuestion?.is_paused ?? false;
  const activeRemainingMs =
    compState?.remaining_ms ?? liveQuestion?.remaining_ms ?? null;

  const countdownMs = useServerCountdown(
    activeDeadline,
    activePaused,
    activeRemainingMs,
    offsetMs,
    currentPhase === 'question_open',
  );

  const handleLockAnswer = async () => {
    if (!selectedOption || lockedAnswer || tooLate || submittingAnswer) return;

    setSubmitError(null);
    setSubmittingAnswer(true);
    try {
      const outcome = await submitParticipantAnswer(selectedOption);
      if (outcome.status === 'closed') {
        setTooLate(true);
      } else {
        setLockedAnswer(selectedOption);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not submit your answer. Please try again.',
      );
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleStartAgain = async () => {
    setRestarting(true);
    try {
      await resetParticipantSession();
      setJoinStatus({
        status: 'none',
        request_id: null,
        competition_id: null,
        competition_name: '',
        participant_id: null,
        name: '',
        faculty_id: null,
        faculty_name: '',
        mode: null,
      });
      setWasAcceptedPreviously(false);
      setCompState(null);
      setLiveQuestion(null);
      setMyResult(null);
      setMyStanding(null);
      setSelectedOption(null);
      setLockedAnswer(null);
      setTooLate(false);
      lastFetchedRevealRqRef.current = null;
      lastFetchedStandingKeyRef.current = null;
      await loadOpenGame();
    } finally {
      setRestarting(false);
    }
  };

  const displayCompetitionName =
    joinStatus.competition_name || openGame?.name || 'Quiz Arena';

  const lobbyPlayerCount = Math.max(
    presencePlayerCount,
    openGame?.player_count ?? 1,
  );

  const renderContent = () => {
    if (booting) {
      return (
        <div className="flex flex-col items-center justify-center py-20">
          <Spinner size="lg" label="Connecting to the quiz..." />
        </div>
      );
    }

    if (bootError && joinStatus.status === 'none') {
      return (
        <section className="arena-card w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-subtle text-red-300">
            <WifiOff className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-bold text-ink-primary">
            Could not connect
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">{bootError}</p>
          <div className="mt-6">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setBooting(true);
                void loadJoinStatus(true);
              }}
              className="min-h-[56px]"
            >
              Try again
            </Button>
          </div>
        </section>
      );
    }

    // 1. Join screen (Game Mode default vs Team Code flow)
    if (joinStatus.status === 'none') {
      if (useTeamCodeJoin) {
        return (
          <JoinView
            initialCode={prefilledCode}
            onJoined={async () => {
              await loadJoinStatus(false);
            }}
            onBackToGame={
              prefilledCode
                ? undefined
                : () => {
                    setUseTeamCodeJoin(false);
                    void loadOpenGame();
                  }
            }
          />
        );
      }

      return (
        <GameJoinView
          openGame={openGame}
          checkingGame={checkingGame}
          onRefreshGame={async () => {
            await loadOpenGame();
          }}
          onJoined={async () => {
            await loadJoinStatus(false);
          }}
          onSwitchToTeamCode={() => setUseTeamCodeJoin(true)}
        />
      );
    }

    // 2. Waiting to be accepted (Team Mode only)
    if (joinStatus.status === 'pending') {
      return (
        <section
          data-testid="waiting-approval-screen"
          className="arena-card w-full max-w-md space-y-6 p-7 text-center sm:p-10"
        >
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <span
              aria-hidden="true"
              className="animate-soft-ring absolute inset-0 rounded-full border border-accent/45"
            />
            <span
              aria-hidden="true"
              className="animate-soft-ring absolute inset-2 rounded-full border border-accent/30"
              style={{ animationDelay: '0.6s' }}
            />
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-subtle text-accent-light">
              <Clock className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Waiting to be accepted
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              The organiser has received your request and will let you in
              shortly. Keep this page open.
            </p>
          </div>

          {(joinStatus.name ||
            joinStatus.faculty_name ||
            joinStatus.competition_name) && (
            <div className="rounded-xl border border-border-subtle bg-canvas/75 px-4 py-3.5 text-sm">
              {joinStatus.competition_name && (
                <p className="font-display font-semibold text-white">
                  {joinStatus.competition_name}
                </p>
              )}
              <p className="mt-1 text-ink-secondary">
                {joinStatus.name}
                {joinStatus.faculty_name ? ` · ${joinStatus.faculty_name}` : ''}
              </p>
            </div>
          )}
        </section>
      );
    }

    // 3. Rejected or removed
    if (joinStatus.status === 'rejected' || joinStatus.status === 'removed') {
      let acceptedInStorage = false;
      if (joinStatus.competition_id) {
        try {
          acceptedInStorage =
            window.localStorage.getItem(
              `quiz_was_accepted:${joinStatus.competition_id}`,
            ) === '1';
        } catch {
          acceptedInStorage = false;
        }
      }
      const removed =
        joinStatus.status === 'removed' ||
        wasAcceptedPreviously ||
        acceptedInStorage;
      return (
        <section
          data-testid="rejected-screen"
          className="arena-card w-full max-w-md space-y-6 p-7 text-center sm:p-10"
        >
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              {removed
                ? 'The organiser removed you'
                : 'Your request was not accepted'}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {removed
                ? isGameMode
                  ? 'You were removed from this game and cannot rejoin.'
                  : 'You have been removed from this competition and cannot rejoin with the same code.'
                : 'The organiser declined your request to join. Check with them or try a different competition code.'}
            </p>
          </div>

          {!removed && (
            <Button
              variant="primary"
              size="lg"
              fullWidth
              loading={restarting}
              onClick={() => void handleStartAgain()}
              className="min-h-[56px]"
            >
              {restarting ? 'Starting again...' : 'Start again'}
            </Button>
          )}
        </section>
      );
    }

    // Accepted participant: driven by competition_state.phase
    // 4. Waiting room / Lobby (not_started or waiting)
    if (currentPhase === 'not_started' || currentPhase === 'waiting') {
      if (isGameMode) {
        return (
          <section
            data-testid="game-lobby-screen"
            className="arena-card w-full max-w-lg space-y-6 p-7 text-center sm:p-10"
          >
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
              <span
                aria-hidden="true"
                className="animate-soft-ring absolute inset-0 rounded-full border border-accent/45"
              />
              <span
                aria-hidden="true"
                className="animate-soft-ring absolute inset-2 rounded-full border border-accent/30"
                style={{ animationDelay: '0.6s' }}
              />
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-subtle text-accent-light">
                <Sparkles className="h-7 w-7" aria-hidden="true" />
              </div>
            </div>

            {displayCompetitionName && (
              <p className="text-sm font-medium text-accent-light">
                {displayCompetitionName}
              </p>
            )}

            <div className="space-y-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                You&apos;re in, {joinStatus.name || 'Player'}! Waiting for the
                game to start
              </h1>
              <p className="text-sm text-ink-secondary">
                Keep this page open. The first question will appear right here.
              </p>
            </div>

            <div
              data-testid="game-lobby-player-count"
              className="inline-flex items-center justify-center gap-2.5 rounded-xl border border-border-subtle bg-canvas/70 px-4 py-2.5 text-sm font-medium text-ink-primary tabular-nums"
            >
              <Users className="h-4 w-4 text-accent-light" aria-hidden="true" />
              <span>
                {lobbyPlayerCount}{' '}
                {lobbyPlayerCount === 1 ? 'player' : 'players'} in the lobby
              </span>
            </div>

            <div className="flex items-center justify-center gap-2 pt-1 text-sm">
              <span
                data-testid="connection-dot"
                aria-hidden="true"
                className={[
                  'h-2.5 w-2.5 rounded-full',
                  connected ? 'bg-emerald-400' : 'bg-red-500',
                ].join(' ')}
              />
              <span className={connected ? 'text-emerald-300' : 'text-red-300'}>
                {connected ? 'Connected' : 'Reconnecting...'}
              </span>
            </div>
          </section>
        );
      }

      // Team Mode waiting room (unchanged)
      return (
        <section
          data-testid="waiting-room-screen"
          className="arena-card w-full max-w-lg space-y-6 p-7 text-center sm:p-10"
        >
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <span
              aria-hidden="true"
              className={[
                'animate-soft-ring absolute inset-0 rounded-full border',
                isReady ? 'border-emerald-400/50' : 'border-accent/45',
              ].join(' ')}
            />
            <div
              className={[
                'flex h-14 w-14 items-center justify-center rounded-full transition-colors duration-200',
                isReady
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-accent-subtle text-accent-light',
              ].join(' ')}
            >
              {isReady ? (
                <Check className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Clock className="h-7 w-7" aria-hidden="true" />
              )}
            </div>
          </div>

          {joinStatus.competition_name && (
            <p className="text-sm font-medium text-accent-light">
              {joinStatus.competition_name}
            </p>
          )}

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {isReady
                ? 'You are ready'
                : 'You are in. Waiting for the quiz to start'}
            </h1>
            <p className="text-base text-ink-secondary">
              {joinStatus.name}
              {joinStatus.faculty_name ? ` · ${joinStatus.faculty_name}` : ''}
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              data-testid="ready-toggle-btn"
              aria-pressed={isReady}
              onClick={handleToggleReady}
              className={[
                'flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-2xl px-6 text-lg font-semibold transition-all duration-200 cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                isReady
                  ? 'border border-emerald-400/70 bg-emerald-500 text-slate-950 shadow-[0_12px_28px_-8px_rgba(16,185,129,0.55)] hover:bg-emerald-400'
                  : 'bg-accent text-white shadow-[0_12px_28px_-8px_rgba(99,102,241,0.55)] hover:bg-accent-hover',
              ].join(' ')}
            >
              {isReady && (
                <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {isReady
                  ? 'Ready — waiting for the quiz to start'
                  : "I'm ready"}
              </span>
            </button>
            {isReady && (
              <p className="text-xs text-ink-muted">
                Tap again if you need a moment.
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 pt-1 text-sm">
            <span
              data-testid="connection-dot"
              aria-hidden="true"
              className={[
                'h-2.5 w-2.5 rounded-full',
                connected ? 'bg-emerald-400' : 'bg-red-500',
              ].join(' ')}
            />
            <span className={connected ? 'text-emerald-300' : 'text-red-300'}>
              {connected ? 'Connected' : 'Reconnecting...'}
            </span>
          </div>
        </section>
      );
    }

    // 5 & 6. Question open / Question closed (unchanged)
    if (currentPhase === 'question_open' || currentPhase === 'question_closed') {
      if (loadingQuestion && !liveQuestion) {
        return (
          <div className="flex flex-col items-center justify-center py-20">
            <Spinner size="lg" label="Loading question..." />
          </div>
        );
      }

      if (!liveQuestion) {
        return (
          <section className="arena-card w-full max-w-lg p-10 text-center">
            <h1 className="font-display text-2xl font-bold text-ink-primary">
              {currentPhase === 'question_closed'
                ? "TIME'S UP"
                : 'Look at the big screen'}
            </h1>
          </section>
        );
      }

      return (
        <LiveQuestionView
          question={liveQuestion}
          remainingMs={currentPhase === 'question_closed' ? 0 : countdownMs}
          hasTimer={Boolean(activeDeadline || activeRemainingMs !== null)}
          isPaused={activePaused}
          isQuestionClosed={currentPhase === 'question_closed'}
          selectedOption={selectedOption}
          lockedAnswer={lockedAnswer}
          tooLate={tooLate}
          submitting={submittingAnswer}
          submitError={submitError}
          onSelectOption={(opt) => {
            setSelectedOption(opt);
            setSubmitError(null);
          }}
          onLockAnswer={() => void handleLockAnswer()}
        />
      );
    }

    // 7. Answer revealed: keep existing green/red ResultView + add player standing card below
    if (currentPhase === 'answer_revealed') {
      if (loadingResult && !myResult) {
        return (
          <div className="flex flex-col items-center justify-center py-20">
            <Spinner size="lg" label="Checking your answer..." />
          </div>
        );
      }

      if (myResult) {
        return (
          <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
            <ResultView
              result={myResult}
              fallbackOptions={liveQuestion?.options ?? null}
            />
            {myStanding && <StandingCard standing={myStanding} />}
          </div>
        );
      }

      if (myStanding) {
        return <StandingCard standing={myStanding} title="Standings" />;
      }

      return (
        <section className="arena-card w-full max-w-lg p-10 text-center">
          <h1 className="font-display text-2xl font-bold text-ink-primary">
            Look at the big screen
          </h1>
        </section>
      );
    }

    // 8. Leaderboard phase: show StandingCard in Game Mode
    if (currentPhase === 'leaderboard') {
      if (isGameMode) {
        if (loadingStanding && !myStanding) {
          return (
            <div className="flex flex-col items-center justify-center py-20">
              <Spinner size="lg" label="Loading standings..." />
            </div>
          );
        }
        if (myStanding) {
          return (
            <StandingCard
              standing={myStanding}
              title="Leaderboard"
              subtitle={displayCompetitionName}
            />
          );
        }
      }

      return (
        <section
          data-testid="look-at-screen-view"
          className="arena-card w-full max-w-lg space-y-5 p-8 text-center sm:p-12"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <Monitor className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Look at the big screen
          </h1>
          {joinStatus.competition_name && (
            <p className="text-sm text-ink-secondary">
              {joinStatus.competition_name}
            </p>
          )}
        </section>
      );
    }

    // 9. Finished
    if (currentPhase === 'finished') {
      if (isGameMode) {
        return (
          <div
            data-testid="participant-finished-screen"
            className="mx-auto flex w-full max-w-xl flex-col gap-5"
          >
            <section className="arena-card space-y-4 p-7 text-center sm:p-9">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/50">
                <Trophy className="h-8 w-8" aria-hidden="true" />
              </div>
              {displayCompetitionName && (
                <p className="text-sm font-medium text-accent-light">
                  {displayCompetitionName}
                </p>
              )}
              <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                Thanks for playing!
              </h1>
              {joinStatus.name && (
                <p className="text-sm text-ink-secondary">{joinStatus.name}</p>
              )}
            </section>

            {myStanding && (
              <StandingCard standing={myStanding} title="Final standings" />
            )}
          </div>
        );
      }

      return (
        <section
          data-testid="participant-finished-screen"
          className="arena-card w-full max-w-lg space-y-5 p-8 text-center sm:p-12"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <Trophy className="h-8 w-8" aria-hidden="true" />
          </div>
          {joinStatus.competition_name && (
            <p className="text-sm font-medium text-accent-light">
              {joinStatus.competition_name}
            </p>
          )}
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            The quiz has ended. Thank you for taking part.
          </h1>
          <p className="text-sm text-ink-secondary">
            {joinStatus.name}
            {joinStatus.faculty_name ? ` · ${joinStatus.faculty_name}` : ''}
          </p>
        </section>
      );
    }

    // 10. Between questions (stats or other transitional phases)
    if (isGameMode) {
      return (
        <section
          data-testid="game-get-ready-screen"
          className="arena-card w-full max-w-lg space-y-5 p-8 text-center sm:p-12"
        >
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <span
              aria-hidden="true"
              className="animate-soft-ring absolute inset-0 rounded-full border border-accent/45"
            />
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-subtle text-accent-light">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </div>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Get ready...
          </h1>
          <p className="text-sm text-ink-secondary">
            The next question is coming up.
          </p>
        </section>
      );
    }

    return (
      <section
        data-testid="look-at-screen-view"
        className="arena-card w-full max-w-lg space-y-5 p-8 text-center sm:p-12"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
          <Monitor className="h-8 w-8" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Look at the big screen
        </h1>
        {joinStatus.competition_name && (
          <p className="text-sm text-ink-secondary">
            {joinStatus.competition_name}
          </p>
        )}
      </section>
    );
  };

  return (
    <main className="flex min-h-screen flex-col text-ink-primary">
      <header className="flex h-16 items-center justify-between gap-4 border-b border-border-subtle/70 px-5 sm:px-8">
        <span className="truncate font-display text-base font-semibold tracking-tight text-white">
          {displayCompetitionName}
        </span>

        {joinStatus.status === 'accepted' && joinStatus.name && (
          <div className="flex max-w-[45%] shrink-0 items-center gap-2 truncate text-sm text-ink-secondary">
            <span
              aria-hidden="true"
              className={[
                'h-2 w-2 shrink-0 rounded-full',
                connected ? 'bg-emerald-400' : 'bg-red-500',
              ].join(' ')}
            />
            <span className="truncate font-medium text-ink-primary">
              {joinStatus.name}
            </span>
          </div>
        )}
      </header>

      <div className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 sm:py-10">
        {renderContent()}
      </div>

      <CountdownOverlay
        countdown={currentPhase === 'question_open' ? null : countdownOverlay}
        offsetMs={offsetMs}
        onFinished={() => setCountdownOverlay(null)}
      />
    </main>
  );
};
