import React from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import type { OptionStatItem } from '../../../lib/types';

export interface ProjectorStatsViewProps {
  questionText: string;
  questionNumber: number;
  totalQuestions: number;
  items: OptionStatItem[];
  totalResponses: number;
}

export const ProjectorStatsView: React.FC<ProjectorStatsViewProps> = ({
  questionText,
  questionNumber,
  totalQuestions,
  items,
  totalResponses,
}) => {
  return (
    <div
      data-testid="projector-stats-view"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-10 py-4"
    >
      <div className="space-y-2">
        <p className="text-lg font-medium text-ink-secondary tabular-nums">
          Question {questionNumber} of {totalQuestions} &middot; {totalResponses}{' '}
          {totalResponses === 1 ? 'answer' : 'answers'}
        </p>
        <h1 className="text-3xl font-bold leading-snug text-white sm:text-4xl">
          {questionText}
        </h1>
      </div>

      <div className="space-y-5">
        {items.map((item) => {
          const ratio = Math.min(1, Math.max(0, item.percentage / 100));
          return (
            <div
              key={item.option}
              data-testid={`stats-bar-${item.option}`}
              className={[
                'rounded-2xl border p-5 sm:p-6',
                item.isCorrect
                  ? 'border-emerald-400/60 bg-success-subtle'
                  : 'border-border-subtle bg-surface',
              ].join(' ')}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-4">
                  <span
                    className={[
                      'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl font-bold',
                      item.isCorrect
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-canvas text-ink-primary',
                    ].join(' ')}
                  >
                    {item.option}
                  </span>
                  <span className="truncate text-xl font-semibold text-white sm:text-2xl">
                    {item.text}
                  </span>
                  {item.isCorrect && (
                    <span className="inline-flex items-center gap-1 text-base font-bold text-emerald-300 shrink-0">
                      <Check className="h-5 w-5" aria-hidden="true" />
                      <span>Correct</span>
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-4 shrink-0 tabular-nums">
                  <span className="text-xl font-medium text-ink-secondary">
                    {item.count}
                  </span>
                  <span className="w-20 text-right text-3xl font-bold text-white">
                    {item.percentage}%
                  </span>
                </div>
              </div>

              <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-canvas">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.max(ratio, item.count > 0 ? 0.02 : 0) }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className={[
                    'h-full w-full origin-left rounded-full',
                    item.isCorrect ? 'bg-emerald-400' : 'bg-accent',
                  ].join(' ')}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
