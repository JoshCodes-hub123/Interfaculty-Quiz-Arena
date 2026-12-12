import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { Users } from 'lucide-react';
import { QrCodeCard } from '../../../components';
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
  const isGameMode = competition.mode === 'game';

  const siteUrl =
    typeof window !== 'undefined' ? window.location.origin : '';
  const displaySiteAddress = siteUrl
    ? siteUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')
    : '';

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
        (p) =>
          readyIds.has(p.id) || Boolean(p.user_id && readyIds.has(p.user_id)),
      ).length,
    [participants, readyIds],
  );

  // Game Mode Lobby: huge game name, huge site address + big QR code, popping player names
  if (isGameMode) {
    const visiblePlayers = participants.slice(0, 60);
    const extraCount = Math.max(0, participants.length - visiblePlayers.length);

    return (
      <div
        data-testid="projector-game-lobby-view"
        className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center gap-8 py-4 lg:gap-10"
      >
        {/* Top split: Game title + big site address on left, crisp big QR code on right */}
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="space-y-5 text-center lg:text-left">
            <p className="font-display text-lg font-medium tracking-wide text-accent-light sm:text-2xl">
              Scan or type to join
            </p>
            <h1 className="font-display text-[clamp(2.5rem,5.4vw,5rem)] font-bold leading-[1.06] tracking-tight text-white">
              {competition.name}
            </h1>

            {displaySiteAddress && (
              <div
                data-testid="projector-game-site-address"
                className="inline-flex max-w-full flex-col rounded-2xl border border-accent/40 bg-surface/95 px-6 py-4 shadow-[var(--shadow-card)]"
              >
                <span className="text-xs font-medium text-ink-muted sm:text-sm">
                  Go to
                </span>
                <span className="mt-1 break-all font-mono text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-4xl">
                  {displaySiteAddress}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-4 pt-1 lg:justify-start">
              <div
                data-testid="projector-game-player-count"
                className="inline-flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface/85 px-5 py-3 font-display text-xl font-bold text-white tabular-nums sm:text-2xl"
              >
                <Users
                  className="h-6 w-6 text-accent-light"
                  aria-hidden="true"
                />
                <span>
                  {participants.length}{' '}
                  {participants.length === 1 ? 'player' : 'players'} joined
                </span>
              </div>
            </div>
          </div>

          {siteUrl && (
            <div className="flex flex-col items-center gap-3">
              <QrCodeCard
                value={siteUrl}
                size={236}
                label="Scan or type to join"
              />
            </div>
          )}
        </div>

        {/* Live popping player names */}
        <section
          aria-label="Joined players"
          className="arena-card min-h-[12rem] p-6 lg:p-8"
        >
          {participants.length === 0 ? (
            <div className="flex min-h-[9rem] flex-col items-center justify-center text-center">
              <p className="font-display text-2xl font-semibold text-white">
                Waiting for players to join...
              </p>
              <p className="mt-2 text-base text-ink-secondary">
                Names will pop in here live as soon as players enter.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-3.5">
              {visiblePlayers.map((player) => (
                <motion.div
                  key={player.id}
                  initial={{ opacity: 0, scale: 0.72, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 26,
                  }}
                  data-testid="projector-game-player-chip"
                  className="rounded-xl border border-accent/35 bg-canvas/85 px-4 py-2.5 font-display text-lg font-bold text-white shadow-[0_8px_20px_-12px_rgba(99,102,241,0.5)] sm:px-5 sm:py-3 sm:text-xl"
                >
                  {player.name}
                </motion.div>
              ))}
              {extraCount > 0 && (
                <div className="rounded-xl border border-border-subtle bg-surface-elevated px-4 py-2.5 font-display text-lg font-semibold text-ink-secondary tabular-nums sm:text-xl">
                  +{extraCount} more
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Team Mode Waiting Screen (unchanged)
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
            <div key={group.id} className="arena-card p-6 lg:p-7">
              <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-3.5">
                <h2 className="truncate font-display text-xl font-bold text-white lg:text-2xl">
                  {group.name}
                </h2>
                <span className="shrink-0 text-sm font-medium text-ink-muted tabular-nums">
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
                        transition={{
                          duration: 0.22,
                          ease: [0.16, 1, 0.3, 1],
                        }}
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
                          <span className="shrink-0 text-xs font-semibold text-emerald-300">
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
