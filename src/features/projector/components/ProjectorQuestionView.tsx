import React, { useMemo } from 'react';
import { CircularTimer } from '../../../components';
import { OPTION_THEMES } from '../../../lib/optionColors';
import { OPTION_LETTERS, type RoundQuestionItem } from '../../../lib/types';

export interface ProjectorQuestionViewProps {
  question: RoundQuestionItem;
  questionNumber: number;
  totalQuestions: number;
  remainingMs: number;
  isPaused: boolean;
  isClosed: boolean;
  answeredCount: number;
  totalParticipants: number;
}

export const ProjectorQuestionView: React.FC<ProjectorQuestionViewProps> = ({
  question,
  questionNumber,
  totalQuestions,
  remainingMs,
  isPaused,
  isClosed,
  answeredCount,
  totalParticipants,
}) => {
  const answeredRatio = useMemo(() => {
    if (totalParticipants <= 0) return 0;
    return Math.min(1, Math.max(0, answeredCount / totalParticipants));
  }, [answeredCount, totalParticipants]);

  return (
    <div
      data-testid={
        isClosed ? 'projector-closed-view' : 'projector-question-view'
      }
      className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-between gap-7 py-4 lg:gap-9"
    >
      {/* Top stage strip: question progress, slim answered progress bar, giant circular timer */}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="text-lg font-medium text-ink-secondary sm:text-xl">
            {question.round_name}
          </p>
          <p className="font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
            Question {questionNumber} of {totalQuestions}
          </p>
        </div>

        <div className="flex items-center gap-8">
          {!isClosed && (
            <div className="min-w-[14rem] space-y-2 text-right">
              <p
                data-testid="projector-answered-counter"
                className="font-display text-xl font-bold text-ink-primary tabular-nums sm:text-2xl"
              >
                {answeredCount} of {totalParticipants} answered
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                <div
                  className="h-full origin-left rounded-full bg-accent transition-transform duration-300"
                  style={{ transform: `scaleX(${answeredRatio})` }}
                />
              </div>
            </div>
          )}

          {isClosed ? (
            <div
              data-testid="projector-times-up-banner"
              className="rounded-2xl border border-red-400/40 bg-danger-subtle px-8 py-4 font-display text-4xl font-bold tracking-tight text-red-300 sm:text-5xl"
            >
              TIME&apos;S UP
            </div>
          ) : (
            <div className="flex items-center gap-4">
              {isPaused && (
                <span
                  data-testid="projector-paused-label"
                  className="font-display text-2xl font-bold text-amber-300 sm:text-3xl"
                >
                  Paused
                </span>
              )}
              <div data-testid="projector-countdown">
                <CircularTimer
                  remainingMs={remainingMs}
                  totalSeconds={question.time_limit_seconds}
                  isPaused={isPaused}
                  isClosed={isClosed}
                  size="xl"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Giant Question Prompt */}
      <div className="arena-card p-8 sm:p-12">
        <h1 className="font-display text-[clamp(2rem,3.8vw,3.75rem)] font-bold leading-[1.16] tracking-tight text-white">
          {question.text}
        </h1>
      </div>

      {/* Four Big Colour-Coded Option Tiles (A blue, B amber, C violet, D pink) */}
      <div className="grid gap-5 sm:grid-cols-2 lg:gap-6">
        {OPTION_LETTERS.map((letter) => {
          const theme = OPTION_THEMES[letter];
          return (
            <div
              key={letter}
              className={`flex items-center gap-5 rounded-2xl border-2 p-6 shadow-[var(--shadow-card)] sm:p-7 ${theme.bg} ${theme.border}`}
            >
              <span
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-display text-2xl font-bold sm:h-16 sm:w-16 sm:text-3xl ${theme.badge}`}
              >
                {letter}
              </span>
              <span className="text-2xl font-semibold leading-snug text-white sm:text-3xl">
                {question.options[letter]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
