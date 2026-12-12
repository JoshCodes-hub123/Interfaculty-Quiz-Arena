import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  FileUp,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '../../../components';
import {
  deleteSavedQuestion,
  saveDraftQuestions,
  updateSavedQuestion,
} from '../../../lib/competitionService';
import {
  ACCEPTED_QUESTION_FILE_INPUT,
  extractQuestionsFromFile,
} from '../../../lib/fileExtractors';
import {
  parseQuestionsFromText,
  validateDraftQuestion,
} from '../../../lib/questionParser';
import {
  OPTION_LETTERS,
  type DraftQuestion,
  type OptionLetter,
  type SavedQuestion,
} from '../../../lib/types';
import { useCompetition } from '../CompetitionContext';
import {
  QuestionFormModal,
  type QuestionFormValues,
} from '../components/QuestionFormModal';

export const QuestionsPage: React.FC = () => {
  const {
    competition,
    questions: savedQuestions,
    defaultMarks,
    defaultSeconds,
    setDefaultMarks,
    setDefaultSeconds,
    loading,
    refresh,
  } = useCompetition();
  const toast = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<DraftQuestion[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [saveDraftsError, setSaveDraftsError] = useState<string | null>(null);

  const [addOneOpen, setAddOneOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<SavedQuestion | null>(
    null,
  );
  const [deletingQuestion, setDeletingQuestion] =
    useState<SavedQuestion | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const draftValidations = useMemo(
    () => drafts.map((d) => validateDraftQuestion(d)),
    [drafts],
  );

  const validDraftCount = useMemo(
    () => draftValidations.filter((v) => v.valid).length,
    [draftValidations],
  );

  const handleGlobalMarksChange = (raw: string) => {
    if (raw.trim() === '') return;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 0) return;
    setDefaultMarks(num);
    setSaveDraftsError(null);
    setDrafts((prev) =>
      prev.map((d) => (d.marksOverridden ? d : { ...d, marks: num })),
    );
  };

  const handleGlobalSecondsChange = (raw: string) => {
    if (raw.trim() === '') return;
    const num = Number(raw);
    if (!Number.isInteger(num) || num < 5 || num > 600) return;
    setDefaultSeconds(num);
    setSaveDraftsError(null);
    setDrafts((prev) =>
      prev.map((d) => (d.secondsOverridden ? d : { ...d, seconds: num })),
    );
  };

  const handleReviewPastedText = () => {
    setImportError(null);
    const parsed = parseQuestionsFromText(pasteText, {
      marks: defaultMarks,
      seconds: defaultSeconds,
    });
    if (parsed.length === 0) {
      setImportError(
        'No questions found in that text. Check that each question has options A to D.',
      );
      return;
    }
    setDrafts((prev) => [...prev, ...parsed]);
    setPasteText('');
    toast.success(
      `Ready to review ${parsed.length} ${parsed.length === 1 ? 'question' : 'questions'}`,
    );
  };

  const processFile = async (file: File) => {
    setImportError(null);
    setReadingFile(true);
    try {
      const parsed = await extractQuestionsFromFile(file, {
        marks: defaultMarks,
        seconds: defaultSeconds,
      });
      if (parsed.length === 0) {
        setImportError(
          `Could not find any questions inside "${file.name}". Try checking the formatting or pasting the text directly.`,
        );
        return;
      }
      setDrafts((prev) => [...prev, ...parsed]);
      toast.success(
        `Loaded ${parsed.length} ${parsed.length === 1 ? 'question' : 'questions'} from ${file.name}`,
      );
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not read that file. Please try another file or paste the text.',
      );
    } finally {
      setReadingFile(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const updateDraft = (
    tempId: string,
    updater: (draft: DraftQuestion) => DraftQuestion,
  ) => {
    setSaveDraftsError(null);
    setDrafts((prev) => prev.map((d) => (d.tempId === tempId ? updater(d) : d)));
  };

  const removeDraft = (tempId: string) => {
    setSaveDraftsError(null);
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const handleSaveDrafts = async () => {
    setSaveDraftsError(null);

    if (!competition?.id) {
      setSaveDraftsError('Create a competition first');
      return;
    }

    const validOnes: DraftQuestion[] = [];
    const invalidOnes: DraftQuestion[] = [];

    drafts.forEach((draft, idx) => {
      if (draftValidations[idx].valid) {
        validOnes.push(draft);
      } else {
        invalidOnes.push(draft);
      }
    });

    if (validOnes.length === 0) {
      setSaveDraftsError('Fix the highlighted cards before saving.');
      return;
    }

    setSavingDrafts(true);
    try {
      const savedCount = await saveDraftQuestions(competition.id, validOnes);
      setDrafts(invalidOnes);
      await refresh();

      if (invalidOnes.length > 0) {
        toast.success(
          `Saved ${savedCount} ${savedCount === 1 ? 'question' : 'questions'}`,
          `${invalidOnes.length} ${invalidOnes.length === 1 ? 'card still needs' : 'cards still need'} attention.`,
        );
      } else {
        toast.success(
          `Saved ${savedCount} ${savedCount === 1 ? 'question' : 'questions'}`,
        );
      }
    } catch (err) {
      console.error('[QuizArena] Save questions failed:', err);
      const message =
        err instanceof Error ? err.message : 'Could not save questions.';
      setSaveDraftsError(message);
    } finally {
      setSavingDrafts(false);
    }
  };

  const handleAddOneQuestion = async (values: QuestionFormValues) => {
    if (!competition?.id) {
      throw new Error('Create a competition first');
    }
    await saveDraftQuestions(competition.id, [
      {
        tempId: 'single',
        prompt: values.prompt,
        options: values.options,
        correctOption: values.correctOption,
        marks: values.marks,
        seconds: values.seconds,
        marksOverridden: true,
        secondsOverridden: true,
      },
    ]);
    await refresh();
    toast.success('Question added');
  };

  const handleUpdateSavedQuestion = async (values: QuestionFormValues) => {
    if (!competition?.id) {
      throw new Error('Create a competition first');
    }
    if (!editingQuestion) return;
    await updateSavedQuestion(competition.id, editingQuestion.id, values);
    await refresh();
    toast.success('Question updated');
  };

  const handleConfirmDeleteSaved = async () => {
    if (!deletingQuestion) return;
    setDeletingBusy(true);
    try {
      await deleteSavedQuestion(deletingQuestion.id);
      setDeletingQuestion(null);
      await refresh();
      toast.info('Question deleted');
    } catch (err) {
      console.error('[QuizArena] Delete question failed:', err);
      toast.error(
        'Could not delete question',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setDeletingBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading questions..." />
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl font-bold text-ink-primary">Questions</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Add questions for your competition.
          </p>
        </div>

        <section className="flex flex-col items-center justify-center rounded-2xl bg-surface px-6 py-20 text-center">
          <h2 className="text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Set up your competition name and faculties before adding questions.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink-primary">Questions</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Paste questions, drop a document, or add them one by one.
          </p>
        </div>

        <Button
          variant="secondary"
          size="md"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setAddOneOpen(true)}
        >
          Add one question
        </Button>
      </div>

      {/* Big Paste or Drop Area */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={[
          'rounded-2xl border-2 border-dashed bg-surface p-6 transition-colors sm:p-8',
          isDragging ? 'border-accent bg-accent-subtle' : 'border-border-strong',
        ].join(' ')}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            htmlFor="questions-paste-input"
            className="text-base font-semibold text-ink-primary"
          >
            Paste your questions here or drop a file
          </label>

          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_QUESTION_FILE_INPUT}
              onChange={handleFileChange}
              className="hidden"
              aria-label="Choose a question file"
            />
            <Button
              variant="secondary"
              size="sm"
              loading={readingFile}
              leftIcon={<FileUp className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {readingFile ? 'Reading file...' : 'Choose a file'}
            </Button>
          </div>
        </div>

        <p className="mt-1.5 text-xs text-ink-muted">
          Supports .txt, .csv, .xlsx, .docx, and typed .pdf files.
        </p>

        <textarea
          id="questions-paste-input"
          rows={6}
          value={pasteText}
          onChange={(e) => {
            setPasteText(e.target.value);
            if (importError) setImportError(null);
          }}
          placeholder={
            '1. What is the powerhouse of the cell?\nA) Nucleus\nB) Mitochondrion\nC) Ribosome\nD) Golgi body\nAnswer: B'
          }
          className="mt-4 block w-full rounded-xl border border-border-subtle bg-canvas px-4 py-3 text-sm leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        />

        {importError && (
          <div
            role="alert"
            className="mt-4 rounded-xl bg-danger-subtle px-4 py-3 text-sm text-red-200"
          >
            {importError}
          </div>
        )}

        {pasteText.trim().length > 0 && (
          <div className="mt-4 flex items-center justify-end gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setPasteText('');
                setImportError(null);
              }}
            >
              Clear
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleReviewPastedText}
            >
              Review questions
            </Button>
          </div>
        )}
      </section>

      {/* Defaults + Review List */}
      {drafts.length > 0 && (
        <section aria-label="Review questions" className="space-y-6">
          <div className="space-y-3 rounded-2xl bg-surface p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-5">
                <div>
                  <label
                    htmlFor="default-marks"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Marks per question
                  </label>
                  <input
                    id="default-marks"
                    type="number"
                    min={0}
                    step={1}
                    value={defaultMarks}
                    onChange={(e) => handleGlobalMarksChange(e.target.value)}
                    className="mt-1.5 block h-10 w-28 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="default-seconds"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Seconds per question
                  </label>
                  <input
                    id="default-seconds"
                    type="number"
                    min={5}
                    max={600}
                    step={1}
                    value={defaultSeconds}
                    onChange={(e) => handleGlobalSecondsChange(e.target.value)}
                    className="mt-1.5 block h-10 w-32 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                  />
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-3">
                  <span className="text-sm text-ink-secondary tabular-nums">
                    {validDraftCount} of {drafts.length} ready
                  </span>
                  <Button
                    variant="primary"
                    size="lg"
                    loading={savingDrafts}
                    disabled={validDraftCount === 0}
                    onClick={() => void handleSaveDrafts()}
                  >
                    {savingDrafts ? 'Saving...' : 'Save questions'}
                  </Button>
                </div>

                {saveDraftsError && (
                  <p
                    role="alert"
                    data-testid="save-questions-error"
                    className="max-w-md text-right text-xs leading-relaxed text-red-300"
                  >
                    {saveDraftsError}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {drafts.map((draft, index) => {
              const validation = draftValidations[index];
              return (
                <article
                  key={draft.tempId}
                  data-testid="review-question-card"
                  className={[
                    'rounded-2xl bg-surface p-5 sm:p-6 space-y-4 border',
                    validation.valid
                      ? 'border-transparent'
                      : 'border-warning/60',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-semibold text-ink-muted tabular-nums">
                          Question {index + 1}
                        </span>
                        {!validation.valid && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{validation.issues[0]}</span>
                          </span>
                        )}
                      </div>

                      <textarea
                        rows={2}
                        aria-label={`Question ${index + 1} text`}
                        value={draft.prompt}
                        onChange={(e) =>
                          updateDraft(draft.tempId, (d) => ({
                            ...d,
                            prompt: e.target.value,
                          }))
                        }
                        placeholder="Write the question here"
                        className="mt-2 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-medium text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove question ${index + 1} from review`}
                      onClick={() => removeDraft(draft.tempId)}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-elevated hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {OPTION_LETTERS.map((letter) => {
                      const isCorrect = draft.correctOption === letter;
                      return (
                        <div
                          key={letter}
                          className={[
                            'flex items-center gap-2 rounded-xl border p-1.5 transition-colors',
                            isCorrect
                              ? 'border-accent bg-accent-subtle'
                              : 'border-border-subtle bg-canvas',
                          ].join(' ')}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.tempId, (d) => ({
                                ...d,
                                correctOption: letter,
                              }))
                            }
                            aria-pressed={isCorrect}
                            aria-label={`Mark option ${letter} as correct for question ${index + 1}`}
                            className={[
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                              isCorrect
                                ? 'bg-accent text-white'
                                : 'bg-surface text-ink-secondary hover:bg-surface-elevated hover:text-ink-primary',
                            ].join(' ')}
                          >
                            {isCorrect ? <Check className="h-3.5 w-3.5" /> : letter}
                          </button>

                          <input
                            type="text"
                            aria-label={`Question ${index + 1} option ${letter}`}
                            value={draft.options[letter]}
                            onChange={(e) =>
                              updateDraft(draft.tempId, (d) => ({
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

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-secondary">
                    <label className="inline-flex items-center gap-2">
                      <span>Marks</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={Number.isFinite(draft.marks) ? draft.marks : ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val = raw === '' ? NaN : Number(raw);
                          updateDraft(draft.tempId, (d) => ({
                            ...d,
                            marks: val,
                            marksOverridden: true,
                          }));
                        }}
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
                        value={
                          Number.isFinite(draft.seconds) ? draft.seconds : ''
                        }
                        onChange={(e) => {
                          const raw = e.target.value;
                          const val = raw === '' ? NaN : Number(raw);
                          updateDraft(draft.tempId, (d) => ({
                            ...d,
                            seconds: val,
                            secondsOverridden: true,
                          }));
                        }}
                        className="h-8 w-20 rounded-lg border border-border-subtle bg-canvas px-2 text-xs text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
                      />
                    </label>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Saved Questions List */}
      <section aria-label="Saved questions" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink-primary">
            Saved questions ({savedQuestions.length})
          </h2>
        </div>

        {savedQuestions.length === 0 ? (
          <div className="rounded-2xl bg-surface px-6 py-12 text-center">
            <p className="text-sm text-ink-secondary">
              No saved questions yet. Paste or drop your questions above, or add
              one manually.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border-subtle rounded-2xl bg-surface">
            {savedQuestions.map((q, index) => (
              <div
                key={q.id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-sm font-medium text-ink-primary">
                    <span className="mr-2 text-ink-muted tabular-nums">
                      {index + 1}.
                    </span>
                    {q.prompt}
                  </p>

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-secondary">
                    {OPTION_LETTERS.map((letter) => {
                      const isAnswer = q.correct_option === letter;
                      return (
                        <span
                          key={letter}
                          className={
                            isAnswer ? 'font-semibold text-emerald-400' : ''
                          }
                        >
                          {letter}) {q.options[letter]}
                        </span>
                      );
                    })}
                  </div>

                  <p className="text-xs text-ink-muted tabular-nums">
                    {q.marks} {q.marks === 1 ? 'mark' : 'marks'} &middot;{' '}
                    {q.seconds}s
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => setEditingQuestion(q)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => setDeletingQuestion(q)}
                    className="text-ink-muted hover:text-red-400"
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add One Question Modal */}
      <QuestionFormModal
        open={addOneOpen}
        onClose={() => setAddOneOpen(false)}
        title="Add one question"
        submitLabel="Save question"
        initialValues={{
          prompt: '',
          options: { A: '', B: '', C: '', D: '' },
          correctOption: null,
          marks: defaultMarks,
          seconds: defaultSeconds,
        }}
        onSubmit={handleAddOneQuestion}
      />

      {/* Edit Saved Question Modal */}
      <QuestionFormModal
        open={editingQuestion !== null}
        onClose={() => setEditingQuestion(null)}
        title="Edit question"
        submitLabel="Save changes"
        initialValues={{
          prompt: editingQuestion?.prompt ?? '',
          options: editingQuestion?.options ?? { A: '', B: '', C: '', D: '' },
          correctOption: editingQuestion?.correct_option ?? null,
          marks: editingQuestion?.marks ?? defaultMarks,
          seconds: editingQuestion?.seconds ?? defaultSeconds,
        }}
        onSubmit={handleUpdateSavedQuestion}
      />

      {/* Confirm Delete Saved Question Modal */}
      <Modal
        open={deletingQuestion !== null}
        onClose={deletingBusy ? () => {} : () => setDeletingQuestion(null)}
        title="Delete this question?"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDeletingQuestion(null)}
              disabled={deletingBusy}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletingBusy}
              onClick={() => void handleConfirmDeleteSaved()}
            >
              {deletingBusy ? 'Deleting...' : 'Delete'}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-secondary">
          This will permanently remove the question from your competition.
        </p>
        {deletingQuestion && (
          <p className="mt-3 rounded-xl bg-canvas p-3 text-sm text-ink-primary">
            {deletingQuestion.prompt}
          </p>
        )}
      </Modal>
    </div>
  );
};
