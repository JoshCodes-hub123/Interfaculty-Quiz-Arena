import React from 'react';
import { Check, CheckCircle2, Minus, X, XCircle } from 'lucide-react';
import type { ParticipantResultData } from '../../../lib/types';

export interface ResultViewProps {
  result: ParticipantResultData;
  fallbackOptions?: Record<'A' | 'B' | 'C' | 'D', string> | null;
}

export const ResultView: React.FC<ResultViewProps> = ({
  result,
  fallbackOptions,
}) => {
  const marksWord = result.marks_awarded === 1 ? 'mark' : 'marks';
  const correctText =
    result.correct_option_text ||
    (result.correct_option && fallbackOptions
      ? fallbackOptions[result.correct_option]
      : '');
  const myAnswerText =
    result.my_answer_text ||
    (result.my_answer && fallbackOptions
      ? fallbackOptions[result.my_answer]
      : '');

  return (
    <section
      className={[
        'mx-auto flex w-full max-w-xl flex-col justify-center rounded-2xl border p-6 text-center shadow-[var(--shadow-card)] sm:p-10',
        result.is_correct
          ? 'border-emerald-400/40 bg-gradient-to-b from-emerald-500/20 via-emerald-950/35 to-surface'
          : 'border-red-400/40 bg-gradient-to-b from-red-500/20 via-red-950/35 to-surface',
      ].join(' ')}
    >
      {result.is_correct ? (
        <div
          data-testid="participant-result-banner"
          className="space-y-4 py-3"
        >
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/25 text-emerald-300 ring-2 ring-emerald-400/50">
            <CheckCircle2 className="h-11 w-11" aria-hidden="true" />
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-emerald-300 sm:text-5xl tabular-nums">
            Correct ✓ +{result.marks_awarded} {marksWord}
          </h1>
          <p className="text-sm text-emerald-100/80 sm:text-base">
            Well done! Your marks have been added.
          </p>
        </div>
      ) : (
        <div
          data-testid="participant-result-banner"
          className="space-y-4 py-3"
        >
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-red-500/25 text-red-300 ring-2 ring-red-400/50">
            <XCircle className="h-11 w-11" aria-hidden="true" />
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-red-300 sm:text-5xl">
            Wrong ✗
          </h1>
          <p className="text-sm text-red-100/80 sm:text-base">
            {result.my_answer
              ? 'Not this one — get ready for the next question.'
              : 'No answer was submitted in time.'}
          </p>
        </div>
      )}

      {/* Always clearly show the correct option and the participant's pick */}
      <div className="mt-6 space-y-3 text-left">
        <div className="flex items-start gap-3.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <Check className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-emerald-200/80">
              Correct answer
            </p>
            <p className="mt-1 text-base font-semibold leading-snug text-white break-words sm:text-lg">
              {result.correct_option
                ? correctText
                  ? `${result.correct_option}) ${correctText}`
                  : `Option ${result.correct_option}`
                : '—'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3.5 rounded-xl border border-border-subtle bg-canvas/75 p-4">
          <span
            className={[
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
              result.my_answer
                ? result.is_correct
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-red-500/20 text-red-300'
                : 'bg-surface-elevated text-ink-muted',
            ].join(' ')}
          >
            {result.my_answer ? (
              result.is_correct ? (
                <Check className="h-5 w-5" aria-hidden="true" />
              ) : (
                <X className="h-5 w-5" aria-hidden="true" />
              )
            ) : (
              <Minus className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-muted">Your pick</p>
            <p
              className={[
                'mt-1 text-base font-semibold leading-snug break-words sm:text-lg',
                result.my_answer
                  ? result.is_correct
                    ? 'text-emerald-200'
                    : 'text-red-200'
                  : 'text-ink-secondary',
              ].join(' ')}
            >
              {result.my_answer
                ? myAnswerText
                  ? `${result.my_answer}) ${myAnswerText}`
                  : `Option ${result.my_answer}`
                : 'No answer'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
