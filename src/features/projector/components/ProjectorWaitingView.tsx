import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import type { Competition, Faculty, Participant } from '../../../lib/types';

export interface ProjectorWaitingViewProps {
  competition: Competition;
  faculties: Faculty[];
  participants: Participant[];
  readyIds: Set<string>;
}

export const ProjectorWaitingView: React.FC<ProjectorWaitingViewProps> = ({
  competition,
  faculties,
  participants,
  readyIds,
}) => {
  const facultyGroups = useMemo(() => {
    const groups = faculties.map((f) => ({
      id: f.id,
      name: f.name,
      members: participants.filter((p) => p.faculty_id === f.id),
    }));

    const facultyIdSet = new Set(faculties.map((f) => f.id));
    const otherMembers = participants.filter(
      (p) => !p.faculty_id || !facultyIdSet.has(p.faculty_id),
    );
    if (otherMembers.length > 0) {
      groups.push({ id: 'other', name: 'Other', members: otherMembers });
    }
    return groups;
  }, [faculties, participants]);

  const readyCount = useMemo(
    () =>
      participants.filter(
        (p) => readyIds.has(p.id) || Boolean(p.user_id && readyIds.has(p.user_id)),
      ).length,
    [participants, readyIds],
  );

  return (
    <div
      data-testid="projector-waiting-view"
      className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center gap-10 py-6 lg:gap-12"
    >
      <div className="space-y-5 text-center">
        <p className="font-display text-lg font-medium tracking-wide text-accent-light sm:text-2xl">
          The quiz is about to begin
        </p>
        <h1 className="font-display text-[clamp(2.75rem,5.8vw,5.5rem)] font-bold leading-[1.06] tracking-tight text-white">
          {competition.name}
        </h1>

        <div className="flex flex-wrap items-center justify-center gap-5 pt-2">
          {competition.join_code && (
            <div className="inline-flex items-center gap-4 rounded-2xl border border-border-strong bg-surface/90 px-6 py-3 shadow-[var(--shadow-card)]">
              <span className="text-sm font-medium text-ink-muted sm:text-base">
                Join code
              </span>
              <span className="font-mono text-3xl font-bold tracking-[0.22em] text-white tabular-nums sm:text-4xl">
                {competition.join_code}
              </span>
            </div>
          )}

          {participants.length > 0 && (
            <div
              data-testid="projector-ready-summary"
              className="inline-flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface/80 px-5 py-3 text-lg font-medium text-ink-primary tabular-nums sm:text-xl"
            >
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]"
              />
              <span>
                {readyCount} of {participants.length} ready
              </span>
            </div>
          )}
        </div>
      </div>

      {facultyGroups.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {facultyGroups.map((group) => (
            <div
              key={group.id}
              className="arena-card p-6 lg:p-7"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-3.5">
                <h2 className="truncate font-display text-xl font-bold text-white lg:text-2xl">
                  {group.name}
                </h2>
                <span className="text-sm font-medium text-ink-muted tabular-nums shrink-0">
                  {group.members.length}
                </span>
              </div>

              {group.members.length === 0 ? (
                <p className="mt-4 text-base text-ink-muted">
                  Waiting for contestants...
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {group.members.map((member) => {
                    const isReady =
                      readyIds.has(member.id) ||
                      Boolean(member.user_id && readyIds.has(member.user_id));
                    return (
                      <motion.li
                        key={member.id}
                        initial={{ opacity: 0, scale: 0.94, y: 8 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle/70 bg-canvas/55 px-3.5 py-2.5 text-lg font-medium text-ink-primary"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-label={isReady ? 'Ready' : 'Not ready'}
                            title={isReady ? 'Ready' : 'Not ready'}
                            data-testid={
                              isReady
                                ? 'projector-participant-ready-dot'
                                : 'projector-participant-waiting-dot'
                            }
                            className={[
                              'h-3 w-3 shrink-0 rounded-full transition-all duration-200',
                              isReady
                                ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
                                : 'bg-border-strong',
                            ].join(' ')}
                          />
                          <span className="truncate">{member.name}</span>
                        </div>
                        {isReady && (
                          <span className="text-xs font-semibold text-emerald-300 shrink-0">
                            Ready
                          </span>
                        )}
                      </motion.li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
