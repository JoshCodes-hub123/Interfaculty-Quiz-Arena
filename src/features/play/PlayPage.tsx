import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Monitor, RefreshCw } from 'lucide-react';
import { Button, CountdownOverlay, Spinner } from '../../components';
import {
  parseCountdownBroadcast,
  type CountdownBroadcastPayload,
} from '../../lib/liveQuizLogic';
import {
  isPollConnected,
  shouldFetchLiveQuestionForPhase,
} from '../../lib/participantAuthLogic';
import {
  fetchLiveQuestionDetailed,
  fetchMyJoinStatus,
  fetchMyResult,
  fetchOwnCompetitionState,
  getCurrentSessionUserId,
  resetParticipantSession,
  submitParticipantAnswer,
} from '../../lib/participantService';
import { supabase, syncRealtimeAuth } from '../../lib/supabase';
import type {
  CompetitionStateRow,
  LiveQuestionData,
  OptionLetter,
  ParticipantJoinStatus,
  ParticipantResultData,
} from '../../lib/types';
import {
  useServerCountdown,
  useServerTimeOffset,
} from '../../lib/useServerTimeOffset';
import { JoinView } from './components/JoinView';
import { LiveQuestionView } from './components/LiveQuestionView';
import { ResultView } from './components/ResultView';

export const PlayPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const prefilledCode = (searchParams.get('code') ?? '').trim().toUpperCase();

  const { offsetMs } = useServerTimeOffset();

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [joinStatus, setJoinStatus] = useState<ParticipantJoinStatus>({
    status: 'none',
    request_id: null,
    competition_id: null,
    competition_name: '',
    participant_id: null,
    name: '',
    faculty_id: null,
    faculty_name: '',
  });
  const [wasAcceptedPreviously, setWasAcceptedPreviously] = useState(false);

  const [compState, setCompState] = useState<CompetitionStateRow | null>(null);
  const [resolvedCompId, setResolvedCompId] = useState<string | null>(null);
  const [consecutivePollFailures, setConsecutivePollFailures] = useState(0);
  const [lastPollTime, setLastPollTime] = useState<string | null>(null);
  const [lastPollPhase, setLastPollPhase] = useState<string>('—');
  const [lastPollQuestionInfo, setLastPollQuestionInfo] = useState<string>('none');
  const [lastPollError, setLastPollError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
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
  const [restarting, setRestarting] = useState(false);

  const activeQuestionIdRef = useRef<string | null>(null);
  const lastFetchedRevealRqRef = useRef<string | null>(null);
  const isReadyRef = useRef(false);
  const currentPhaseRef = useRef<string>('not_started');
  const joinStatusRef = useRef<ParticipantJoinStatus>(joinStatus);
  joinStatusRef.current = joinStatus;
  const presenceChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  const connected = isPollConnected(consecutivePollFailures);

  const loadJoinStatus = useCallback(async () => {
    try {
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
  }, []);

  // Initial check: call my_join_status first
  useEffect(() => {
    void loadJoinStatus();
  }, [loadJoinStatus]);

  // While waiting to be accepted: subscribe to own join_requests + focus + 3s poll
  useEffect(() => {
    if (joinStatus.status !== 'pending' || !supabase) return;

    const client = supabase;
    let active = true;
    let channel: ReturnType<typeof client.channel> | null = null;

    const safeRefresh = () => {
      if (active) {
        void loadJoinStatus();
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
        .channel(`participant-join-request-${joinStatus.request_id ?? userId ?? 'self'}`)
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

  // Once accepted: reliable 2s polling loop (competition_state + get_live_question + get_my_result)
  // Runs even if my_join_status did not include competition_id, and falls back to get_live_question
  // so an already-started question is ALWAYS shown on the participant screen.
  const effectiveCompId = joinStatus.competition_id || resolvedCompId || null;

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

    const formatNow = () => {
      const d = new Date();
      return d.toLocaleTimeString([], {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    };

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
      let pollErrorMessage: string | null = null;

      try {
        // 1. Read participant's own competition_state row
        let nextState: CompetitionStateRow | null = null;
        let stateHasRow = false;
        let rawStatePhase: string | null = null;

        try {
          const fetched = await fetchOwnCompetitionState(compId);
          nextState = fetched.state;
          stateHasRow = fetched.hasRow;
          rawStatePhase = fetched.rawPhase;
          stateSucceeded = true;

          if (active) {
            if (!compId && nextState.competition_id) {
              setResolvedCompId(nextState.competition_id);
            }
            currentPhaseRef.current = nextState.phase;
            setCompState(nextState);
            setLastPollPhase(
              fetched.hasRow
                ? rawStatePhase && rawStatePhase !== nextState.phase
                  ? `${nextState.phase} (${rawStatePhase})`
                  : nextState.phase
                : `${nextState.phase} (no row)`,
            );
            if (nextState.phase === 'question_open') {
              setCountdownOverlay(null);
            }
          }
        } catch (err) {
          pollErrorMessage =
            err instanceof Error ? err.message : 'Could not read competition_state';
        }

        // 2. Fetch live question via RPC whenever a question is open/closed/revealed,
        // OR when waiting/not_started/no-row/state-error so an already-started question is never missed
        const shouldCheckLiveQuestion =
          !nextState ||
          !stateHasRow ||
          shouldFetchLiveQuestionForPhase(nextState.phase) ||
          Boolean(nextState.current_round_question_id) ||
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
              setLastPollQuestionInfo(`Q${q.question_number}`);
              if (q.my_answer) {
                setLockedAnswer(q.my_answer);
                setSelectedOption(q.my_answer);
              }

              // If competition_state was missing, errored, or lagged behind on waiting/not_started
              // while get_live_question already returned an active question, show the question immediately!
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
                    q.round_question_id || nextState?.current_round_question_id || null,
                  leaderboard_view: nextState?.leaderboard_view ?? 'individual',
                  question_deadline:
                    q.question_deadline ?? nextState?.question_deadline ?? null,
                  remaining_ms: q.remaining_ms ?? nextState?.remaining_ms ?? null,
                  is_paused: q.is_paused,
                  version: nextState?.version ?? null,
                  updated_at: nextState?.updated_at ?? '',
                };
                nextState = syntheticState;
                currentPhaseRef.current = promotedPhase;
                setCompState(syntheticState);
                setLastPollPhase(`${promotedPhase} (from rpc)`);
                if (promotedPhase === 'question_open') {
                  setCountdownOverlay(null);
                }
              }
            } else if (active) {
              setLastPollQuestionInfo(
                qRes.rawKeys ? `unparsed(${qRes.rawKeys})` : 'none',
              );
              if (
                nextState &&
                (nextState.phase === 'waiting' || nextState.phase === 'not_started')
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
              (nextState.phase === 'waiting' || nextState.phase === 'not_started');

            if (!expectedWaitingState || !isBenignNoQuestionError(msg)) {
              pollErrorMessage = pollErrorMessage
                ? `${pollErrorMessage}; ${msg}`
                : msg;
            }
            if (active) {
              setLastPollQuestionInfo('none');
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
              const msg =
                err instanceof Error ? err.message : 'get_my_result failed';
              pollErrorMessage = pollErrorMessage ? `${pollErrorMessage}; ${msg}` : msg;
            } finally {
              if (active) {
                setLoadingResult(false);
              }
            }
          }
        }

        // 4. Periodically check my_join_status so removal is detected promptly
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
      } catch (outerErr) {
        pollErrorMessage =
          outerErr instanceof Error ? outerErr.message : 'Unexpected poll error';
      } finally {
        pollInFlight = false;
        if (active) {
          setLastPollTime(formatNow());
          if (stateSucceeded || liveQuestionSucceeded) {
            setConsecutivePollFailures(0);
            setLastPollError(pollErrorMessage);
          } else {
            setConsecutivePollFailures((prev) => prev + 1);
            setLastPollError(pollErrorMessage || 'Poll failed');
          }
        }
      }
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

    void runPoll();

    // Realtime channels are an optional speed-up; the 2s poll loop drives the UI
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
            void runPoll();
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') {
            void runPoll();
          }
        });

      // Join shared competition Presence + Broadcast channel with participant_id & ready state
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

      presenceChannel
        .on('broadcast', { event: 'countdown' }, (message) => {
          if (!active) return;
          // Never allow a delayed countdown broadcast to cover an already-open question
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
    const poll = window.setInterval(() => {
      void runPoll();
    }, 2000);

    return () => {
      active = false;
      presenceChannelRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(poll);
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
      });
      setWasAcceptedPreviously(false);
      setCompState(null);
      setLiveQuestion(null);
      setMyResult(null);
      setSelectedOption(null);
      setLockedAnswer(null);
      setTooLate(false);
    } finally {
      setRestarting(false);
    }
  };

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
        <section className="w-full max-w-md rounded-2xl bg-surface p-8 text-center">
          <h1 className="text-xl font-bold text-ink-primary">
            Could not connect
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">{bootError}</p>
          <div className="mt-6">
            <Button
              variant="primary"
              size="md"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setBooting(true);
                void loadJoinStatus();
              }}
            >
              Try again
            </Button>
          </div>
        </section>
      );
    }

    // 1. Join screen
    if (joinStatus.status === 'none') {
      return (
        <JoinView
          initialCode={prefilledCode}
          onJoined={async () => {
            await loadJoinStatus();
          }}
        />
      );
    }

    // 2. Waiting to be accepted
    if (joinStatus.status === 'pending') {
      return (
        <section
          data-testid="waiting-approval-screen"
          className="w-full max-w-md space-y-6 rounded-2xl bg-surface p-8 text-center sm:p-10"
        >
          <div className="flex justify-center">
            <Spinner size="lg" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-ink-primary">
              Waiting to be accepted
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              The organiser has received your request and will let you in
              shortly. Keep this page open.
            </p>
          </div>
          {(joinStatus.name || joinStatus.faculty_name || joinStatus.competition_name) && (
            <div className="rounded-xl bg-canvas px-4 py-3.5 text-sm">
              {joinStatus.competition_name && (
                <p className="font-semibold text-ink-primary">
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
          className="w-full max-w-md space-y-6 rounded-2xl bg-surface p-8 text-center sm:p-10"
        >
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-ink-primary">
              {removed
                ? 'The organiser removed you'
                : 'Your request was not accepted'}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {removed
                ? 'You have been removed from this competition and cannot rejoin with the same code.'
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
            >
              {restarting ? 'Starting again...' : 'Start again'}
            </Button>
          )}
        </section>
      );
    }

    // Accepted participant: driven by competition_state.phase
    // 4. Waiting room (not_started or waiting)
    if (currentPhase === 'not_started' || currentPhase === 'waiting') {
      return (
        <section
          data-testid="waiting-room-screen"
          className="w-full max-w-lg space-y-6 rounded-2xl bg-surface p-8 text-center sm:p-10"
        >
          {joinStatus.competition_name && (
            <p className="text-sm font-medium text-ink-secondary">
              {joinStatus.competition_name}
            </p>
          )}

          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-white sm:text-3xl">
              {isReady
                ? 'You are ready'
                : 'You are in. Waiting for the quiz to start'}
            </h1>
            <p className="text-base text-ink-secondary">
              {joinStatus.name}
              {joinStatus.faculty_name ? ` · ${joinStatus.faculty_name}` : ''}
            </p>
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              data-testid="ready-toggle-btn"
              aria-pressed={isReady}
              onClick={handleToggleReady}
              className={[
                'flex h-14 w-full items-center justify-center rounded-xl px-6 text-lg font-semibold transition-colors cursor-pointer',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                isReady
                  ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-accent text-white hover:bg-accent-hover',
              ].join(' ')}
            >
              {isReady
                ? 'Ready ✓ Waiting for the quiz to start'
                : "I'm ready"}
            </button>
            {isReady && (
              <p className="text-xs text-ink-muted">
                Tap again if you need a moment.
              </p>
            )}
          </div>

          <div className="flex items-center justify-center gap-2.5 pt-2 text-sm">
            <span
              data-testid="connection-dot"
              aria-hidden="true"
              className={[
                'h-3 w-3 rounded-full',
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

    // 5 & 6. Question open / Question closed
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
          <section className="w-full max-w-lg rounded-2xl bg-surface p-10 text-center">
            <h1 className="text-2xl font-bold text-ink-primary">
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

    // 7. Answer revealed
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
          <ResultView
            result={myResult}
            fallbackOptions={liveQuestion?.options ?? null}
          />
        );
      }

      return (
        <section className="w-full max-w-lg rounded-2xl bg-surface p-10 text-center">
          <h1 className="text-2xl font-bold text-ink-primary">
            Look at the big screen
          </h1>
        </section>
      );
    }

    // 8. Finished
    if (currentPhase === 'finished') {
      return (
        <section
          data-testid="participant-finished-screen"
          className="w-full max-w-lg space-y-4 rounded-2xl bg-surface p-10 text-center sm:p-12"
        >
          {joinStatus.competition_name && (
            <p className="text-sm font-medium text-ink-secondary">
              {joinStatus.competition_name}
            </p>
          )}
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            The quiz has ended. Thank you for taking part.
          </h1>
          <p className="text-sm text-ink-secondary">
            {joinStatus.name}
            {joinStatus.faculty_name ? ` · ${joinStatus.faculty_name}` : ''}
          </p>
        </section>
      );
    }

    // 9. Stats, leaderboard, and any other phase between questions
    return (
      <section
        data-testid="look-at-screen-view"
        className="w-full max-w-lg space-y-4 rounded-2xl bg-surface p-10 text-center sm:p-12"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-canvas text-ink-secondary">
          <Monitor className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">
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
    <main className="flex min-h-screen flex-col bg-canvas text-ink-primary">
      <header className="flex h-16 items-center justify-between gap-6 px-6 sm:px-10">
        <span className="text-base font-semibold tracking-tight text-ink-primary whitespace-nowrap shrink-0">
          {joinStatus.competition_name || 'Interfaculty Quiz Arena'}
        </span>

        {joinStatus.status === 'accepted' && joinStatus.name && (
          <div className="flex items-center gap-2.5 text-sm text-ink-secondary truncate">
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

      <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
        {renderContent()}
      </div>

      {joinStatus.status === 'accepted' && (
        <footer
          data-testid="participant-poll-debug"
          className="px-4 py-2 text-center text-[11px] text-ink-muted/80 tabular-nums"
        >
          <span>Last poll: {lastPollTime ?? '—'}</span>
          <span> · Phase: {lastPollPhase}</span>
          <span> · Q: {lastPollQuestionInfo}</span>
          {lastPollError ? (
            <span> · Error: {lastPollError}</span>
          ) : (
            <span> · Error: none</span>
          )}
        </footer>
      )}

      <CountdownOverlay
        countdown={currentPhase === 'question_open' ? null : countdownOverlay}
        offsetMs={offsetMs}
        onFinished={() => setCountdownOverlay(null)}
      />
    </main>
  );
};
