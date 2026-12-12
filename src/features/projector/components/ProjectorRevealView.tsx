import React from 'react';
import { motion } from 'motion/react';
import { Check, Minus, X } from 'lucide-react';
import type { OptionStatItem, RevealBreakdown } from '../../../lib/types';

export interface ProjectorRevealViewProps {
  questionText: string;
  questionNumber: number;
  totalQuestions: number;
  breakdown: RevealBreakdown;
  optionStats: OptionStatItem[];
  isGameMode?: boolean;
}

export const ProjectorRevealView: React.FC<ProjectorRevealViewProps> = ({
  questionText,
  questionNumber,
  totalQuestions,
  breakdown,
  optionStats,
  isGameMode = false,
}) => {
  const totalPlayers =
    breakdown.correctCount + breakdown.wrongCount + breakdown.noAnswerCount;
  const hideIndividualChipsInGame = isGameMode && totalPlayers > 40;

  return (
    <div
      data-testid="projector-reveal-view"
      className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 py-4"
    >
      {/* Top question + three big totals */}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="max-w-3xl">
          <p className="font-display text-lg font-medium text-ink-secondary tabular-nums">
            Question {questionNumber} of {totalQuestions}
          </p>
          <p className="mt-1 line-clamp-2 font-display text-2xl font-semibold leading-snug text-white">
            {questionText}
          </p>
        </div>

        <div
          data-testid="projector-reveal-totals"
          className="flex flex-wrap items-center gap-4 tabular-nums"
        >
          <div className="min-w-[6.75rem] rounded-2xl border border-emerald-400/35 bg-emerald-500/12 px-5 py-3 text-center">
            <p className="text-xs font-medium text-emerald-200/80">Correct</p>
            <p className="mt-0.5 font-display text-3xl font-bold text-emerald-300 sm:text-4xl">
              {breakdown.correctCount}
            </p>
          </div>
          <div className="min-w-[6.75rem] rounded-2xl border border-red-400/35 bg-red-500/12 px-5 py-3 text-center">
            <p className="text-xs font-medium text-red-200/80">Wrong</p>
            <p className="mt-0.5 font-display text-3xl font-bold text-red-300 sm:text-4xl">
              {breakdown.wrongCount}
            </p>
          </div>
          <div className="min-w-[6.75rem] rounded-2xl border border-border-subtle bg-surface px-5 py-3 text-center">
            <p className="text-xs font-medium text-ink-muted">No answer</p>
            <p className="mt-0.5 font-display text-3xl font-bold text-ink-secondary sm:text-4xl">
              {breakdown.noAnswerCount}
            </p>
          </div>
        </div>
      </div>

      {/* Four big option tiles: correct glows green & grows slightly, others fade to dim red */}
      {optionStats.length > 0 ? (
        <section
          aria-label="Answer choices breakdown"
          data-testid="projector-reveal-option-tiles"
          className="grid gap-4 sm:grid-cols-2"
        >
          {optionStats.map((item) => (
            <motion.div
              key={item.option}
              initial={
                item.isCorrect ? { scale: 0.98, opacity: 0.85 } : { opacity: 0.9 }
              }
              animate={
                item.isCorrect
                  ? { scale: 1.02, opacity: 1 }
                  : { scale: 0.99, opacity: 0.62 }
              }
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              data-testid={
                item.isCorrect
                  ? `reveal-tile-correct-${item.option}`
                  : `reveal-tile-wrong-${item.option}`
              }
              className={[
                'flex items-center justify-between gap-4 rounded-2xl border-2 px-6 py-5',
                item.isCorrect
                  ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-[0_0_36px_-6px_rgba(16,185,129,0.55)]'
                  : 'border-red-500/30 bg-red-500/10 text-red-100/85',
              ].join(' ')}
            >
              <div className="flex min-w-0 items-center gap-4">
                <span
                  className={[
                    'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-display text-2xl font-bold',
                    item.isCorrect
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-red-500/30 text-red-200',
                  ].join(' ')}
                >
                  {item.isCorrect ? (
                    <Check className="h-6 w-6" aria-hidden="true" />
                  ) : (
                    item.option
                  )}
                </span>
                <div className="min-w-0">
                  {item.isCorrect && (
                    <p className="text-xs font-semibold tracking-wide text-emerald-300">
                      Correct answer &middot; Option {item.option}
                    </p>
                  )}
                  <span className="block truncate font-display text-xl font-bold sm:text-2xl">
                    {item.text}
                  </span>
                </div>
              </div>

              <span
                className={[
                  'shrink-0 font-display text-lg font-bold tabular-nums sm:text-xl',
                  item.isCorrect ? 'text-emerald-300' : 'text-red-300/90',
                ].join(' ')}
              >
                {item.count} {item.count === 1 ? 'pick' : 'picks'}
              </span>
            </motion.div>
          ))}
        </section>
      ) : (
        <section className="rounded-2xl border-2 border-emerald-400/75 bg-emerald-500/18 px-8 py-6 shadow-[0_0_36px_-6px_rgba(16,185,129,0.5)]">
          <p className="text-sm font-semibold text-emerald-300">
            Correct answer
          </p>
          <div className="mt-2.5 flex items-center gap-5">
            {breakdown.correct_option && (
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 font-display text-3xl font-bold text-slate-950">
                {breakdown.correct_option}
              </span>
            )}
            <h1 className="font-display text-[clamp(1.75rem,3.4vw,3rem)] font-bold leading-tight text-white">
              {breakdown.correct_option_text ||
                (breakdown.correct_option
                  ? `Option ${breakdown.correct_option}`
                  : '—')}
            </h1>
          </div>
        </section>
      )}

      {/* Game Mode compact player chips (<= 40 players) — hidden when > 40 players */}
      {isGameMode ? (
        !hideIndividualChipsInGame &&
        (breakdown.answeredRows.length > 0 ||
          breakdown.noAnswerRows.length > 0) && (
          <section
            aria-label="Player results"
            data-testid="projector-game-reveal-chips"
            className="flex flex-wrap gap-2.5 pt-1"
          >
            {breakdown.answeredRows.map((row, idx) => (
              <motion.div
                key={row.participant_id}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{
                  delay: Math.min(idx * 0.025, 0.55),
                  duration: 0.2,
                  ease: [0.16, 1, 0.3, 1],
                }}
                data-testid={
                  row.is_correct ? 'reveal-chip-correct' : 'reveal-chip-wrong'
                }
                className={[
                  'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold',
                  row.is_correct
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                    : 'border-red-400/45 bg-red-500/15 text-red-100',
                ].join(' ')}
              >
                <span
                  aria-label={row.is_correct ? 'Correct' : 'Wrong'}
                  className={[
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md',
                    row.is_correct
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-red-500 text-white',
                  ].join(' ')}
                >
                  {row.is_correct ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <span className="max-w-[14rem] truncate text-white">
                  {row.name}
                </span>
              </motion.div>
            ))}

            {breakdown.noAnswerRows.map((row) => (
              <div
                key={row.participant_id}
                data-testid="reveal-chip-no-answer"
                className="inline-flex items-center gap-2 rounded-xl border border-border-subtle bg-surface/85 px-3.5 py-2 text-base font-medium text-ink-secondary"
              >
                <span
                  aria-label="No answer"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-canvas text-ink-muted"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="max-w-[14rem] truncate">{row.name}</span>
              </div>
            ))}
          </section>
        )
      ) : (
        /* Team Mode rows (unchanged) */
        <section className="space-y-5">
          {breakdown.answeredRows.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {breakdown.answeredRows.map((row, idx) => (
                <motion.div
                  key={row.participant_id}
                  initial={{ opacity: 0, x: -18 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    delay: Math.min(idx * 0.055, 0.9),
                    duration: 0.25,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  data-testid={
                    row.is_correct ? 'reveal-row-correct' : 'reveal-row-wrong'
                  }
                  className={[
                    'flex items-center justify-between gap-4 rounded-2xl border px-5 py-4',
                    row.is_correct
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100'
                      : 'border-red-400/40 bg-red-500/15 text-red-100',
                  ].join(' ')}
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-white">
                      {row.name}
                    </p>
                    <p className="truncate text-sm text-white/75">
                      {row.faculty_name}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="font-display text-xl font-bold tabular-nums">
                      {row.chosen_option}
                    </span>
                    <span
                      aria-label={row.is_correct ? 'Correct' : 'Wrong'}
                      className={[
                        'flex h-8 w-8 items-center justify-center rounded-lg',
                        row.is_correct
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-red-500 text-white',
                      ].join(' ')}
                    >
                      {row.is_correct ? (
                        <Check className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <X className="h-5 w-5" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                </motion.div>
              ))}
            </div>
          )}

          {/* Separate grey group for No answer */}
          {breakdown.noAnswerRows.length > 0 && (
            <div
              data-testid="reveal-no-answer-group"
              className="arena-card p-5 sm:p-6"
            >
              <h2 className="font-display text-base font-semibold text-ink-secondary tabular-nums">
                No answer ({breakdown.noAnswerRows.length})
              </h2>
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {breakdown.noAnswerRows.map((row) => (
                  <div
                    key={row.participant_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/70 px-4 py-3 text-ink-secondary"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-ink-primary">
                        {row.name}
                      </p>
                      <p className="truncate text-xs text-ink-muted">
                        {row.faculty_name}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium text-ink-muted">
                      —
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
