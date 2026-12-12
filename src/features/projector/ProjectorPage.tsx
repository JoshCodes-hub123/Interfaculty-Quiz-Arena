import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { CountdownOverlay, Spinner } from '../../components';
import {
  computeRankChanges,
  type RankChangeInfo,
} from '../../lib/gameModeLogic';
import {
  fetchProjectorSnapshot,
  type ProjectorLeaderboardCache,
  type ProjectorSnapshot,
} from '../../lib/liveAdminService';
import {
  extractPresenceStatus,
  parseCountdownBroadcast,
  type CountdownBroadcastPayload,
} from '../../lib/liveQuizLogic';
import {
  playCountdownTick,
  playPodiumFanfare,
  playRevealChime,
  unlockProjectorAudio,
} from '../../lib/projectorAudio';
import { supabase, syncRealtimeAuth } from '../../lib/supabase';
import type { IndividualLeaderboardRow } from '../../lib/types';
import {
  useServerCountdown,
  useServerTimeOffset,
} from '../../lib/useServerTimeOffset';
import { ProjectorFinishedView } from './components/ProjectorFinishedView';
import { ProjectorLeaderboardView } from './components/ProjectorLeaderboardView';
import { ProjectorQuestionView } from './components/ProjectorQuestionView';
import { ProjectorRevealView } from './components/ProjectorRevealView';
import { ProjectorStatsView } from './components/ProjectorStatsView';
import { ProjectorWaitingView } from './components/ProjectorWaitingView';

export const ProjectorPage: React.FC = () => {
  const { offsetMs } = useServerTimeOffset();
  const [snapshot, setSnapshot] = useState<ProjectorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [readyIds, setReadyIds] = useState<Set<string>>(new Set());
  const [rankChanges, setRankChanges] = useState<Map<string, RankChangeInfo>>(
    () => new Map(),
  );
  const [countdownOverlay, setCountdownOverlay] =
    useState<CountdownBroadcastPayload | null>(null);

  const pollInFlightRef = useRef(false);
  const consecutiveFailuresRef = useRef(0);
  const currentPhaseRef = useRef<string>('not_started');
  const lastSoundTickKeyRef = useRef<string | null>(null);
  const lastSoundPhaseKeyRef = useRef<string | null>(null);
  const leaderboardCacheRef = useRef<ProjectorLeaderboardCache | null>(null);
  const lastLeaderboardKeyRef = useRef<string | null>(null);
  const lastLeaderboardRowsRef = useRef<IndividualLeaderboardRow[]>([]);

  const refreshProjector = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    try {
      // Pass cached leaderboard so leaderboard views are only queried on phase/question changes
      const next = await fetchProjectorSnapshot(leaderboardCacheRef.current);
      consecutiveFailuresRef.current = 0;
      const nextPhase = next?.state?.phase ?? 'not_started';
      currentPhaseRef.current = nextPhase;

      if (next?.leaderboardCacheKey) {
        const isNewLeaderboardKey =
          next.leaderboardCacheKey !== lastLeaderboardKeyRef.current;

        if (isNewLeaderboardKey) {
          if (
            nextPhase === 'leaderboard' &&
            lastLeaderboardRowsRef.current.length > 0
          ) {
            const prevPositions = new Map<string, number>(
              lastLeaderboardRowsRef.current.map((r) => [
                r.participant_id,
                r.position,
              ]),
            );
            setRankChanges(
              computeRankChanges(next.individualLeaderboard, prevPositions),
            );
          } else if (nextPhase === 'leaderboard') {
            setRankChanges(new Map());
          }

          if (nextPhase === 'leaderboard') {
            lastLeaderboardRowsRef.current = next.individualLeaderboard;
          }
          lastLeaderboardKeyRef.current = next.leaderboardCacheKey;
        }

        leaderboardCacheRef.current = {
          key: next.leaderboardCacheKey,
          individual: next.individualLeaderboard,
          faculty: next.facultyLeaderboard,
        };
      }

      if (nextPhase === 'question_open') {
        setCountdownOverlay(null);
      }
      setSnapshot(next);
      setError(null);
    } catch (err) {
      consecutiveFailuresRef.current += 1;
      if (consecutiveFailuresRef.current >= 2) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not load the projector screen right now.',
        );
      }
    } finally {
      pollInFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  // Reliable 2-second polling loop that stays running the entire time the projector is open
  useEffect(() => {
    let active = true;

    const safePoll = () => {
      if (!active) return;
      try {
        void refreshProjector();
      } catch {
        // Never allow an error to stop the polling loop
      }
    };

    safePoll();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') safePoll();
    };
    const handleFocus = () => safePoll();
    const handleOnline = () => safePoll();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    const poll = window.setInterval(safePoll, 2000);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(poll);
    };
  }, [refreshProjector]);

  const compId = snapshot?.competition?.id ?? null;

  // Optional Realtime speed-up + Presence & Countdown broadcast
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;

    const safeRefresh = () => {
      if (active) void refreshProjector();
    };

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

    const channel = client
      .channel(`projector-live-${compId ?? 'any'}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'competition_state',
          ...(compId ? { filter: `competition_id=eq.${compId}` } : {}),
        },
        safeRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'participants',
          ...(compId ? { filter: `competition_id=eq.${compId}` } : {}),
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
          table: 'scores',
        },
        safeRefresh,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') safeRefresh();
      });

    let competitionChannel: ReturnType<typeof client.channel> | null = null;
    if (compId) {
      competitionChannel = client.channel(`competition:${compId}`, {
        config: { broadcast: { self: false } },
      });

      const syncPresence = () => {
        if (!active || !competitionChannel) return;
        const presenceState = competitionChannel.presenceState() as Record<
          string,
          Array<Record<string, unknown>>
        >;
        setReadyIds(extractPresenceStatus(presenceState).readyIds);
      };

      competitionChannel
        .on('presence', { event: 'sync' }, syncPresence)
        .on('presence', { event: 'join' }, syncPresence)
        .on('presence', { event: 'leave' }, syncPresence)
        .on('broadcast', { event: 'countdown' }, (message) => {
          if (!active) return;
          if (currentPhaseRef.current === 'question_open') return;
          const parsed = parseCountdownBroadcast(message);
          if (parsed) {
            setCountdownOverlay(parsed);
          }
        })
        .subscribe();
    }

    return () => {
      active = false;
      void client.removeChannel(channel);
      if (competitionChannel) {
        void client.removeChannel(competitionChannel);
      }
    };
  }, [compId, refreshProjector]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () =>
      document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked inside iframes; fail silently
    }
  };

  const state = snapshot?.state ?? null;
  const phase = state?.phase ?? 'not_started';
  currentPhaseRef.current = phase;
  const isGameMode = snapshot?.competition?.mode === 'game';

  // Auto-dismiss countdown overlay once question opens
  useEffect(() => {
    if (phase === 'question_open') {
      setCountdownOverlay(null);
    }
  }, [phase, state?.current_round_question_id]);

  const remainingMs = useServerCountdown(
    state?.question_deadline ?? null,
    state?.is_paused ?? false,
    state?.remaining_ms ?? null,
    offsetMs,
    phase === 'question_open',
  );

  const currentRq = snapshot?.currentRoundQuestion ?? null;
  const questionNumber = currentRq
    ? Math.max(
        1,
        (snapshot?.roundQuestions ?? []).findIndex(
          (rq) => rq.id === currentRq.id,
        ) + 1,
      )
    : 1;
  const totalQuestions = Math.max(1, snapshot?.roundQuestions.length ?? 1);

  // Subtle tick in the last 5 seconds when unmuted
  const tickSecond = Math.ceil(remainingMs / 1000);
  useEffect(() => {
    if (
      isMuted ||
      phase !== 'question_open' ||
      state?.is_paused ||
      tickSecond <= 0 ||
      tickSecond > 5
    ) {
      return;
    }
    const tickKey = `${currentRq?.id ?? 'q'}:${tickSecond}`;
    if (lastSoundTickKeyRef.current === tickKey) return;
    lastSoundTickKeyRef.current = tickKey;
    playCountdownTick(tickSecond === 1);
  }, [isMuted, phase, state?.is_paused, tickSecond, currentRq?.id]);

  // Chime on answer reveal, fanfare on final podium when unmuted
  useEffect(() => {
    const phaseKey = `${phase}:${currentRq?.id ?? 'none'}`;
    if (lastSoundPhaseKeyRef.current === phaseKey) return;
    const prevKey = lastSoundPhaseKeyRef.current;
    lastSoundPhaseKeyRef.current = phaseKey;

    if (isMuted || prevKey === null) return;
    if (phase === 'answer_revealed') {
      playRevealChime();
    } else if (phase === 'finished') {
      playPodiumFanfare();
    }
  }, [isMuted, phase, currentRq?.id]);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (!next) {
        unlockProjectorAudio();
      }
      return next;
    });
  };

  const viewKey = `${phase}-${currentRq?.id ?? 'none'}-${state?.leaderboard_view ?? ''}`;

  const renderPhase = () => {
    if (loading && !snapshot) {
      return (
        <div className="flex flex-1 items-center justify-center">
          <Spinner size="lg" label="Loading projector screen..." />
        </div>
      );
    }

    if (error && !snapshot) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <h1 className="text-3xl font-bold text-white">
            Could not load the quiz
          </h1>
          <p className="mt-3 text-lg text-ink-secondary">{error}</p>
        </div>
      );
    }

    if (!snapshot?.competition) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <h1 className="text-[clamp(2.5rem,6vw,5rem)] font-bold text-white">
            Ready for the quiz
          </h1>
          <p className="mt-4 text-xl text-ink-secondary">
            Create a game or competition to display it on the big screen.
          </p>
        </div>
      );
    }

    if (phase === 'not_started' || phase === 'waiting') {
      return (
        <ProjectorWaitingView
          competition={snapshot.competition}
          faculties={snapshot.faculties}
          participants={snapshot.participants}
          readyIds={readyIds}
        />
      );
    }

    if (
      (phase === 'question_open' || phase === 'question_closed') &&
      currentRq
    ) {
      return (
        <ProjectorQuestionView
          question={currentRq}
          questionNumber={questionNumber}
          totalQuestions={totalQuestions}
          remainingMs={remainingMs}
          isPaused={state?.is_paused ?? false}
          isClosed={phase === 'question_closed'}
          answeredCount={snapshot.answeredCount}
          totalParticipants={snapshot.participants.length}
        />
      );
    }

    if (phase === 'answer_revealed' && currentRq && snapshot.revealBreakdown) {
      return (
        <ProjectorRevealView
          questionText={currentRq.text}
          questionNumber={questionNumber}
          totalQuestions={totalQuestions}
          breakdown={snapshot.revealBreakdown}
          optionStats={snapshot.optionStats}
          isGameMode={isGameMode}
        />
      );
    }

    if (phase === 'stats' && currentRq) {
      return (
        <ProjectorStatsView
          questionText={currentRq.text}
          questionNumber={questionNumber}
          totalQuestions={totalQuestions}
          items={snapshot.optionStats}
          totalResponses={snapshot.totalResponses}
        />
      );
    }

    if (phase === 'leaderboard') {
      return (
        <ProjectorLeaderboardView
          view={state?.leaderboard_view ?? 'individual'}
          individualRows={snapshot.individualLeaderboard}
          facultyRows={snapshot.facultyLeaderboard}
          isGameMode={isGameMode}
          questionNumber={questionNumber}
          totalQuestions={totalQuestions}
          rankChanges={rankChanges}
        />
      );
    }

    if (phase === 'finished') {
      return (
        <ProjectorFinishedView
          competitionName={snapshot.competition.name}
          facultyRows={snapshot.facultyLeaderboard}
          individualRows={snapshot.individualLeaderboard}
          isGameMode={isGameMode}
        />
      );
    }

    return (
      <ProjectorWaitingView
        competition={snapshot.competition}
        faculties={snapshot.faculties}
        participants={snapshot.participants}
        readyIds={readyIds}
      />
    );
  };

  return (
    <main className="arena-stage-bg flex min-h-screen flex-col px-8 py-6 text-ink-primary lg:px-14 lg:py-9">
      <header className="flex items-center justify-between gap-6">
        <span className="truncate font-display text-lg font-semibold tracking-tight text-ink-secondary">
          {snapshot?.competition?.name || 'Interfaculty Quiz Arena'}
        </span>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            data-testid="projector-sound-toggle"
            onClick={handleToggleMute}
            aria-pressed={!isMuted}
            aria-label={isMuted ? 'Turn sound on' : 'Mute sound'}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-border-subtle bg-surface/80 px-3.5 text-xs font-medium text-ink-secondary transition-colors duration-200 hover:bg-surface-elevated hover:text-ink-primary"
          >
            {isMuted ? (
              <VolumeX
                className="h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
            ) : (
              <Volume2
                className="h-3.5 w-3.5 text-accent-light"
                aria-hidden="true"
              />
            )}
            <span>{isMuted ? 'Muted' : 'Sound on'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border border-border-subtle bg-surface/80 px-3.5 text-xs font-medium text-ink-secondary transition-colors duration-200 hover:bg-surface-elevated hover:text-ink-primary"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
          </button>
        </div>
      </header>

      <AnimatePresence mode="wait">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-1 flex-col"
        >
          {renderPhase()}
        </motion.div>
      </AnimatePresence>

      <CountdownOverlay
        countdown={phase === 'question_open' ? null : countdownOverlay}
        offsetMs={offsetMs}
        onFinished={() => setCountdownOverlay(null)}
      />
    </main>
  );
};
