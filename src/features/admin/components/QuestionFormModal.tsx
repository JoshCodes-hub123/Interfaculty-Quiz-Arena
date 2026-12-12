import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Modal } from '../../../components';
import { OPTION_THEMES } from '../../../lib/optionColors';
import { OPTION_LETTERS, type OptionLetter } from '../../../lib/types';

export interface QuestionFormValues {
  prompt: string;
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter;
  marks: number;
  seconds: number;
}

export interface QuestionFormModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  submitLabel: string;
  initialValues: {
    prompt: string;
    options: Record<OptionLetter, string>;
    correctOption: OptionLetter | null;
    marks: number;
    seconds: number;
  };
  onSubmit: (values: QuestionFormValues) => Promise<void>;
}

export const QuestionFormModal: React.FC<QuestionFormModalProps> = ({
  open,
  onClose,
  title,
  submitLabel,
  initialValues,
  onSubmit,
}) => {
  const [prompt, setPrompt] = useState(initialValues.prompt);
  const [options, setOptions] = useState<Record<OptionLetter, string>>(
    initialValues.options,
  );
  const [correctOption, setCorrectOption] = useState<OptionLetter | null>(
    initialValues.correctOption,
  );
  const [marks, setMarks] = useState(String(initialValues.marks));
  const [seconds, setSeconds] = useState(String(initialValues.seconds));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPrompt(initialValues.prompt);
    setOptions({ ...initialValues.options });
    setCorrectOption(initialValues.correctOption);
    setMarks(String(initialValues.marks));
    setSeconds(String(initialValues.seconds));
    setError(null);
  }, [open, initialValues]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!prompt.trim()) {
      setError('Please enter the question.');
      return;
    }

    for (const letter of OPTION_LETTERS) {
      if (!options[letter].trim()) {
        setError(`Please fill in option ${letter}.`);
        return;
      }
    }

    if (!correctOption) {
      setError('Tap one of the options to mark the correct answer.');
      return;
    }

    const parsedMarks = marks.trim() === '' ? NaN : Number(marks);
    const parsedSeconds = seconds.trim() === '' ? NaN : Number(seconds);

    if (!Number.isInteger(parsedMarks) || parsedMarks < 0) {
      setError('Marks must be a whole number of 0 or more.');
      return;
    }
    if (
      !Number.isInteger(parsedSeconds) ||
      parsedSeconds < 5 ||
      parsedSeconds > 600
    ) {
      setError('Seconds must be a whole number between 5 and 600.');
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        prompt: prompt.trim(),
        options: {
          A: options.A.trim(),
          B: options.B.trim(),
          C: options.C.trim(),
          D: options.D.trim(),
        },
        correctOption,
        marks: parsedMarks,
        seconds: parsedSeconds,
      });
      onClose();
    } catch (err) {
      console.error('[QuizArena] Save single question failed:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save this question. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={saving ? () => {} : onClose} title={title} size="lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="modal-question-prompt"
            className="block text-sm font-medium text-ink-primary"
          >
            Question
          </label>
          <textarea
            id="modal-question-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Write the question here"
            className="mt-2 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          />
        </div>

        <div className="space-y-2.5">
          <p className="text-sm font-medium text-ink-primary">
            Options (tap a letter to mark the correct answer)
          </p>
          {OPTION_LETTERS.map((letter) => {
            const isCorrect = correctOption === letter;
            const theme = OPTION_THEMES[letter];
            return (
              <div key={letter} className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setCorrectOption(letter)}
                  aria-pressed={isCorrect}
                  aria-label={`Mark option ${letter} as correct`}
                  className={[
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold transition-all duration-200 cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                    isCorrect
                      ? 'bg-emerald-500 text-slate-950'
                      : `${theme.badgeBg} ${theme.badgeText} opacity-90 hover:opacity-100`,
                  ].join(' ')}
                >
                  {isCorrect ? <Check className="h-4 w-4 stroke-[2.5]" /> : letter}
                </button>
                <input
                  type="text"
                  aria-label={`Option ${letter}`}
                  value={options[letter]}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, [letter]: e.target.value }))
                  }
                  placeholder={`Option ${letter}`}
                  className={[
                    'block h-10 w-full rounded-xl border bg-canvas px-3.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-200',
                    'focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                    isCorrect ? 'border-emerald-400/70' : theme.tileBorder,
                  ].join(' ')}
                />
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="modal-question-marks"
              className="block text-sm font-medium text-ink-primary"
            >
              Marks
            </label>
            <input
              id="modal-question-marks"
              type="number"
              min={0}
              step={1}
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              className="mt-2 block h-10 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>
          <div>
            <label
              htmlFor="modal-question-seconds"
              className="block text-sm font-medium text-ink-primary"
            >
              Seconds
            </label>
            <input
              id="modal-question-seconds"
              type="number"
              min={5}
              max={600}
              step={1}
              value={seconds}
              onChange={(e) => setSeconds(e.target.value)}
              className="mt-2 block h-10 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-end gap-3">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? 'Saving...' : submitLabel}
            </Button>
          </div>

          {error && (
            <p
              role="alert"
              data-testid="modal-question-error"
              className="text-right text-xs leading-relaxed text-ink-muted"
            >
              {error}
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
};
