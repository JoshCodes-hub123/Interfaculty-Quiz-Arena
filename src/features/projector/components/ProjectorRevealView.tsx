import React from 'react';
import { Check, X } from 'lucide-react';
import type { OptionStatItem, RevealBreakdown } from '../../../lib/types';

export interface ProjectorRevealViewProps {
  questionText: string;
  questionNumber: number;
  totalQuestions: number;
  breakdown: RevealBreakdown;
  optionStats: OptionStatItem[];
}

export const ProjectorRevealView: React.FC<ProjectorRevealViewProps> = ({
  questionText,
  questionNumber,
  totalQuestions,
  breakdown,
  optionStats,
}) => {
  return (
    <div
      data-testid="projector-reveal-view"
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 py-4"
    >
      {/* Top totals bar */}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div>
          <p className="text-lg font-medium text-ink-secondary tabular-nums">
            Question {questionNumber} of {totalQuestions}
          </p>
          <p className="mt-1 max-w-3xl text-xl font-medium text-ink-primary line-clamp-2">
            {questionText}
          </p>
        </div>

        <div
          data-testid="projector-reveal-totals"
          className="flex flex-wrap items-center gap-8 text-right tabular-nums"
        >
          <div>
            <p className="text-sm font-medium text-ink-muted">Correct</p>
            <p className="text-3xl font-bold text-emerald-400 sm:text-4xl">
              {breakdown.correctCount}
            </p>
          </div>
          <div>
            <p className="text-sm font-medium text-ink-muted">Wrong</p>
            <p className="text-3xl font-bold text-red-400 sm:text-4xl">
              {breakdown.wrongCount}
            </p>
          </div>
          <div>
            <p className="text-sm font-medium text-ink-muted">No answer</p>
            <p className="text-3xl font-bold text-ink-secondary sm:text-4xl">
              {breakdown.noAnswerCount}
            </p>
          </div>
        </div>
      </div>

      {/* Correct answer very large & highlighted green */}
      <section className="rounded-3xl border-2 border-emerald-400/70 bg-success-subtle px-8 py-6 sm:px-10 sm:py-7">
        <p className="text-base font-semibold text-emerald-300 sm:text-lg">
          Correct answer
        </p>
        <div className="mt-2.5 flex items-center gap-5">
          {breakdown.correct_option && (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-3xl font-bold text-slate-950 sm:h-18 sm:w-18 sm:text-4xl">
              {breakdown.correct_option}
            </span>
          )}
          <h1 className="text-[clamp(1.85rem,3.6vw,3.25rem)] font-bold leading-tight text-white">
            {breakdown.correct_option_text ||
              (breakdown.correct_option
                ? `Option ${breakdown.correct_option}`
                : '—')}
          </h1>
        </div>
      </section>

      {/* Four big option tiles: correct green, others red & dimmed, each with pick count */}
      {optionStats.length > 0 && (
        <section
          aria-label="Answer choices breakdown"
          data-testid="projector-reveal-option-tiles"
          className="grid gap-3.5 sm:grid-cols-2"
        >
          {optionStats.map((item) => (
            <div
              key={item.option}
              data-testid={
                item.isCorrect
                  ? `reveal-tile-correct-${item.option}`
                  : `reveal-tile-wrong-${item.option}`
              }
              className={[
                'flex items-center justify-between gap-4 rounded-2xl border-2 px-5 py-4 transition-opacity',
                item.isCorrect
                  ? 'border-emerald-400 bg-emerald-500/20 text-white'
                  : 'border-red-500/35 bg-red-500/10 text-red-100 opacity-65',
              ].join(' ')}
            >
              <div className="flex min-w-0 items-center gap-4">
                <span
                  className={[
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-bold',
                    item.isCorrect
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-red-500/30 text-red-200',
                  ].join(' ')}
                >
                  {item.option}
                </span>
                <span className="truncate text-lg font-semibold sm:text-xl">
                  {item.text}
                </span>
              </div>

              <span
                className={[
                  'shrink-0 text-base font-bold tabular-nums sm:text-lg',
                  item.isCorrect ? 'text-emerald-300' : 'text-red-300',
                ].join(' ')}
              >
                {item.count} {item.count === 1 ? 'pick' : 'picks'}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Participant breakdown: green border + tick for correct, red border + cross for wrong */}
      <section className="space-y-4">
        {breakdown.answeredRows.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {breakdown.answeredRows.map((row) => (
              <div
                key={row.participant_id}
                data-testid={
                  row.is_correct ? 'reveal-row-correct' : 'reveal-row-wrong'
                }
                className={[
                  'flex items-center justify-between gap-4 rounded-2xl border px-5 py-4',
                  row.is_correct
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-100'
                    : 'border-red-500/40 bg-red-500/15 text-red-100',
                ].join(' ')}
              >
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold text-white">
                    {row.name}
                  </p>
                  <p className="truncate text-sm text-white/75">
                    {row.faculty_name}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-xl font-bold tabular-nums">
                    {row.chosen_option}
                  </span>
                  <span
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
              </div>
            ))}
          </div>
        )}

        {/* Separate grey group for No answer */}
        {breakdown.noAnswerRows.length > 0 && (
          <div
            data-testid="reveal-no-answer-group"
            className="rounded-2xl bg-surface/80 p-5 sm:p-6"
          >
            <h2 className="text-base font-semibold text-ink-secondary">
              No answer ({breakdown.noAnswerRows.length})
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {breakdown.noAnswerRows.map((row) => (
                <div
                  key={row.participant_id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3 text-ink-secondary"
                >
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-ink-primary">
                      {row.name}
                    </p>
                    <p className="truncate text-xs text-ink-muted">
                      {row.faculty_name}
                    </p>
                  </div>
                  <span className="text-sm font-medium text-ink-muted shrink-0">
                    —
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
