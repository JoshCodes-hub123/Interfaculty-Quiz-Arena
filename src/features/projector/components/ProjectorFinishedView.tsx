import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { motion } from 'motion/react';
import { Crown, Medal, Trophy } from 'lucide-react';
import type {
  FacultyLeaderboardRow,
  IndividualLeaderboardRow,
} from '../../../lib/types';

export interface ProjectorFinishedViewProps {
  competitionName: string;
  facultyRows: FacultyLeaderboardRow[];
  individualRows: IndividualLeaderboardRow[];
  isGameMode?: boolean;
}

interface PodiumDisplaySlot {
  key: string;
  place: number;
  label: string;
  marks: number;
  heightClass: string;
  delay: number;
  accentClass: string;
}

export const ProjectorFinishedView: React.FC<ProjectorFinishedViewProps> = ({
  competitionName,
  facultyRows,
  individualRows,
  isGameMode = false,
}) => {
  // Fire tasteful celebration confetti on mount (skipping if reduced motion is preferred)
  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const palette = ['#6366f1', '#fbbf24', '#38bdf8', '#a78bfa', '#f472b6'];
    const timers: number[] = [];

    const fireBurst = (originX: number, angle: number) => {
      try {
        void confetti({
          particleCount: 55,
          angle,
          spread: 62,
          origin: { x: originX, y: 0.65 },
          colors: palette,
          disableForReducedMotion: true,
        });
      } catch {
        // Ignore confetti errors in headless/sandbox environments
      }
    };

    timers.push(
      window.setTimeout(() => {
        fireBurst(0.18, 60);
        fireBurst(0.82, 120);
      }, 350),
    );
    timers.push(
      window.setTimeout(() => {
        try {
          void confetti({
            particleCount: 70,
            spread: 95,
            origin: { x: 0.5, y: 0.55 },
            colors: palette,
            disableForReducedMotion: true,
          });
        } catch {
          // Ignore confetti errors
        }
      }, 900),
    );

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Build podium slots: Top 3 players in Game Mode, Top 3 faculties in Team Mode
  const podiumEntries = isGameMode
    ? individualRows.slice(0, 3).map((row) => ({
        key: row.participant_id,
        label: row.name,
        marks: row.marks,
      }))
    : facultyRows.slice(0, 3).map((row) => ({
        key: row.faculty_id,
        label: row.faculty_name,
        marks: row.marks,
      }));

  const first = podiumEntries[0] ?? null;
  const second = podiumEntries[1] ?? null;
  const third = podiumEntries[2] ?? null;

  const podiumSlots: PodiumDisplaySlot[] = [
    second
      ? {
          key: second.key,
          place: 2,
          label: second.label,
          marks: second.marks,
          heightClass: 'min-h-[12.5rem]',
          delay: 0.25,
          accentClass:
            'border-slate-300/50 bg-gradient-to-b from-slate-300/18 to-surface',
        }
      : null,
    first
      ? {
          key: first.key,
          place: 1,
          label: first.label,
          marks: first.marks,
          heightClass: 'min-h-[16rem]',
          delay: 0.45,
          accentClass:
            'border-amber-400/75 bg-gradient-to-b from-amber-400/24 via-amber-500/10 to-surface shadow-[0_20px_56px_-16px_rgba(245,158,11,0.45)]',
        }
      : null,
    third
      ? {
          key: third.key,
          place: 3,
          label: third.label,
          marks: third.marks,
          heightClass: 'min-h-[10.5rem]',
          delay: 0.08,
          accentClass:
            'border-orange-400/45 bg-gradient-to-b from-orange-500/16 to-surface',
        }
      : null,
  ].filter(Boolean) as PodiumDisplaySlot[];

  const unitSingular = isGameMode ? 'point' : 'mark';
  const unitPlural = isGameMode ? 'points' : 'marks';
  const topFiveIndividuals = individualRows.slice(0, 5);
  const topTenPlayers = individualRows.slice(0, 10);

  return (
    <div
      data-testid={
        isGameMode ? 'projector-game-finished-view' : 'projector-finished-view'
      }
      className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-10 py-4"
    >
      <div className="space-y-2 text-center">
        <p className="inline-flex items-center gap-2 font-display text-lg font-semibold text-amber-300">
          <Trophy className="h-5 w-5" aria-hidden="true" />
          <span>Final Results</span>
        </p>
        <h1 className="font-display text-[clamp(2.5rem,5vw,4.5rem)] font-bold leading-tight tracking-tight text-white">
          {competitionName}
        </h1>
      </div>

      {/* Rising Animated Podium */}
      {podiumSlots.length > 0 && (
        <section
          aria-label={
            isGameMode ? 'Top players podium' : 'Top faculties podium'
          }
          className="pt-2"
        >
          <div className="mx-auto grid max-w-5xl items-end gap-5 sm:grid-cols-3">
            {podiumSlots.map((slot) => (
              <motion.div
                key={slot.key}
                initial={{ opacity: 0, y: 60, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  delay: slot.delay,
                  duration: 0.55,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={[
                  'flex flex-col justify-between rounded-2xl border-2 p-6 text-center',
                  slot.heightClass,
                  slot.accentClass,
                ].join(' ')}
              >
                <div className="space-y-3">
                  {slot.place === 1 ? (
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/25 text-amber-300 ring-1 ring-amber-400/60">
                      <Crown className="h-8 w-8" aria-hidden="true" />
                    </div>
                  ) : slot.place === 2 ? (
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-300/20 text-slate-200 ring-1 ring-slate-300/50">
                      <Medal className="h-6 w-6" aria-hidden="true" />
                    </div>
                  ) : (
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-400/20 text-orange-300 ring-1 ring-orange-400/50">
                      <Medal className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}

                  <p className="font-display text-sm font-semibold uppercase tracking-wider text-ink-secondary tabular-nums">
                    {slot.place === 1
                      ? '1st Place'
                      : slot.place === 2
                        ? '2nd Place'
                        : '3rd Place'}
                  </p>
                  <h2 className="truncate font-display text-2xl font-bold text-white sm:text-3xl">
                    {slot.label}
                  </h2>
                </div>

                <p className="pt-5 font-display text-4xl font-bold text-white tabular-nums">
                  {slot.marks}{' '}
                  <span className="text-lg font-medium text-ink-secondary">
                    {slot.marks === 1 ? unitSingular : unitPlural}
                  </span>
                </p>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Game Mode: Top 10 Players table (no faculty anywhere) */}
      {isGameMode ? (
        <section className="arena-card mx-auto w-full max-w-4xl p-6 sm:p-8">
          <h2 className="font-display text-2xl font-bold text-white">
            Top 10 Players
          </h2>
          {topTenPlayers.length === 0 ? (
            <p className="mt-4 text-base text-ink-secondary">
              No scores recorded yet.
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-border-subtle">
              {topTenPlayers.map((row) => (
                <li
                  key={row.participant_id}
                  className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span
                      className={[
                        'w-10 font-display text-xl font-bold tabular-nums',
                        row.position === 1
                          ? 'text-amber-300'
                          : row.position === 2
                            ? 'text-slate-200'
                            : row.position === 3
                              ? 'text-orange-300'
                              : 'text-ink-secondary',
                      ].join(' ')}
                    >
                      #{row.position}
                    </span>
                    <span className="truncate font-display text-xl font-semibold text-white">
                      {row.name}
                    </span>
                  </div>
                  <span className="shrink-0 font-display text-2xl font-bold text-white tabular-nums">
                    {row.marks}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        /* Team Mode: Top 5 Individuals + Full Final Faculty Table (unchanged) */
        <div className="grid gap-8 lg:grid-cols-2">
          <section className="arena-card p-6 sm:p-7">
            <h2 className="font-display text-2xl font-bold text-white">
              Top 5 Individuals
            </h2>
            {topFiveIndividuals.length === 0 ? (
              <p className="mt-4 text-base text-ink-secondary">
                No individual scores yet.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-border-subtle">
                {topFiveIndividuals.map((row) => (
                  <li
                    key={row.participant_id}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <span
                        className={[
                          'w-9 font-display text-xl font-bold tabular-nums',
                          row.position === 1
                            ? 'text-amber-300'
                            : row.position === 2
                              ? 'text-slate-200'
                              : row.position === 3
                                ? 'text-orange-300'
                                : 'text-ink-secondary',
                        ].join(' ')}
                      >
                        #{row.position}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-xl font-semibold text-white">
                          {row.name}
                        </p>
                        <p className="truncate text-sm text-ink-secondary">
                          {row.faculty_name}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-display text-2xl font-bold text-white tabular-nums">
                      {row.marks}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="arena-card p-6 sm:p-7">
            <h2 className="font-display text-2xl font-bold text-white">
              Final Faculty Standings
            </h2>
            {facultyRows.length === 0 ? (
              <p className="mt-4 text-base text-ink-secondary">
                No faculty scores yet.
              </p>
            ) : (
              <ul className="mt-5 divide-y divide-border-subtle">
                {facultyRows.map((row) => (
                  <li
                    key={row.faculty_id}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <span
                        className={[
                          'w-9 font-display text-xl font-bold tabular-nums',
                          row.position === 1
                            ? 'text-amber-300'
                            : row.position === 2
                              ? 'text-slate-200'
                              : row.position === 3
                                ? 'text-orange-300'
                                : 'text-ink-secondary',
                        ].join(' ')}
                      >
                        #{row.position}
                      </span>
                      <span className="truncate font-display text-xl font-semibold text-white">
                        {row.faculty_name}
                      </span>
                    </div>
                    <span className="shrink-0 font-display text-2xl font-bold text-white tabular-nums">
                      {row.marks}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
