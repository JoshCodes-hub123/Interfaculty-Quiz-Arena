import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { computeRemainingMs, syncServerTime } from './timeSync';

/**
 * Keeps a continuously calibrated offset to the database server clock using
 * 5 samples of server_time() (selecting the lowest RTT) and re-syncs every 60 seconds.
 * Automatically re-syncs as soon as a user signs in (organiser or anonymous participant).
 */
export function useServerTimeOffset(): {
  offsetMs: number;
  synced: boolean;
} {
  const [offsetMs, setOffsetMs] = useState(0);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    let running = false;

    const runSync = async () => {
      if (running || !active) return;
      const { data: sessionData } = await client.auth.getSession();
      if (!sessionData.session) return;

      running = true;
      try {
        const best = await syncServerTime(client, 5);
        if (active) {
          setOffsetMs(best.offsetMs);
          setSynced(true);
        }
      } catch (err) {
        console.error('[QuizArena] Could not sync server time:', err);
      } finally {
        running = false;
      }
    };

    void runSync();

    const { data: authSub } = client.auth.onAuthStateChange((event, session) => {
      if (
        session &&
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')
      ) {
        void runSync();
      }
    });

    const interval = window.setInterval(() => {
      void runSync();
    }, 60_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSync();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      authSub.subscription.unsubscribe();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return { offsetMs, synced };
}

/**
 * Counts down to the server deadline using the server_time() offset.
 * When paused, freezes at frozenRemainingMs.
 */
export function useServerCountdown(
  deadlineIso: string | null,
  isPaused: boolean,
  frozenRemainingMs: number | null,
  offsetMs: number,
  active: boolean = true,
): number {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!active || isPaused || !deadlineIso) return;

    const timer = window.setInterval(() => {
      setTick((t) => (t + 1) % 1_000_000);
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [deadlineIso, isPaused, frozenRemainingMs, offsetMs, active]);

  if (!active) return 0;
  if (isPaused) {
    return Math.max(0, frozenRemainingMs ?? 0);
  }
  if (!deadlineIso) {
    return Math.max(0, frozenRemainingMs ?? 0);
  }
  return computeRemainingMs(deadlineIso, offsetMs, Date.now());
}
