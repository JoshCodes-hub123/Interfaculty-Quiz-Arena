import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { formatCountdownSeconds } from '../../../lib/liveQuizLogic';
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
  const progressRatio = useMemo(() => {
    if (isClosed) return 0;
    const totalMs = Math.max(1000, question.time_limit_seconds * 1000);
    return Math.min(1, Math.max(0, remainingMs / totalMs));
  }, [isClosed, remainingMs, question.time_limit_seconds]);

  const urgent = !isClosed && !isPaused && remainingMs > 0 && remainingMs <= 5000;

  return (
    <div
      data-testid={
        isClosed ? 'projector-closed-view' : 'projector-question-view'
      }
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-between gap-8 py-4"
    >
      {/* Top row: Round + Question X of Y + Giant countdown or TIME'S UP */}
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1">
          <p className="text-lg font-medium text-ink-secondary sm:text-xl">
            {question.round_name}
          </p>
          <p className="text-2xl font-bold text-white tabular-nums sm:text-3xl">
            Question {questionNumber} of {totalQuestions}
          </p>
        </div>

        <div className="flex items-center gap-6">
          {!isClosed && (
            <div className="text-right">
              <p className="text-sm font-medium text-ink-muted">Responses</p>
              <p
                data-testid="projector-answered-counter"
                className="text-2xl font-bold text-ink-primary tabular-nums sm:text-3xl"
              >
                {answeredCount} of {totalParticipants} answered
              </p>
            </div>
          )}

          {isClosed ? (
            <div
              data-testid="projector-times-up-banner"
              className="rounded-2xl bg-danger-subtle px-8 py-4 text-4xl font-bold tracking-tight text-red-300 sm:text-5xl"
            >
              TIME&apos;S UP
            </div>
          ) : (
            <div className="flex items-center gap-4">
              {isPaused && (
                <span
                  data-testid="projector-paused-label"
                  className="text-2xl font-bold text-amber-300 sm:text-3xl"
                >
                  Paused
                </span>
              )}
              <motion.div
                key={Math.ceil(remainingMs / 1000)}
                initial={urgent ? { scale: 1.08 } : false}
                animate={{ scale: 1 }}
                transition={{ duration: 0.16 }}
                data-testid="projector-countdown"
                className={[
                  'flex min-w-[9.5rem] items-center justify-center rounded-2xl bg-surface px-7 py-4 text-6xl font-bold tabular-nums sm:text-7xl',
                  urgent
                    ? 'text-red-400'
                    : isPaused
                      ? 'text-amber-300'
                      : 'text-white',
                ].join(' ')}
              >
                {formatCountdownSeconds(remainingMs)}
              </motion.div>
            </div>
          )}
        </div>
      </div>

      {/* Animated countdown progress bar */}
      <div className="h-3 w-full overflow-hidden rounded-full bg-surface">
        <div
          className={[
            'h-full rounded-full origin-left transition-transform duration-150',
            isClosed || urgent
              ? 'bg-red-500'
              : isPaused
                ? 'bg-amber-400'
                : 'bg-accent',
          ].join(' ')}
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {/* Giant Question Text */}
      <div className="rounded-3xl bg-surface p-8 sm:p-12">
        <h1 className="text-[clamp(2rem,4vw,3.5rem)] font-bold leading-[1.18] text-white">
          {question.text}
        </h1>
      </div>

      {/* Four High-Contrast Options A to D */}
      <div className="grid gap-5 sm:grid-cols-2">
        {OPTION_LETTERS.map((letter) => (
          <div
            key={letter}
            className="flex items-center gap-5 rounded-2xl border border-border-strong bg-surface/95 p-6 sm:p-7"
          >
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-canvas text-2xl font-bold text-accent sm:h-16 sm:w-16 sm:text-3xl">
              {letter}
            </span>
            <span className="text-2xl font-semibold leading-snug text-white sm:text-3xl">
              {question.options[letter]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
