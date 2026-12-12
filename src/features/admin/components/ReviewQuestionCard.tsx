import React from 'react';
import { AlertTriangle, Check, CopyCheck, Trash2 } from 'lucide-react';
import { OPTION_THEMES } from '../../../lib/optionColors';
import {
  clampQuestionMarks,
  clampQuestionSeconds,
  combineNotes,
} from '../../../lib/questionBulkUtils';
import type { DraftValidation } from '../../../lib/questionParser';
import { OPTION_LETTERS, type DraftQuestion } from '../../../lib/types';

export interface ReviewQuestionCardProps {
  draft: DraftQuestion;
  displayNumber: number;
  validation: DraftValidation;
  isDuplicate: boolean;
  selected: boolean;
  onToggleSelect: (tempId: string) => void;
  onUpdate: (
    tempId: string,
    updater: (draft: DraftQuestion) => DraftQuestion,
  ) => void;
  onRemove: (tempId: string) => void;
}

export const ReviewQuestionCard: React.FC<ReviewQuestionCardProps> = React.memo(
  ({
    draft,
    displayNumber,
    validation,
    isDuplicate,
    selected,
    onToggleSelect,
    onUpdate,
    onRemove,
  }) => {
    const handleMarksBlur = () => {
      const clamped = clampQuestionMarks(draft.marks, 1);
      if (clamped.value !== draft.marks || clamped.note) {
        onUpdate(draft.tempId, (d) => ({
          ...d,
          marks: clamped.value,
          marksOverridden: true,
          adjustmentNote: combineNotes(clamped.note),
        }));
      }
    };

    const handleSecondsBlur = () => {
      const clamped = clampQuestionSeconds(draft.seconds, 30);
      if (clamped.value !== draft.seconds || clamped.note) {
        onUpdate(draft.tempId, (d) => ({
          ...d,
          seconds: clamped.value,
          secondsOverridden: true,
          adjustmentNote: combineNotes(clamped.note),
        }));
      }
    };

    return (
      <article
        data-testid="review-question-card"
        className={[
          'rounded-2xl border bg-surface p-5 sm:p-6 space-y-4 transition-colors duration-200 shadow-[var(--shadow-card)]',
          !validation.valid
            ? 'border-warning/65 bg-warning/[0.04]'
            : isDuplicate
              ? 'border-border-subtle opacity-85'
              : selected
                ? 'border-accent/45'
                : 'border-border-subtle',
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-1 items-start gap-3.5 min-w-0">
            <label className="mt-0.5 inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={selected}
                onChange={() => onToggleSelect(draft.tempId)}
                aria-label={`Select question ${displayNumber} to save`}
                className="h-5 w-5 rounded-md border border-border-strong bg-canvas accent-[#6366F1] cursor-pointer"
              />
            </label>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-semibold text-ink-muted tabular-nums">
                  Question {displayNumber}
                </span>

                {isDuplicate && (
                  <span
                    data-testid="duplicate-question-label"
                    className="inline-flex items-center gap-1 font-medium text-ink-secondary"
                  >
                    <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Already saved</span>
                  </span>
                )}

                {!validation.valid && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{validation.issues[0]}</span>
                  </span>
                )}

                {draft.adjustmentNote && (
                  <span className="text-ink-muted">{draft.adjustmentNote}</span>
                )}
              </div>

              <textarea
                rows={2}
                aria-label={`Question ${displayNumber} text`}
                value={draft.prompt}
                onChange={(e) =>
                  onUpdate(draft.tempId, (d) => ({
                    ...d,
                    prompt: e.target.value,
                  }))
                }
                placeholder="Write the question here"
                className="mt-2.5 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              />
            </div>
          </div>

          <button
            type="button"
            aria-label={`Remove question ${displayNumber} from review`}
            onClick={() => onRemove(draft.tempId)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors duration-200 hover:bg-surface-elevated hover:text-red-400 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {OPTION_LETTERS.map((letter) => {
            const isCorrect = draft.correctOption === letter;
            const theme = OPTION_THEMES[letter];
            return (
              <div
                key={letter}
                className={[
                  'flex items-center gap-2 rounded-xl border p-1.5 transition-colors duration-200',
                  isCorrect
                    ? 'border-emerald-400/70 bg-success-subtle'
                    : `${theme.tileBorder} bg-canvas`,
                ].join(' ')}
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(draft.tempId, (d) => ({
                      ...d,
                      correctOption: letter,
                    }))
                  }
                  aria-pressed={isCorrect}
                  aria-label={`Mark option ${letter} as correct for question ${displayNumber}`}
                  className={[
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer',
                    isCorrect
                      ? 'bg-emerald-500 text-slate-950'
                      : `${theme.badgeBg} ${theme.badgeText} opacity-90 hover:opacity-100`,
                  ].join(' ')}
                >
                  {isCorrect ? <Check className="h-4 w-4 stroke-[2.5]" /> : letter}
                </button>

                <input
                  type="text"
                  aria-label={`Question ${displayNumber} option ${letter}`}
                  value={draft.options[letter]}
                  onChange={(e) =>
                    onUpdate(draft.tempId, (d) => ({
                      ...d,
                      options: {
                        ...d.options,
                        [letter]: e.target.value,
                      },
                    }))
                  }
                  placeholder={`Option ${letter}`}
                  className="block h-8 w-full bg-transparent px-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus-visible:outline-none"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs text-ink-secondary">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2">
              <span>Marks</span>
              <input
                type="number"
                min={0}
                step={1}
                aria-label={`Question ${displayNumber} marks`}
                value={Number.isFinite(draft.marks) ? draft.marks : ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const val = raw === '' ? NaN : Number(raw);
                  onUpdate(draft.tempId, (d) => ({
                    ...d,
                    marks: val,
                    marksOverridden: true,
                  }));
                }}
                onBlur={handleMarksBlur}
                className="h-8 w-16 rounded-lg border border-border-subtle bg-canvas px-2 text-xs text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-2">
              <span>Seconds</span>
              <input
                type="number"
                min={5}
                max={600}
                step={1}
                aria-label={`Question ${displayNumber} seconds`}
                value={Number.isFinite(draft.seconds) ? draft.seconds : ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const val = raw === '' ? NaN : Number(raw);
                  onUpdate(draft.tempId, (d) => ({
                    ...d,
                    seconds: val,
                    secondsOverridden: true,
                  }));
                }}
                onBlur={handleSecondsBlur}
                className="h-8 w-20 rounded-lg border border-border-subtle bg-canvas px-2 text-xs text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
              />
            </label>
          </div>

          <span className="text-ink-muted">
            Tap A, B, C, or D to set the right answer
          </span>
        </div>
      </article>
    );
  },
);

ReviewQuestionCard.displayName = 'ReviewQuestionCard';
