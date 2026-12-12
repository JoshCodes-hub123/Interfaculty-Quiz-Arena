import React from 'react';
import { Crown, Medal, Trophy } from 'lucide-react';
import { formatOrdinal } from '../../../lib/gameModeLogic';
import type { MyStandingData } from '../../../lib/types';

export interface StandingCardProps {
  standing: MyStandingData;
  title?: string;
  subtitle?: string;
}

export const StandingCard: React.FC<StandingCardProps> = ({
  standing,
  title,
  subtitle,
}) => {
  const pointsWord = standing.marks === 1 ? 'point' : 'points';
  const rankSummary =
    standing.rank !== null && standing.total_players > 0
      ? `You are ${formatOrdinal(standing.rank)} of ${standing.total_players} · ${standing.marks} ${pointsWord}`
      : `${standing.marks} ${pointsWord}`;

  return (
    <section
      data-testid="player-standing-card"
      className="arena-card mx-auto w-full max-w-xl space-y-5 p-5 sm:p-7"
    >
      {(title || subtitle) && (
        <div className="text-center">
          {title && (
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>
          )}
        </div>
      )}

      {/* Player's own rank summary */}
      <div
        data-testid="player-rank-summary"
        className="flex items-center justify-center gap-3 rounded-xl border border-accent/35 bg-accent-subtle px-4 py-3.5 text-center"
      >
        <Trophy className="h-5 w-5 shrink-0 text-accent-light" aria-hidden="true" />
        <p className="font-display text-base font-bold text-white tabular-nums sm:text-lg">
          {rankSummary}
        </p>
      </div>

      {/* Top 5 list */}
      {standing.top5.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold tracking-wide text-ink-muted">
            Top 5
          </p>
          <ul className="space-y-2">
            {standing.top5.map((entry) => (
              <li
                key={`${entry.participant_id}-${entry.rank}`}
                data-testid={entry.is_me ? 'standing-row-me' : 'standing-row'}
                className={[
                  'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
                  entry.is_me
                    ? 'border-accent/65 bg-accent/18 text-white shadow-[0_0_24px_-10px_rgba(99,102,241,0.55)]'
                    : 'border-border-subtle bg-canvas/65 text-ink-primary',
                ].join(' ')}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={[
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-sm font-bold tabular-nums',
                      entry.rank === 1
                        ? 'bg-amber-400/20 text-amber-300'
                        : entry.rank === 2
                          ? 'bg-slate-300/20 text-slate-200'
                          : entry.rank === 3
                            ? 'bg-orange-400/20 text-orange-300'
                            : 'bg-surface text-ink-secondary',
                    ].join(' ')}
                  >
                    {entry.rank === 1 ? (
                      <Crown className="h-4 w-4" aria-hidden="true" />
                    ) : entry.rank === 2 || entry.rank === 3 ? (
                      <Medal className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      `#${entry.rank}`
                    )}
                  </span>

                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-display text-base font-semibold text-white">
                      {entry.name}
                    </span>
                    {entry.is_me && (
                      <span className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white shrink-0">
                        You
                      </span>
                    )}
                  </div>
                </div>

                <span className="shrink-0 font-display text-base font-bold text-white tabular-nums">
                  {entry.marks}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
