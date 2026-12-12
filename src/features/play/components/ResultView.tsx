import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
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
    <section className="mx-auto w-full max-w-2xl space-y-6 rounded-2xl bg-surface p-8 text-center sm:p-12">
      {result.is_correct ? (
        <div
          data-testid="participant-result-banner"
          className="space-y-4"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-success-subtle text-emerald-400">
            <CheckCircle2 className="h-9 w-9" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold text-emerald-400 sm:text-5xl tabular-nums">
            Correct ✓ +{result.marks_awarded} {marksWord}
          </h1>
        </div>
      ) : (
        <div
          data-testid="participant-result-banner"
          className="space-y-4"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-danger-subtle text-red-400">
            <XCircle className="h-9 w-9" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold text-red-400 sm:text-5xl">
            Wrong ✗
          </h1>
        </div>
      )}

      <div className="grid gap-4 pt-4 text-left sm:grid-cols-2">
        <div className="rounded-xl bg-canvas p-5">
          <p className="text-xs font-medium text-ink-muted">Correct answer</p>
          <p className="mt-2 text-lg font-semibold text-emerald-300">
            {result.correct_option
              ? correctText
                ? `${result.correct_option}) ${correctText}`
                : `Option ${result.correct_option}`
              : '—'}
          </p>
        </div>

        <div className="rounded-xl bg-canvas p-5">
          <p className="text-xs font-medium text-ink-muted">Your pick</p>
          <p
            className={[
              'mt-2 text-lg font-semibold',
              result.my_answer
                ? result.is_correct
                  ? 'text-emerald-300'
                  : 'text-red-300'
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
    </section>
  );
};
