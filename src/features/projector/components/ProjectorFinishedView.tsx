import React from 'react';
import { motion } from 'motion/react';
import { Trophy } from 'lucide-react';
import type {
  FacultyLeaderboardRow,
  IndividualLeaderboardRow,
} from '../../../lib/types';

export interface ProjectorFinishedViewProps {
  competitionName: string;
  facultyRows: FacultyLeaderboardRow[];
  individualRows: IndividualLeaderboardRow[];
}

export const ProjectorFinishedView: React.FC<ProjectorFinishedViewProps> = ({
  competitionName,
  facultyRows,
  individualRows,
}) => {
  const first = facultyRows[0] ?? null;
  const second = facultyRows[1] ?? null;
  const third = facultyRows[2] ?? null;
  const topFiveIndividuals = individualRows.slice(0, 5);

  // Order podium visually: 2nd (left), 1st (center), 3rd (right)
  const podiumSlots = [
    second ? { place: 2, row: second, heightClass: 'min-h-[11rem]', accentClass: 'border-slate-400/40 bg-surface' } : null,
    first ? { place: 1, row: first, heightClass: 'min-h-[14rem]', accentClass: 'border-amber-400/60 bg-amber-500/15' } : null,
    third ? { place: 3, row: third, heightClass: 'min-h-[9.5rem]', accentClass: 'border-orange-400/40 bg-surface' } : null,
  ].filter(Boolean) as Array<{
    place: number;
    row: FacultyLeaderboardRow;
    heightClass: string;
    accentClass: string;
  }>;

  return (
    <div
      data-testid="projector-finished-view"
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-10 py-4"
    >
      <div className="space-y-2 text-center">
        <p className="text-lg font-semibold text-amber-300">Final Results</p>
        <h1 className="text-[clamp(2.5rem,5vw,4.25rem)] font-bold leading-tight text-white">
          {competitionName}
        </h1>
      </div>

      {/* Top 3 Faculty Podium */}
      {podiumSlots.length > 0 && (
        <section aria-label="Top faculties podium" className="pt-2">
          <div className="mx-auto grid max-w-5xl items-end gap-5 sm:grid-cols-3">
            {podiumSlots.map((slot, idx) => (
              <motion.div
                key={slot.row.faculty_id}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.12, duration: 0.45 }}
                className={[
                  'flex flex-col justify-between rounded-3xl border p-6 text-center',
                  slot.heightClass,
                  slot.accentClass,
                ].join(' ')}
              >
                <div className="space-y-2">
                  {slot.place === 1 ? (
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                      <Trophy className="h-7 w-7" aria-hidden="true" />
                    </div>
                  ) : (
                    <p className="text-xl font-bold text-ink-secondary tabular-nums">
                      #{slot.place}
                    </p>
                  )}
                  <h2 className="text-2xl font-bold text-white sm:text-3xl">
                    {slot.row.faculty_name}
                  </h2>
                </div>

                <p className="pt-4 text-4xl font-bold text-white tabular-nums">
                  {slot.row.marks}{' '}
                  <span className="text-lg font-medium text-ink-secondary">
                    {slot.row.marks === 1 ? 'mark' : 'marks'}
                  </span>
                </p>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* Bottom 2-column split: Top 5 Individuals + Full Final Faculty Table */}
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Top 5 Individuals */}
        <section className="rounded-3xl bg-surface p-6 sm:p-7">
          <h2 className="text-2xl font-bold text-white">Top 5 Individuals</h2>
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
                    <span className="w-9 text-xl font-bold text-ink-secondary tabular-nums">
                      #{row.position}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xl font-semibold text-white">
                        {row.name}
                      </p>
                      <p className="truncate text-sm text-ink-secondary">
                        {row.faculty_name}
                      </p>
                    </div>
                  </div>
                  <span className="text-2xl font-bold text-white tabular-nums shrink-0">
                    {row.marks}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Full Final Faculty Table */}
        <section className="rounded-3xl bg-surface p-6 sm:p-7">
          <h2 className="text-2xl font-bold text-white">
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
                    <span className="w-9 text-xl font-bold text-ink-secondary tabular-nums">
                      #{row.position}
                    </span>
                    <span className="truncate text-xl font-semibold text-white">
                      {row.faculty_name}
                    </span>
                  </div>
                  <span className="text-2xl font-bold text-white tabular-nums shrink-0">
                    {row.marks}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
