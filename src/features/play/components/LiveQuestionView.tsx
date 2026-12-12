import React, { useEffect } from 'react';
import { Check, CheckCircle2, Clock, Lock, Pause } from 'lucide-react';
import { Button, CircularTimer } from '../../../components';
import { OPTION_THEMES } from '../../../lib/optionColors';
import {
  OPTION_LETTERS,
  type LiveQuestionData,
  type OptionLetter,
} from '../../../lib/types';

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
  const interactionDisabled =
    isLocked || tooLate || timeExpired || isPaused || submitting;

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

  // Calm full-screen ANSWER SUBMITTED state once locked in
  if (isLocked && lockedAnswer) {
    const pickedTheme = OPTION_THEMES[lockedAnswer];
    return (
      <section
        role="status"
        data-testid="answer-submitted-banner"
        className="mx-auto flex w-full max-w-lg flex-col items-center justify-center rounded-2xl border border-accent/25 bg-surface px-6 py-12 text-center shadow-[var(--shadow-card)] sm:px-10 sm:py-16"
      >
        <div className="relative flex h-20 w-20 items-center justify-center">
          <span
            aria-hidden="true"
            className="animate-soft-ring absolute inset-0 rounded-full border border-accent/40"
          />
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
          </div>
        </div>

        <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          ANSWER SUBMITTED ✓
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
          Your answer is locked in. Watch the big screen for the reveal.
        </p>

        <div
          className={`mt-7 flex w-full items-center gap-3.5 rounded-2xl border px-4 py-4 text-left ${pickedTheme.border} ${pickedTheme.bg}`}
        >
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-lg font-bold ${pickedTheme.badge}`}
          >
            {lockedAnswer}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-muted">Your answer</p>
            <p className="mt-0.5 text-base font-semibold leading-snug text-white break-words">
              {question.options[lockedAnswer]}
            </p>
          </div>
        </div>

        {hasTimer && !isQuestionClosed && (
          <div className="mt-7 flex flex-col items-center gap-2">
            <div data-testid="participant-countdown">
              <CircularTimer
                remainingMs={remainingMs}
                totalSeconds={question.time_limit_seconds}
                isPaused={isPaused}
                isClosed={isQuestionClosed}
                size="sm"
                showUnit
              />
            </div>
            <p className="text-xs text-ink-muted">
              {isPaused ? 'Timer paused' : 'Waiting for time to finish'}
            </p>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-2xl space-y-5 sm:space-y-6">
      {/* Top bar: question number + circular countdown ring */}
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-ink-muted">
            {question.round_name}
          </p>
          <p className="mt-0.5 font-display text-base font-semibold text-ink-primary tabular-nums sm:text-lg">
            Question {question.question_number} of {question.total_questions}
          </p>
        </div>

        <div
          data-testid="participant-countdown"
          className="shrink-0"
        >
          <CircularTimer
            remainingMs={isQuestionClosed ? 0 : remainingMs}
            totalSeconds={question.time_limit_seconds}
            isPaused={isPaused}
            isClosed={isQuestionClosed}
            size="md"
            showUnit
          />
        </div>
      </div>

      {/* Question text card */}
      <div className="arena-card p-5 sm:p-8">
        <h1 className="font-display text-xl font-bold leading-snug text-white sm:text-3xl sm:leading-tight break-words">
          {question.text}
        </h1>
      </div>

      {/* Status banners (too late / paused / time's up) */}
      {tooLate && (
        <div
          role="alert"
          data-testid="too-late-banner"
          className="flex items-center justify-center gap-2.5 rounded-2xl border border-red-400/30 bg-danger-subtle px-5 py-4 text-center font-display text-lg font-bold text-red-200"
        >
          <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Too late — time ended</span>
        </div>
      )}

      {isPaused && (
        <div
          role="status"
          data-testid="participant-paused-banner"
          className="flex items-center justify-center gap-2.5 rounded-2xl border border-amber-400/30 bg-warning-subtle px-5 py-4 text-center font-display text-lg font-bold text-amber-200"
        >
          <Pause className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Paused</span>
        </div>
      )}

      {!tooLate && timeExpired && (
        <div
          role="status"
          data-testid="times-up-banner"
          className="flex items-center justify-center gap-2.5 rounded-2xl border border-amber-400/30 bg-warning-subtle px-5 py-4 text-center font-display text-xl font-bold text-amber-200"
        >
          <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>TIME&apos;S UP</span>
        </div>
      )}

      {/* Four full-width colour-coded answer buttons (A blue, B amber, C violet, D pink) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {OPTION_LETTERS.map((letter) => {
          const isPicked = selectedOption === letter;
          const theme = OPTION_THEMES[letter];

          return (
            <button
              key={letter}
              type="button"
              disabled={interactionDisabled}
              aria-pressed={isPicked}
              data-testid={`option-button-${letter}`}
              onClick={() => onSelectOption(letter)}
              className={[
                'flex min-h-[64px] w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                isPicked
                  ? `${theme.bgSelected} ${theme.borderSelected} ring-2 ${theme.ring} text-white shadow-lg`
                  : `${theme.bg} ${theme.border} text-ink-primary`,
                interactionDisabled
                  ? 'cursor-not-allowed opacity-65'
                  : 'cursor-pointer active:scale-[0.99] hover:brightness-110',
              ].join(' ')}
            >
              <span
                className={[
                  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-lg font-bold transition-transform duration-200',
                  theme.badge,
                  isPicked ? 'scale-105' : '',
                ].join(' ')}
              >
                {letter}
              </span>
              <span className="flex-1 text-base font-semibold leading-snug text-white sm:text-lg break-words">
                {question.options[letter]}
              </span>
              {isPicked && (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Lock my answer action — thumb-friendly 56px+ */}
      {!tooLate && !timeExpired && (
        <div className="space-y-2.5 pt-1">
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
            disabled={!selectedOption || interactionDisabled}
            leftIcon={<Lock className="h-5 w-5" />}
            onClick={onLockAnswer}
            className="min-h-[56px] text-lg font-semibold"
          >
            {submitting
              ? 'Submitting...'
              : selectedOption
                ? `Lock answer ${selectedOption}`
                : 'Tap an option above'}
          </Button>

          {submitError && (
            <p
              role="alert"
              className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-center text-sm text-red-200"
            >
              {submitError}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
