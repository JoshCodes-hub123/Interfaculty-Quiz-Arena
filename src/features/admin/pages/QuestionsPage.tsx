import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileQuestion,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '../../../components';
import {
  deleteAllSavedQuestions,
  deleteSavedQuestion,
  saveDraftQuestions,
  updateSavedQuestion,
} from '../../../lib/competitionService';
import {
  ACCEPTED_QUESTION_FILE_INPUT,
  extractQuestionsFromFile,
} from '../../../lib/fileExtractors';
import { OPTION_THEMES } from '../../../lib/optionColors';
import { readQuestionsFromPhoto } from '../../../lib/photoQuestionService';
import {
  clampQuestionMarks,
  clampQuestionSeconds,
  combineNotes,
  isDuplicateDraft,
  normalizeQuestionPromptKey,
  summarizeReviewDrafts,
} from '../../../lib/questionBulkUtils';
import {
  createTempQuestionId,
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
import { DownloadTemplateMenu } from '../components/DownloadTemplateMenu';
import {
  QuestionFormModal,
  type QuestionFormValues,
} from '../components/QuestionFormModal';
import { ReviewQuestionCard } from '../components/ReviewQuestionCard';

type AddMethodTab = 'paste' | 'file' | 'photo' | 'manual';
type ReviewFilter = 'all' | 'attention';

const REVIEW_PAGE_SIZE = 50;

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

  // Add-questions area state
  const [activeTab, setActiveTab] = useState<AddMethodTab>('paste');
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // File upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [readingFile, setReadingFile] = useState(false);

  // Photo import state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);

  // One-by-one inline form state
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualOptions, setManualOptions] = useState<Record<OptionLetter, string>>({
    A: '',
    B: '',
    C: '',
    D: '',
  });
  const [manualCorrect, setManualCorrect] = useState<OptionLetter | null>(null);
  const [manualMarks, setManualMarks] = useState(String(defaultMarks));
  const [manualSeconds, setManualSeconds] = useState(String(defaultSeconds));
  const [manualError, setManualError] = useState<string | null>(null);

  // Review list state
  const [drafts, setDrafts] = useState<DraftQuestion[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');
  const [reviewPage, setReviewPage] = useState(1);
  const [marksForAll, setMarksForAll] = useState(String(defaultMarks));
  const [secondsForAll, setSecondsForAll] = useState(String(defaultSeconds));
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ saved: number; total: number } | null>(
    null,
  );
  const [lastSavedNotice, setLastSavedNotice] = useState<string | null>(null);
  const [saveDraftsError, setSaveDraftsError] = useState<string | null>(null);

  // Saved questions state
  const [searchQuery, setSearchQuery] = useState('');
  const [editingQuestion, setEditingQuestion] = useState<SavedQuestion | null>(null);
  const [deletingQuestion, setDeletingQuestion] = useState<SavedQuestion | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('');
  const [deletingAllBusy, setDeletingAllBusy] = useState(false);

  const existingPromptKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const q of savedQuestions) {
      const k = normalizeQuestionPromptKey(q.prompt);
      if (k) keys.add(k);
    }
    return keys;
  }, [savedQuestions]);

  const draftMeta = useMemo(() => {
    return drafts.map((draft, index) => ({
      draft,
      displayNumber: index + 1,
      validation: validateDraftQuestion(draft),
      isDuplicate: isDuplicateDraft(draft, existingPromptKeys),
    }));
  }, [drafts, existingPromptKeys]);

  const reviewSummary = useMemo(
    () => summarizeReviewDrafts(drafts, selectedIds, existingPromptKeys),
    [drafts, selectedIds, existingPromptKeys],
  );

  const filteredDraftMeta = useMemo(() => {
    if (reviewFilter === 'attention') {
      return draftMeta.filter((m) => !m.validation.valid);
    }
    return draftMeta;
  }, [draftMeta, reviewFilter]);

  const totalReviewPages = Math.max(
    1,
    Math.ceil(filteredDraftMeta.length / REVIEW_PAGE_SIZE),
  );
  const safeReviewPage = Math.min(reviewPage, totalReviewPages);
  const paginatedDraftMeta = useMemo(() => {
    const start = (safeReviewPage - 1) * REVIEW_PAGE_SIZE;
    return filteredDraftMeta.slice(start, start + REVIEW_PAGE_SIZE);
  }, [filteredDraftMeta, safeReviewPage]);

  const filteredSavedQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedQuestions;
    return savedQuestions.filter((item) => {
      if (item.prompt.toLowerCase().includes(q)) return true;
      return OPTION_LETTERS.some((letter) =>
        item.options[letter].toLowerCase().includes(q),
      );
    });
  }, [savedQuestions, searchQuery]);

  const appendDraftsToReview = useCallback(
    (incoming: DraftQuestion[]) => {
      setSaveDraftsError(null);
      setLastSavedNotice(null);
      setDrafts((prev) => [...prev, ...incoming]);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const draft of incoming) {
          const duplicate = isDuplicateDraft(draft, existingPromptKeys);
          const valid = validateDraftQuestion(draft).valid;
          if (!duplicate && valid) {
            next.add(draft.tempId);
          }
        }
        return next;
      });
    },
    [existingPromptKeys],
  );

  // Tab 1: Paste text
  const handleReviewPastedText = () => {
    setImportError(null);
    setImportNotice(null);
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
    appendDraftsToReview(parsed);
    setPasteText('');
    toast.success(
      `Loaded ${parsed.length} ${parsed.length === 1 ? 'question' : 'questions'} to review`,
    );
  };

  // Tab 2: Upload a file
  const processFile = async (file: File) => {
    setImportError(null);
    setImportNotice(null);
    setReadingFile(true);
    try {
      const parsed = await extractQuestionsFromFile(file, {
        marks: defaultMarks,
        seconds: defaultSeconds,
      });
      if (parsed.length === 0) {
        setImportError(
          `Could not find any questions inside "${file.name}". Check the formatting or download a template.`,
        );
        return;
      }
      appendDraftsToReview(parsed);
      if (file.name.toLowerCase().endsWith('.pdf')) {
        setImportNotice(
          'PDF questions can sometimes be misread. Double-check the cards below before saving.',
        );
      }
      toast.success(
        `Loaded ${parsed.length} ${parsed.length === 1 ? 'question' : 'questions'} from ${file.name}`,
      );
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not read that file. Try another file or paste the text instead.',
      );
    } finally {
      setReadingFile(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  // Tab 3: From a photo
  const processPhoto = async (file: File) => {
    setImportError(null);
    setImportNotice(null);
    setReadingPhoto(true);
    try {
      const parsed = await readQuestionsFromPhoto(file, {
        marks: defaultMarks,
        seconds: defaultSeconds,
      });
      appendDraftsToReview(parsed);
      toast.success(
        `Loaded ${parsed.length} ${parsed.length === 1 ? 'question' : 'questions'} from your photo`,
      );
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Photo reading is not set up yet or could not read this photo. Try a clearer picture, or paste the text instead.',
      );
    } finally {
      setReadingPhoto(false);
    }
  };

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void processPhoto(file);
  };

  // Tab 4: One by one -> adds to unified review list
  const handleManualAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setManualError(null);

    if (!manualPrompt.trim()) {
      setManualError('Please write the question.');
      return;
    }
    for (const letter of OPTION_LETTERS) {
      if (!manualOptions[letter].trim()) {
        setManualError(`Please fill in option ${letter}.`);
        return;
      }
    }
    if (!manualCorrect) {
      setManualError('Tap A, B, C, or D to mark the correct answer.');
      return;
    }

    const marksRes = clampQuestionMarks(manualMarks, defaultMarks);
    const secRes = clampQuestionSeconds(manualSeconds, defaultSeconds);

    const draft: DraftQuestion = {
      tempId: createTempQuestionId(),
      prompt: manualPrompt.trim(),
      options: {
        A: manualOptions.A.trim(),
        B: manualOptions.B.trim(),
        C: manualOptions.C.trim(),
        D: manualOptions.D.trim(),
      },
      correctOption: manualCorrect,
      marks: marksRes.value,
      seconds: secRes.value,
      marksOverridden: true,
      secondsOverridden: true,
      adjustmentNote: combineNotes(marksRes.note, secRes.note),
    };

    appendDraftsToReview([draft]);
    setManualPrompt('');
    setManualOptions({ A: '', B: '', C: '', D: '' });
    setManualCorrect(null);
    setManualMarks(String(defaultMarks));
    setManualSeconds(String(defaultSeconds));
    toast.success('Added to review list');
  };

  // Review list actions
  const handleToggleSelect = useCallback((tempId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  }, []);

  const handleUpdateDraft = useCallback(
    (tempId: string, updater: (draft: DraftQuestion) => DraftQuestion) => {
      setSaveDraftsError(null);
      setDrafts((prev) => prev.map((d) => (d.tempId === tempId ? updater(d) : d)));
    },
    [],
  );

  const handleRemoveDraft = useCallback((tempId: string) => {
    setSaveDraftsError(null);
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
    setSelectedIds((prev) => {
      if (!prev.has(tempId)) return prev;
      const next = new Set(prev);
      next.delete(tempId);
      return next;
    });
  }, []);

  const handleApplyToAll = () => {
    const marksRes = clampQuestionMarks(marksForAll, 1);
    const secRes = clampQuestionSeconds(secondsForAll, 30);
    setMarksForAll(String(marksRes.value));
    setSecondsForAll(String(secRes.value));
    setDefaultMarks(marksRes.value);
    setDefaultSeconds(secRes.value);
    setSaveDraftsError(null);

    const note = combineNotes(marksRes.note, secRes.note);
    setDrafts((prev) =>
      prev.map((d) => ({
        ...d,
        marks: marksRes.value,
        seconds: secRes.value,
        marksOverridden: false,
        secondsOverridden: false,
        adjustmentNote: note ?? d.adjustmentNote ?? null,
      })),
    );
    toast.info(
      `Applied ${marksRes.value} ${marksRes.value === 1 ? 'mark' : 'marks'} and ${secRes.value}s to all questions`,
    );
  };

  const handleSelectAllReady = () => {
    const next = new Set<string>();
    for (const meta of draftMeta) {
      if (meta.validation.valid && !meta.isDuplicate) {
        next.add(meta.draft.tempId);
      }
    }
    setSelectedIds(next);
  };

  const handleSaveDrafts = async () => {
    setSaveDraftsError(null);
    setLastSavedNotice(null);

    if (!competition?.id) {
      setSaveDraftsError('Create a competition first');
      return;
    }

    const toSave: DraftQuestion[] = [];
    for (const meta of draftMeta) {
      if (selectedIds.has(meta.draft.tempId) && meta.validation.valid) {
        const clampedMarks = clampQuestionMarks(meta.draft.marks, 1);
        const clampedSec = clampQuestionSeconds(meta.draft.seconds, 30);
        toSave.push({
          ...meta.draft,
          marks: clampedMarks.value,
          seconds: clampedSec.value,
        });
      }
    }

    if (toSave.length === 0) {
      setSaveDraftsError('Select at least one ready question to save.');
      return;
    }

    setSavingDrafts(true);
    setSaveProgress({ saved: 0, total: toSave.length });
    try {
      const result = await saveDraftQuestions(
        competition.id,
        toSave,
        (savedCount, totalCount) => {
          setSaveProgress({ saved: savedCount, total: totalCount });
        },
      );

      const savedIdSet = new Set(result.savedTempIds);
      setDrafts((prev) => prev.filter((d) => !savedIdSet.has(d.tempId)));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of savedIdSet) next.delete(id);
        return next;
      });
      await refresh();

      const msg = `${result.savedCount} ${result.savedCount === 1 ? 'question' : 'questions'} saved`;
      setLastSavedNotice(msg);
      toast.success(msg);
    } catch (err) {
      console.error('[QuizArena] Save questions failed:', err);
      const message =
        err instanceof Error ? err.message : 'Could not save questions.';
      setSaveDraftsError(message);
    } finally {
      setSavingDrafts(false);
      setSaveProgress(null);
    }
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

  const handleConfirmDeleteAll = async () => {
    if (!competition?.id) return;
    if (deleteAllConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAllBusy(true);
    try {
      await deleteAllSavedQuestions(
        competition.id,
        savedQuestions.map((q) => q.id),
      );
      setDeleteAllOpen(false);
      setDeleteAllConfirmText('');
      await refresh();
      toast.info('All questions deleted');
    } catch (err) {
      console.error('[QuizArena] Delete all questions failed:', err);
      toast.error(
        'Could not delete all questions',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setDeletingAllBusy(false);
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
          <h1 className="font-display text-3xl font-bold text-ink-primary">
            Questions
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Add questions for your competition.
          </p>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-subtle text-accent-bright">
            <FileQuestion className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Set up your competition name and faculties before adding questions.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-8px_rgba(99,102,241,0.65)] transition-colors duration-200 hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const tabs: Array<{
    id: AddMethodTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'paste', label: 'Paste text', icon: ClipboardPaste },
    { id: 'file', label: 'Upload a file', icon: FileUp },
    { id: 'photo', label: 'From a photo', icon: Camera },
    { id: 'manual', label: 'One by one', icon: Plus },
  ];

  const progressPercent =
    saveProgress && saveProgress.total > 0
      ? Math.round((saveProgress.saved / saveProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-ink-primary">
            Questions
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Import hundreds of questions at once, review them, and save.
          </p>
        </div>

        <DownloadTemplateMenu />
      </div>

      {/* ONE clear Add questions area with 4 simple tabs */}
      <section aria-label="Add questions" className="arena-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-5">
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Add questions
          </h2>

          <div
            role="tablist"
            aria-label="How to add questions"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border-subtle bg-canvas p-1"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setImportError(null);
                    setImportNotice(null);
                    setManualError(null);
                  }}
                  className={[
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all duration-200 whitespace-nowrap cursor-pointer',
                    active
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-elevated',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TAB 1: PASTE TEXT */}
        {activeTab === 'paste' && (
          <div className="space-y-4">
            <label
              htmlFor="questions-paste-input"
              className="block text-sm text-ink-secondary"
            >
              Paste numbered questions with options A to D and answer lines.
            </label>

            <textarea
              id="questions-paste-input"
              rows={8}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (importError) setImportError(null);
              }}
              placeholder={
                '1. What is the powerhouse of the cell?\nA) Nucleus\nB) Mitochondrion\nC) Ribosome\nD) Golgi body\nAnswer: B\nMarks: 2\nTime: 30'
              }
              className="block w-full rounded-xl border border-border-subtle bg-canvas px-4 py-3.5 text-sm leading-relaxed text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">
                Accepts 1. / 1) / Q1:, options A) A. (A) a), Answer: B / Ans - C / Correct: D, Marks, and Time.
              </p>

              <div className="flex items-center gap-2.5">
                {pasteText.trim().length > 0 && (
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
                )}
                <Button
                  variant="primary"
                  size="md"
                  disabled={!pasteText.trim()}
                  onClick={handleReviewPastedText}
                >
                  Review questions
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: UPLOAD A FILE */}
        {activeTab === 'file' && (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isDragging) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={[
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors duration-200',
                isDragging
                  ? 'border-accent bg-accent-subtle'
                  : 'border-border-strong bg-canvas/60',
              ].join(' ')}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_QUESTION_FILE_INPUT}
                onChange={handleFileChange}
                className="hidden"
                aria-label="Choose a question file"
              />

              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-bright">
                <FileUp className="h-6 w-6" aria-hidden="true" />
              </div>

              <p className="font-display text-base font-semibold text-ink-primary">
                Drop your file here or choose from your device
              </p>
              <p className="mt-1.5 text-xs text-ink-secondary">
                Supports Excel (.xlsx, .xls), CSV (.csv), Word (.docx), Text (.txt), and typed PDF (.pdf).
              </p>

              <div className="mt-6">
                <Button
                  variant="primary"
                  size="md"
                  loading={readingFile}
                  leftIcon={<FileUp className="h-4 w-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {readingFile ? 'Reading file...' : 'Choose a file'}
                </Button>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-subtle px-4 py-3 text-xs leading-relaxed text-amber-200">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span>
                PDF files can be misread depending on their layout. For best results, use the Excel or CSV template, and always review PDF questions before saving.
              </span>
            </div>
          </div>
        )}

        {/* TAB 3: FROM A PHOTO */}
        {activeTab === 'photo' && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-canvas/60 px-6 py-12 text-center">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoChange}
              className="hidden"
              aria-label="Take or choose a photo of questions"
            />

            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-bright">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>

            <p className="font-display text-base font-semibold text-ink-primary">
              Scan a printed page of questions
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-secondary">
              Take a clear, well-lit photo on your phone or pick an image from your device. Every question found will appear in the review list below.
            </p>

            <div className="mt-6">
              <Button
                variant="primary"
                size="md"
                loading={readingPhoto}
                leftIcon={<Camera className="h-4 w-4" />}
                onClick={() => photoInputRef.current?.click()}
              >
                {readingPhoto ? 'Reading photo...' : 'Take or choose a photo'}
              </Button>
            </div>

            {readingPhoto && (
              <p
                role="status"
                className="mt-4 text-sm text-ink-secondary"
              >
                Reading your photo... this can take a few seconds
              </p>
            )}
          </div>
        )}

        {/* TAB 4: ONE BY ONE */}
        {activeTab === 'manual' && (
          <form onSubmit={handleManualAdd} className="space-y-5">
            <div>
              <label
                htmlFor="manual-question-prompt"
                className="block text-sm font-medium text-ink-primary"
              >
                Question
              </label>
              <textarea
                id="manual-question-prompt"
                rows={3}
                value={manualPrompt}
                onChange={(e) => {
                  setManualPrompt(e.target.value);
                  if (manualError) setManualError(null);
                }}
                placeholder="Write the question here"
                className="mt-2 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              />
            </div>

            <div className="space-y-2.5">
              <p className="text-sm font-medium text-ink-primary">
                Options (tap a letter to mark the correct answer)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {OPTION_LETTERS.map((letter) => {
                  const isCorrect = manualCorrect === letter;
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
                        onClick={() => {
                          setManualCorrect(letter);
                          if (manualError) setManualError(null);
                        }}
                        aria-pressed={isCorrect}
                        aria-label={`Mark option ${letter} as correct`}
                        className={[
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-all duration-200 cursor-pointer',
                          isCorrect
                            ? 'bg-emerald-500 text-slate-950'
                            : `${theme.badgeBg} ${theme.badgeText} opacity-90 hover:opacity-100`,
                        ].join(' ')}
                      >
                        {isCorrect ? (
                          <Check className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          letter
                        )}
                      </button>
                      <input
                        type="text"
                        aria-label={`Option ${letter}`}
                        value={manualOptions[letter]}
                        onChange={(e) => {
                          setManualOptions((prev) => ({
                            ...prev,
                            [letter]: e.target.value,
                          }));
                          if (manualError) setManualError(null);
                        }}
                        placeholder={`Option ${letter}`}
                        className="block h-9 w-full bg-transparent px-1.5 text-sm text-ink-primary placeholder:text-ink-muted focus-visible:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div>
                  <label
                    htmlFor="manual-marks"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Marks
                  </label>
                  <input
                    id="manual-marks"
                    type="number"
                    min={0}
                    step={1}
                    value={manualMarks}
                    onChange={(e) => setManualMarks(e.target.value)}
                    className="mt-1.5 block h-10 w-24 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-seconds"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Seconds
                  </label>
                  <input
                    id="manual-seconds"
                    type="number"
                    min={5}
                    max={600}
                    step={1}
                    value={manualSeconds}
                    onChange={(e) => setManualSeconds(e.target.value)}
                    className="mt-1.5 block h-10 w-28 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="md"
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Add to review list
              </Button>
            </div>

            {manualError && (
              <p role="alert" className="text-xs text-red-300">
                {manualError}
              </p>
            )}
          </form>
        )}

        {importError && (
          <div
            role="alert"
            className="rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-red-200"
          >
            {importError}
          </div>
        )}

        {importNotice && (
          <div
            role="status"
            className="rounded-xl border border-warning/30 bg-warning-subtle px-4 py-3 text-sm text-amber-200"
          >
            {importNotice}
          </div>
        )}

        {lastSavedNotice && drafts.length === 0 && (
          <div
            role="status"
            data-testid="questions-saved-banner"
            className="flex items-center gap-2.5 rounded-xl border border-emerald-400/35 bg-success-subtle px-4 py-3 text-sm font-medium text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>{lastSavedNotice}</span>
          </div>
        )}
      </section>

      {/* UNIFIED REVIEW LIST */}
      {drafts.length > 0 && (
        <section aria-label="Review questions" className="space-y-5">
          {/* Review header & bulk toolbar */}
          <div className="arena-card space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2
                  data-testid="review-summary-heading"
                  className="font-display text-lg font-semibold text-ink-primary tabular-nums"
                >
                  {reviewSummary.total}{' '}
                  {reviewSummary.total === 1 ? 'question' : 'questions'} found:{' '}
                  <span className="text-emerald-400">
                    {reviewSummary.readyCount} ready
                  </span>
                  ,{' '}
                  <span
                    className={
                      reviewSummary.needsAttentionCount > 0
                        ? 'text-amber-300'
                        : 'text-ink-secondary'
                    }
                  >
                    {reviewSummary.needsAttentionCount}{' '}
                    {reviewSummary.needsAttentionCount === 1
                      ? 'needs attention'
                      : 'need attention'}
                  </span>
                </h2>
                {reviewSummary.duplicateCount > 0 && (
                  <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                    {reviewSummary.duplicateCount} already saved in this competition (unselected by default).
                  </p>
                )}
              </div>

              {/* Filter tabs: All / Needs attention */}
              <div
                role="tablist"
                aria-label="Filter review list"
                className="inline-flex items-center gap-1 rounded-xl border border-border-subtle bg-canvas p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={reviewFilter === 'all'}
                  onClick={() => {
                    setReviewFilter('all');
                    setReviewPage(1);
                  }}
                  className={[
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-200 cursor-pointer tabular-nums',
                    reviewFilter === 'all'
                      ? 'bg-surface-elevated text-ink-primary'
                      : 'text-ink-secondary hover:text-ink-primary',
                  ].join(' ')}
                >
                  All ({reviewSummary.total})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={reviewFilter === 'attention'}
                  onClick={() => {
                    setReviewFilter('attention');
                    setReviewPage(1);
                  }}
                  className={[
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors duration-200 cursor-pointer tabular-nums',
                    reviewFilter === 'attention'
                      ? 'bg-surface-elevated text-amber-300'
                      : 'text-ink-secondary hover:text-ink-primary',
                  ].join(' ')}
                >
                  Needs attention ({reviewSummary.needsAttentionCount})
                </button>
              </div>
            </div>

            {/* Marks for all + Seconds for all + Apply to all + Select all ready + Save */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border-subtle pt-5">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label
                    htmlFor="marks-for-all"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Marks for all
                  </label>
                  <input
                    id="marks-for-all"
                    type="number"
                    min={0}
                    step={1}
                    value={marksForAll}
                    onChange={(e) => setMarksForAll(e.target.value)}
                    className="mt-1.5 block h-9 w-24 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="seconds-for-all"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Seconds for all
                  </label>
                  <input
                    id="seconds-for-all"
                    type="number"
                    min={5}
                    max={600}
                    step={1}
                    value={secondsForAll}
                    onChange={(e) => setSecondsForAll(e.target.value)}
                    className="mt-1.5 block h-9 w-28 rounded-xl border border-border-subtle bg-canvas px-3 text-sm text-ink-primary tabular-nums focus:border-accent focus-visible:outline-none"
                  />
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleApplyToAll}
                >
                  Apply to all
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleSelectAllReady}
                >
                  Select all ready
                </Button>
              </div>

              <div className="flex flex-col items-end gap-2">
                <div className="flex items-center gap-2.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={savingDrafts}
                    onClick={() => {
                      setDrafts([]);
                      setSelectedIds(new Set());
                      setSaveDraftsError(null);
                    }}
                  >
                    Clear list
                  </Button>
                  <Button
                    variant="primary"
                    size="lg"
                    loading={savingDrafts}
                    disabled={reviewSummary.selectedValidCount === 0 || savingDrafts}
                    onClick={() => void handleSaveDrafts()}
                    data-testid="save-selected-questions-btn"
                  >
                    {savingDrafts
                      ? 'Saving...'
                      : `Save ${reviewSummary.selectedValidCount} ${reviewSummary.selectedValidCount === 1 ? 'question' : 'questions'}`}
                  </Button>
                </div>

                {saveDraftsError && (
                  <p
                    role="alert"
                    data-testid="save-questions-error"
                    className="max-w-md text-right text-xs leading-relaxed text-ink-muted"
                  >
                    {saveDraftsError}
                  </p>
                )}
              </div>
            </div>

            {/* Batch save progress bar */}
            {savingDrafts && saveProgress && (
              <div className="space-y-2 pt-1" role="status" aria-live="polite">
                <div className="flex items-center justify-between text-xs text-ink-secondary tabular-nums">
                  <span>
                    Saving {saveProgress.saved} of {saveProgress.total} questions...
                  </span>
                  <span>{progressPercent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-200"
                    style={{ width: `${Math.max(4, progressPercent)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Review cards */}
          {filteredDraftMeta.length === 0 ? (
            <div className="arena-card px-6 py-10 text-center text-sm text-ink-secondary">
              All questions in the review list are ready to save.
            </div>
          ) : (
            <div className="space-y-4">
              {paginatedDraftMeta.map((meta) => (
                <ReviewQuestionCard
                  key={meta.draft.tempId}
                  draft={meta.draft}
                  displayNumber={meta.displayNumber}
                  validation={meta.validation}
                  isDuplicate={meta.isDuplicate}
                  selected={selectedIds.has(meta.draft.tempId)}
                  onToggleSelect={handleToggleSelect}
                  onUpdate={handleUpdateDraft}
                  onRemove={handleRemoveDraft}
                />
              ))}

              {totalReviewPages > 1 && (
                <div className="flex items-center justify-between rounded-2xl border border-border-subtle bg-surface px-5 py-3.5 text-sm">
                  <span className="text-ink-secondary tabular-nums">
                    Showing {(safeReviewPage - 1) * REVIEW_PAGE_SIZE + 1}–
                    {Math.min(
                      safeReviewPage * REVIEW_PAGE_SIZE,
                      filteredDraftMeta.length,
                    )}{' '}
                    of {filteredDraftMeta.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={safeReviewPage <= 1}
                      onClick={() => setReviewPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={safeReviewPage >= totalReviewPages}
                      onClick={() =>
                        setReviewPage((p) => Math.min(totalReviewPages, p + 1))
                      }
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SAVED QUESTIONS SECTION */}
      <section aria-label="Saved questions" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-ink-primary tabular-nums">
            Saved questions ({savedQuestions.length})
          </h2>

          {savedQuestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search saved questions..."
                  aria-label="Search saved questions"
                  className="h-9 w-60 rounded-xl border border-border-subtle bg-surface pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                />
              </div>

              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => {
                  setDeleteAllConfirmText('');
                  setDeleteAllOpen(true);
                }}
                className="text-ink-muted hover:text-red-400"
              >
                Delete all questions
              </Button>
            </div>
          )}
        </div>

        {savedQuestions.length === 0 ? (
          <div className="arena-card flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-elevated text-ink-muted">
              <FileQuestion className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-medium text-ink-primary">
              No saved questions yet
            </p>
            <p className="mt-1 max-w-sm text-xs text-ink-secondary">
              Paste text, upload a spreadsheet or document, scan a photo, or add questions one by one above.
            </p>
          </div>
        ) : filteredSavedQuestions.length === 0 ? (
          <div className="arena-card px-6 py-12 text-center text-sm text-ink-secondary">
            No saved questions match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="arena-card divide-y divide-border-subtle">
            {filteredSavedQuestions.map((q, index) => (
              <div
                key={q.id}
                className="flex flex-col gap-3 p-5 transition-colors duration-200 hover:bg-surface-elevated/35 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="text-sm font-medium leading-relaxed text-ink-primary">
                    <span className="mr-2 text-ink-muted tabular-nums">
                      {index + 1}.
                    </span>
                    {q.prompt}
                  </p>

                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink-secondary">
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
                          {isAnswer ? ' ✓' : ''}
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

      {/* Confirm Delete Single Saved Question Modal */}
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
          <p className="mt-3 rounded-xl border border-border-subtle bg-canvas p-3 text-sm text-ink-primary">
            {deletingQuestion.prompt}
          </p>
        )}
      </Modal>

      {/* Strong Confirmation Modal for Delete All Questions */}
      <Modal
        open={deleteAllOpen}
        onClose={deletingAllBusy ? () => {} : () => setDeleteAllOpen(false)}
        title="Delete all questions?"
        description="This action cannot be undone."
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDeleteAllOpen(false)}
              disabled={deletingAllBusy}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deletingAllBusy}
              disabled={
                deleteAllConfirmText.trim().toUpperCase() !== 'DELETE' ||
                deletingAllBusy
              }
              onClick={() => void handleConfirmDeleteAll()}
            >
              {deletingAllBusy ? 'Deleting all...' : 'Delete all questions'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink-secondary">
            You are about to permanently remove all{' '}
            <span className="font-semibold text-ink-primary tabular-nums">
              {savedQuestions.length}
            </span>{' '}
            saved questions from{' '}
            <span className="font-semibold text-ink-primary">
              {competition.name}
            </span>
            .
          </p>
          <div>
            <label
              htmlFor="confirm-delete-all-input"
              className="block text-xs font-medium text-ink-secondary"
            >
              Type DELETE to confirm
            </label>
            <input
              id="confirm-delete-all-input"
              type="text"
              autoComplete="off"
              value={deleteAllConfirmText}
              onChange={(e) => setDeleteAllConfirmText(e.target.value)}
              placeholder="DELETE"
              className="mt-2 block h-10 w-full rounded-xl border border-border-strong bg-canvas px-3.5 font-mono text-sm uppercase tracking-wider text-ink-primary placeholder:text-ink-muted focus:border-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
