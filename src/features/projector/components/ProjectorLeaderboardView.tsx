import React from 'react';
import { motion } from 'motion/react';
import type {
  FacultyLeaderboardRow,
  IndividualLeaderboardRow,
  LeaderboardView,
} from '../../../lib/types';

export interface ProjectorLeaderboardViewProps {
  view: LeaderboardView;
  individualRows: IndividualLeaderboardRow[];
  facultyRows: FacultyLeaderboardRow[];
}

export const ProjectorLeaderboardView: React.FC<
  ProjectorLeaderboardViewProps
> = ({ view, individualRows, facultyRows }) => {
  const isFaculty = view === 'faculty';

  return (
    <div
      data-testid={`projector-leaderboard-${view}`}
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 py-4"
    >
      <div className="text-center">
        <p className="text-lg font-medium text-accent">Standings</p>
        <h1 className="mt-1 text-4xl font-bold text-white sm:text-5xl">
          {isFaculty ? 'Faculty Leaderboard' : 'Individual Leaderboard'}
        </h1>
      </div>

      {isFaculty ? (
        facultyRows.length === 0 ? (
          <div className="rounded-2xl bg-surface p-12 text-center text-xl text-ink-secondary">
            No faculty scores recorded yet.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-[5rem_1fr_9rem] px-6 text-sm font-semibold text-ink-muted">
              <span>Position</span>
              <span>Faculty</span>
              <span className="text-right">Marks</span>
            </div>

            {facultyRows.map((row) => (
              <motion.div
                key={row.faculty_id}
                layout
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className={[
                  'grid grid-cols-[5rem_1fr_9rem] items-center rounded-2xl border px-6 py-5',
                  row.position === 1
                    ? 'border-amber-400/50 bg-amber-500/10'
                    : 'border-border-subtle bg-surface',
                ].join(' ')}
              >
                <span className="text-2xl font-bold text-ink-secondary tabular-nums sm:text-3xl">
                  #{row.position}
                </span>
                <span className="truncate text-2xl font-bold text-white sm:text-3xl">
                  {row.faculty_name}
                </span>
                <span className="text-right text-3xl font-bold text-white tabular-nums sm:text-4xl">
                  {row.marks}
                </span>
              </motion.div>
            ))}
          </div>
        )
      ) : individualRows.length === 0 ? (
        <div className="rounded-2xl bg-surface p-12 text-center text-xl text-ink-secondary">
          No individual scores recorded yet.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-[5rem_1.2fr_1fr_8rem] px-6 text-sm font-semibold text-ink-muted">
            <span>Position</span>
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
                'grid grid-cols-[5rem_1.2fr_1fr_8rem] items-center rounded-2xl border px-6 py-4',
                row.position === 1
                  ? 'border-amber-400/50 bg-amber-500/10'
                  : 'border-border-subtle bg-surface',
              ].join(' ')}
            >
              <span className="text-2xl font-bold text-ink-secondary tabular-nums">
                #{row.position}
              </span>
              <span className="truncate text-2xl font-bold text-white">
                {row.name}
              </span>
              <span className="truncate text-xl text-ink-secondary">
                {row.faculty_name}
              </span>
              <span className="text-right text-3xl font-bold text-white tabular-nums">
                {row.marks}
              </span>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};
