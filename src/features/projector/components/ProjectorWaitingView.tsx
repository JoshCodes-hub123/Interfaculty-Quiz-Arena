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
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center gap-12 py-6"
    >
      <div className="space-y-4 text-center">
        <p className="text-xl font-medium text-accent sm:text-2xl">
          The quiz is about to begin
        </p>
        <h1 className="text-[clamp(2.75rem,6vw,5.25rem)] font-bold leading-[1.06] text-white">
          {competition.name}
        </h1>
        <div className="flex flex-wrap items-center justify-center gap-6 pt-2 text-lg text-ink-secondary sm:text-xl">
          {competition.join_code && (
            <p>
              Join code{' '}
              <span className="ml-2 font-bold tracking-[0.2em] text-white tabular-nums">
                {competition.join_code}
              </span>
            </p>
          )}
          {participants.length > 0 && (
            <p
              data-testid="projector-ready-summary"
              className="inline-flex items-center gap-2 tabular-nums"
            >
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full bg-emerald-400"
              />
              <span>
                {readyCount} of {participants.length} ready
              </span>
            </p>
          )}
        </div>
      </div>

      {facultyGroups.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {facultyGroups.map((group) => (
            <div
              key={group.id}
              className="rounded-2xl border border-border-subtle bg-surface/90 p-6"
            >
              <h2 className="text-xl font-bold text-white">{group.name}</h2>
              {group.members.length === 0 ? (
                <p className="mt-3 text-base text-ink-muted">
                  Waiting for representatives...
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
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="flex items-center gap-3 text-lg font-medium text-ink-primary"
                      >
                        <span
                          aria-label={isReady ? 'Ready' : 'Not ready'}
                          title={isReady ? 'Ready' : 'Not ready'}
                          data-testid={
                            isReady
                              ? 'projector-participant-ready-dot'
                              : 'projector-participant-waiting-dot'
                          }
                          className={[
                            'h-3 w-3 shrink-0 rounded-full transition-colors',
                            isReady ? 'bg-emerald-400' : 'bg-border-strong',
                          ].join(' ')}
                        />
                        <span className="truncate">{member.name}</span>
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
