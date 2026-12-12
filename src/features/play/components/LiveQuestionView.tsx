import React, { useEffect, useMemo } from 'react';
import { Check, Clock, Lock } from 'lucide-react';
import { Button } from '../../../components';
import { formatCountdownSeconds } from '../../../lib/liveQuizLogic';
import { OPTION_LETTERS, type LiveQuestionData, type OptionLetter } from '../../../lib/types';

export interface LiveQuestionViewProps {
  question: LiveQuestionData;
  remainingMs: number;
  hasTimer?: boolean;
  isPaused: boolean;
  isQuestionClosed: boolean;
  selectedOption: OptionLetter | null;
  lockedAnswer: OptionLetter | null;
  tooLate: boolean;
  submitting: boolean;
  submitError: string | null;
  onSelectOption: (option: OptionLetter) => void;
  onLockAnswer: () => void;
}

export const LiveQuestionView: React.FC<LiveQuestionViewProps> = ({
  question,
  remainingMs,
  hasTimer = true,
  isPaused,
  isQuestionClosed,
  selectedOption,
  lockedAnswer,
  tooLate,
  submitting,
  submitError,
  onSelectOption,
  onLockAnswer,
}) => {
  const timeExpired =
    !isPaused && (isQuestionClosed || (hasTimer && remainingMs <= 0));
  const isLocked = lockedAnswer !== null;
  const interactionDisabled = isLocked || tooLate || timeExpired || isPaused || submitting;

  const progressRatio = useMemo(() => {
    const totalMs = Math.max(1000, question.time_limit_seconds * 1000);
    return Math.min(1, Math.max(0, remainingMs / totalMs));
  }, [remainingMs, question.time_limit_seconds]);

  const urgent = !isPaused && remainingMs > 0 && remainingMs <= 5000;

  // Keyboard shortcuts: A, B, C, D select an option; Enter locks the selected answer
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (interactionDisabled) return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const key = event.key.toUpperCase();
      if (key === 'A' || key === 'B' || key === 'C' || key === 'D') {
        event.preventDefault();
        onSelectOption(key);
        return;
      }

      if (event.key === 'Enter' && selectedOption) {
        event.preventDefault();
        onLockAnswer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactionDisabled, selectedOption, onSelectOption, onLockAnswer]);

  const displayOption = lockedAnswer ?? selectedOption;

  return (
    <section className="mx-auto w-full max-w-4xl space-y-8">
      {/* Top meta row + big countdown */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink-secondary">
          <span>{question.round_name}</span>
          <span aria-hidden="true">&middot;</span>
          <span className="text-ink-primary tabular-nums">
            Question {question.question_number} of {question.total_questions}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {isPaused && (
            <span className="text-sm font-semibold text-amber-300">Paused</span>
          )}
          <div
            data-testid="participant-countdown"
            className={[
              'flex items-center gap-2 rounded-xl bg-surface px-4 py-2 text-3xl font-bold tabular-nums sm:text-4xl',
              urgent
                ? 'text-red-400'
                : isPaused
                  ? 'text-amber-300'
                  : 'text-ink-primary',
            ].join(' ')}
          >
            <Clock className="h-6 w-6 opacity-75" aria-hidden="true" />
            <span>{formatCountdownSeconds(remainingMs)}s</span>
          </div>
        </div>
      </div>

      {/* Subtle countdown bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
        <div
          className={[
            'h-full rounded-full transition-transform duration-150 origin-left',
            urgent ? 'bg-red-500' : isPaused ? 'bg-amber-400' : 'bg-accent',
          ].join(' ')}
          style={{ transform: `scaleX(${progressRatio})` }}
        />
      </div>

      {/* Question text */}
      <div className="rounded-2xl bg-surface p-7 sm:p-10">
        <h1 className="text-2xl font-bold leading-snug text-white sm:text-4xl sm:leading-tight">
          {question.text}
        </h1>
      </div>

      {/* Status banners (permanently locked / too late / time's up) */}
      {isLocked && (
        <div
          role="status"
          data-testid="answer-submitted-banner"
          className="flex items-center justify-center gap-3 rounded-2xl bg-success-subtle px-6 py-5 text-center text-xl font-bold text-emerald-300"
        >
          <Check className="h-6 w-6 shrink-0" aria-hidden="true" />
          <span>ANSWER SUBMITTED ✓</span>
        </div>
      )}

      {!isLocked && tooLate && (
        <div
          role="alert"
          data-testid="too-late-banner"
          className="rounded-2xl bg-danger-subtle px-6 py-5 text-center text-xl font-bold text-red-300"
        >
          Too late
        </div>
      )}

      {isPaused && (
        <div
          role="status"
          data-testid="participant-paused-banner"
          className="rounded-2xl bg-warning-subtle px-6 py-4 text-center text-xl font-bold text-amber-300"
        >
          Paused
        </div>
      )}

      {!isLocked && !tooLate && timeExpired && (
        <div
          role="status"
          data-testid="times-up-banner"
          className="rounded-2xl bg-warning-subtle px-6 py-5 text-center text-2xl font-bold text-amber-300"
        >
          TIME&apos;S UP
        </div>
      )}

      {/* Four big answer buttons A–D */}
      <div className="grid gap-4 sm:grid-cols-2">
        {OPTION_LETTERS.map((letter) => {
          const isPicked = displayOption === letter;
          const isSubmittedPick = lockedAnswer === letter;

          return (
            <button
              key={letter}
              type="button"
              disabled={interactionDisabled}
              aria-pressed={isPicked}
              data-testid={`option-button-${letter}`}
              onClick={() => onSelectOption(letter)}
              className={[
                'flex min-h-[5.5rem] items-center gap-4 rounded-2xl border p-5 text-left transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                isSubmittedPick
                  ? 'border-emerald-400/70 bg-success-subtle text-white'
                  : isPicked
                    ? 'border-accent bg-accent-subtle text-white'
                    : 'border-border-subtle bg-surface text-ink-primary',
                interactionDisabled
                  ? 'cursor-not-allowed opacity-80'
                  : 'cursor-pointer hover:bg-surface-elevated',
              ].join(' ')}
            >
              <span
                className={[
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-xl font-bold',
                  isSubmittedPick
                    ? 'bg-emerald-500 text-slate-950'
                    : isPicked
                      ? 'bg-accent text-white'
                      : 'bg-canvas text-ink-secondary',
                ].join(' ')}
              >
                {letter}
              </span>
              <span className="text-lg font-medium leading-snug sm:text-xl">
                {question.options[letter]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Lock my answer action */}
      {!isLocked && !tooLate && !timeExpired && (
        <div className="space-y-2 pt-2">
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            disabled={!selectedOption || interactionDisabled}
            leftIcon={<Lock className="h-5 w-5" />}
            onClick={onLockAnswer}
            className="h-14 text-lg"
          >
            {submitting ? 'Submitting...' : 'Lock my answer'}
          </Button>

          <p className="text-center text-xs text-ink-muted">
            Tip: Press A, B, C, or D on your keyboard to pick, then Enter to
            lock in.
          </p>

          {submitError && (
            <p role="alert" className="text-center text-sm text-red-300">
              {submitError}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
