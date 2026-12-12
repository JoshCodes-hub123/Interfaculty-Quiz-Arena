import React from 'react';
import { motion } from 'motion/react';
import { ArrowDown, ArrowUp, Crown, Medal } from 'lucide-react';
import type { RankChangeInfo } from '../../../lib/gameModeLogic';
import type {
  FacultyLeaderboardRow,
  IndividualLeaderboardRow,
  LeaderboardView,
} from '../../../lib/types';

export interface ProjectorLeaderboardViewProps {
  view: LeaderboardView;
  individualRows: IndividualLeaderboardRow[];
  facultyRows: FacultyLeaderboardRow[];
  isGameMode?: boolean;
  questionNumber?: number;
  totalQuestions?: number;
  rankChanges?: ReadonlyMap<string, RankChangeInfo>;
}

function getRankSurfaceClass(position: number): string {
  if (position === 1) {
    return 'border-amber-400/60 bg-gradient-to-r from-amber-500/18 via-amber-500/8 to-surface shadow-[0_12px_32px_-12px_rgba(245,158,11,0.35)]';
  }
  if (position === 2) {
    return 'border-slate-300/45 bg-gradient-to-r from-slate-300/14 via-slate-300/5 to-surface';
  }
  if (position === 3) {
    return 'border-orange-400/45 bg-gradient-to-r from-orange-500/14 via-orange-500/5 to-surface';
  }
  return 'border-border-subtle bg-surface/95';
}

const RankBadge: React.FC<{ position: number }> = ({ position }) => {
  if (position === 1) {
    return (
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/60">
        <Crown className="h-6 w-6" aria-hidden="true" />
        <span className="sr-only">1st place</span>
      </span>
    );
  }
  if (position === 2) {
    return (
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-slate-300/20 text-slate-200 ring-1 ring-slate-300/50">
        <Medal className="h-6 w-6" aria-hidden="true" />
        <span className="sr-only">2nd place</span>
      </span>
    );
  }
  if (position === 3) {
    return (
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-orange-400/20 text-orange-300 ring-1 ring-orange-400/50">
        <Medal className="h-6 w-6" aria-hidden="true" />
        <span className="sr-only">3rd place</span>
      </span>
    );
  }
  return (
    <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-canvas/80 font-display text-xl font-bold text-ink-secondary tabular-nums">
      #{position}
    </span>
  );
};

export const ProjectorLeaderboardView: React.FC<
  ProjectorLeaderboardViewProps
> = ({
  view,
  individualRows,
  facultyRows,
  isGameMode = false,
  questionNumber,
  totalQuestions,
  rankChanges,
}) => {
  // Game Mode: always Top 10 individuals, no faculty, smooth position animation + up/down arrows
  if (isGameMode) {
    const topTen = individualRows.slice(0, 10);
    const hasProgress =
      typeof questionNumber === 'number' &&
      typeof totalQuestions === 'number' &&
      totalQuestions > 0;

    return (
      <div
        data-testid="projector-leaderboard-game"
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-7 py-4"
      >
        <div className="text-center">
          <p className="font-display text-lg font-medium text-accent-light tabular-nums">
            {hasProgress
              ? `After question ${questionNumber} of ${totalQuestions}`
              : 'Top 10'}
          </p>
          <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Leaderboard
          </h1>
        </div>

        {topTen.length === 0 ? (
          <div className="arena-card p-12 text-center text-xl text-ink-secondary">
            No scores recorded yet.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-[5.5rem_1fr_8rem] px-6 text-sm font-semibold text-ink-muted">
              <span>Rank</span>
              <span>Player</span>
              <span className="text-right">Points</span>
            </div>

            {topTen.map((row) => {
              const change = rankChanges?.get(row.participant_id);
              return (
                <motion.div
                  key={row.participant_id}
                  layout
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  data-testid="projector-game-leaderboard-row"
                  className={[
                    'grid grid-cols-[5.5rem_1fr_8rem] items-center rounded-2xl border px-6 py-3.5',
                    getRankSurfaceClass(row.position),
                  ].join(' ')}
                >
                  <div className="flex items-center gap-2">
                    <RankBadge position={row.position} />
                  </div>

                  <div className="flex min-w-0 items-center gap-3 pr-4">
                    <span className="truncate font-display text-2xl font-bold text-white">
                      {row.name}
                    </span>

                    {change && change.direction === 'up' && (
                      <span
                        data-testid="rank-change-up"
                        aria-label={`Moved up ${change.delta}`}
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-sm font-bold text-emerald-300 tabular-nums"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        <span>{change.delta}</span>
                      </span>
                    )}

                    {change && change.direction === 'down' && (
                      <span
                        data-testid="rank-change-down"
                        aria-label={`Moved down ${change.delta}`}
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-red-500/15 px-2 py-0.5 text-sm font-bold text-red-300 tabular-nums"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        <span>{change.delta}</span>
                      </span>
                    )}
                  </div>

                  <span className="text-right font-display text-3xl font-bold text-white tabular-nums">
                    {row.marks}
                  </span>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Team Mode Leaderboard (unchanged)
  const isFaculty = view === 'faculty';

  return (
    <div
      data-testid={`projector-leaderboard-${view}`}
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 py-4"
    >
      <div className="text-center">
        <p className="font-display text-lg font-medium text-accent-light">
          Standings
        </p>
        <h1 className="mt-1 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl">
          {isFaculty ? 'Faculty Leaderboard' : 'Individual Leaderboard'}
        </h1>
      </div>

      {isFaculty ? (
        facultyRows.length === 0 ? (
          <div className="arena-card p-12 text-center text-xl text-ink-secondary">
            No faculty scores recorded yet.
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="grid grid-cols-[5.5rem_1fr_9rem] px-6 text-sm font-semibold text-ink-muted">
              <span>Rank</span>
              <span>Faculty</span>
              <span className="text-right">Marks</span>
            </div>

            {facultyRows.map((row) => (
              <motion.div
                key={row.faculty_id}
                layout
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className={[
                  'grid grid-cols-[5.5rem_1fr_9rem] items-center rounded-2xl border px-6 py-4',
                  getRankSurfaceClass(row.position),
                ].join(' ')}
              >
                <div className="flex items-center gap-2">
                  <RankBadge position={row.position} />
                </div>
                <div className="min-w-0 pr-4">
                  <span className="block truncate font-display text-2xl font-bold text-white sm:text-3xl">
                    {row.faculty_name}
                  </span>
                </div>
                <span className="text-right font-display text-3xl font-bold text-white tabular-nums sm:text-4xl">
                  {row.marks}
                </span>
              </motion.div>
            ))}
          </div>
        )
      ) : individualRows.length === 0 ? (
        <div className="arena-card p-12 text-center text-xl text-ink-secondary">
          No individual scores recorded yet.
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="grid grid-cols-[5.5rem_1.2fr_1fr_8rem] px-6 text-sm font-semibold text-ink-muted">
            <span>Rank</span>
            <span>Name</span>
            <span>Faculty</span>
            <span className="text-right">Marks</span>
          </div>

          {individualRows.map((row) => (
            <motion.div
              key={row.participant_id}
              layout
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className={[
                'grid grid-cols-[5.5rem_1.2fr_1fr_8rem] items-center rounded-2xl border px-6 py-4',
                getRankSurfaceClass(row.position),
              ].join(' ')}
            >
              <div className="flex items-center gap-2">
                <RankBadge position={row.position} />
              </div>
              <span className="truncate pr-4 font-display text-2xl font-bold text-white">
                {row.name}
              </span>
              <span className="truncate pr-4 text-xl text-ink-secondary">
                {row.faculty_name}
              </span>
              <span className="text-right font-display text-3xl font-bold text-white tabular-nums">
                {row.marks}
              </span>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};
