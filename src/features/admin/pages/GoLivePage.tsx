import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, FileQuestion, Radio } from 'lucide-react';
import { Button, Spinner, useToast } from '../../../components';
import { saveMainRoundSetup } from '../../../lib/competitionService';
import { adminSetDisplay } from '../../../lib/liveAdminService';
import { useCompetition } from '../CompetitionContext';

export const GoLivePage: React.FC = () => {
  const {
    competition,
    questions,
    defaultSeconds,
    hasScores,
    loading,
    refresh,
    setDefaultSeconds,
  } = useCompetition();
  const navigate = useNavigate();
  const toast = useToast();

  const [questionCount, setQuestionCount] = useState<string>('');
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<string>(
    String(defaultSeconds),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (questions.length > 0 && questionCount === '') {
      setQuestionCount(String(questions.length));
    } else if (questions.length > 0 && Number(questionCount) > questions.length) {
      setQuestionCount(String(questions.length));
    }
  }, [questions.length, questionCount]);

  useEffect(() => {
    setSecondsPerQuestion(String(defaultSeconds));
  }, [defaultSeconds]);

  const handleSaveAndOpen = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!competition) return;
    setFormError(null);

    const parsedCount = Number(questionCount);
    const parsedSeconds = Number(secondsPerQuestion);

    if (!Number.isInteger(parsedCount) || parsedCount < 1) {
      setFormError('Choose a whole number of at least 1 question.');
      return;
    }

    if (parsedCount > questions.length) {
      setFormError(
        `You only have ${questions.length} saved ${questions.length === 1 ? 'question' : 'questions'}.`,
      );
      return;
    }

    if (
      !Number.isInteger(parsedSeconds) ||
      parsedSeconds < 5 ||
      parsedSeconds > 600
    ) {
      setFormError('Seconds per question must be a whole number between 5 and 600.');
      return;
    }

    setSaving(true);
    try {
      setDefaultSeconds(parsedSeconds);
      const result = await saveMainRoundSetup(
        competition.id,
        questions,
        parsedCount,
        parsedSeconds,
      );
      await adminSetDisplay(competition.id, 'waiting', null);
      await refresh();

      if (result.skippedReplacingBecauseScored) {
        toast.info(
          'Waiting room opened',
          'Existing scores were kept and seconds per question were updated.',
        );
      } else {
        toast.success('Waiting room opened');
      }

      navigate('/admin/live');
    } catch (err) {
      console.error('[QuizArena] Save Go Live setup failed:', err);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not save your live settings. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading live setup..." />
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Go live
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Choose how many questions to play and how long contestants have.
          </p>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <Radio className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Set up your competition before going live.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Go live
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Choose how many questions to play and how long contestants have.
          </p>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <FileQuestion className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            No saved questions yet
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Add and save at least one question before opening live control.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/questions"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover"
            >
              Go to Questions
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
          Go live
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Choose how many questions to play and how long contestants have, then
          start the quiz.
        </p>
      </div>

      <form
        onSubmit={handleSaveAndOpen}
        className="arena-card max-w-lg space-y-6 p-6 sm:p-8"
      >
        {hasScores && (
          <div className="rounded-xl border border-amber-400/25 bg-warning-subtle px-4 py-3 text-sm text-amber-200">
            Scores have already been recorded for this competition, so the
            existing question order will stay locked.
          </div>
        )}

        <div>
          <label
            htmlFor="go-live-count"
            className="block text-sm font-medium text-ink-primary"
          >
            How many questions?
          </label>
          <input
            id="go-live-count"
            type="number"
            min={1}
            max={questions.length}
            step={1}
            required
            value={questionCount}
            onChange={(e) => setQuestionCount(e.target.value)}
            className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas/80 px-4 font-display text-lg font-semibold text-ink-primary tabular-nums transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            Up to {questions.length} saved{' '}
            {questions.length === 1 ? 'question' : 'questions'}.
          </p>
        </div>

        <div>
          <label
            htmlFor="go-live-seconds"
            className="block text-sm font-medium text-ink-primary"
          >
            Seconds per question
          </label>
          <input
            id="go-live-seconds"
            type="number"
            min={5}
            max={600}
            step={1}
            required
            value={secondsPerQuestion}
            onChange={(e) => setSecondsPerQuestion(e.target.value)}
            className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas/80 px-4 font-display text-lg font-semibold text-ink-primary tabular-nums transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </div>

        <div className="space-y-2 pt-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={saving}
            rightIcon={<ArrowRight className="h-4 w-4" />}
            className="h-12 text-base"
          >
            {saving ? 'Starting quiz...' : 'Start quiz'}
          </Button>

          {formError && (
            <p
              role="alert"
              className="text-xs leading-relaxed text-red-300"
            >
              {formError}
            </p>
          )}
        </div>
      </form>
    </div>
  );
};
