import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, DoorOpen, FileQuestion, Play, Radio } from 'lucide-react';
import { Button, Spinner, useToast } from '../../../components';
import {
  saveMainRoundSetup,
  updateCompetitionSettings,
} from '../../../lib/competitionService';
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

  const isGameMode = competition?.mode === 'game';
  const maxGameQuestions = Math.min(questions.length, 100);
  const maxAllowedQuestions = isGameMode ? maxGameQuestions : questions.length;

  const [questionCount, setQuestionCount] = useState<string>('');
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<string>(
    String(defaultSeconds),
  );
  const [revealSeconds, setRevealSeconds] = useState<string>('5');
  const [leaderboardSeconds, setLeaderboardSeconds] = useState<string>('6');
  const [autoPlay, setAutoPlay] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<
    null | 'teams' | 'lobby' | 'start'
  >(null);

  useEffect(() => {
    if (maxAllowedQuestions > 0 && questionCount === '') {
      setQuestionCount(String(maxAllowedQuestions));
    } else if (
      maxAllowedQuestions > 0 &&
      Number(questionCount) > maxAllowedQuestions
    ) {
      setQuestionCount(String(maxAllowedQuestions));
    }
  }, [maxAllowedQuestions, questionCount]);

  useEffect(() => {
    setSecondsPerQuestion(String(defaultSeconds));
  }, [defaultSeconds]);

  useEffect(() => {
    if (!competition) return;
    setRevealSeconds(String(competition.reveal_seconds ?? 5));
    setLeaderboardSeconds(String(competition.leaderboard_seconds ?? 6));
    setAutoPlay(competition.auto_play ?? true);
  }, [
    competition?.id,
    competition?.reveal_seconds,
    competition?.leaderboard_seconds,
    competition?.auto_play,
  ]);

  const validateAndSave = async (
    target: 'teams' | 'lobby' | 'start',
  ): Promise<void> => {
    if (!competition) return;
    setFormError(null);

    const parsedCount = Number(questionCount);
    const parsedSeconds = Number(secondsPerQuestion);

    if (!Number.isInteger(parsedCount) || parsedCount < 1) {
      setFormError('Choose a whole number of at least 1 question.');
      return;
    }

    if (parsedCount > maxAllowedQuestions) {
      setFormError(
        isGameMode && questions.length > 100
          ? 'You can play up to 100 questions in one game.'
          : `You only have ${questions.length} saved ${questions.length === 1 ? 'question' : 'questions'}.`,
      );
      return;
    }

    if (
      !Number.isInteger(parsedSeconds) ||
      parsedSeconds < 5 ||
      parsedSeconds > 600
    ) {
      setFormError(
        'Seconds per question must be a whole number between 5 and 600.',
      );
      return;
    }

    let parsedReveal = 5;
    let parsedLeaderboard = 6;
    if (isGameMode) {
      parsedReveal = Number(revealSeconds);
      parsedLeaderboard = Number(leaderboardSeconds);

      if (
        !Number.isInteger(parsedReveal) ||
        parsedReveal < 1 ||
        parsedReveal > 60
      ) {
        setFormError(
          'Show answers for must be a whole number between 1 and 60 seconds.',
        );
        return;
      }
      if (
        !Number.isInteger(parsedLeaderboard) ||
        parsedLeaderboard < 1 ||
        parsedLeaderboard > 60
      ) {
        setFormError(
          'Show leaderboard for must be a whole number between 1 and 60 seconds.',
        );
        return;
      }
    }

    setSavingAction(target);
    try {
      setDefaultSeconds(parsedSeconds);

      if (isGameMode) {
        await updateCompetitionSettings(competition.id, {
          reveal_seconds: parsedReveal,
          leaderboard_seconds: parsedLeaderboard,
          auto_play: autoPlay,
        });
      }

      const result = await saveMainRoundSetup(
        competition.id,
        questions,
        parsedCount,
        parsedSeconds,
      );

      await adminSetDisplay(competition.id, 'waiting', null);
      await refresh();

      if (target === 'start') {
        toast.success('Starting the game!');
        navigate('/admin/live?autostart=1');
        return;
      }

      if (result.skippedReplacingBecauseScored) {
        toast.info(
          isGameMode ? 'Lobby opened' : 'Waiting room opened',
          'Existing scores were kept and seconds per question were updated.',
        );
      } else {
        toast.success(isGameMode ? 'Lobby opened' : 'Waiting room opened');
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
      setSavingAction(null);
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
            Choose how many questions to play and set your timing.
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
            Choose how many questions to play and set your timing.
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

  const busy = savingAction !== null;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
          Go live
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          {isGameMode
            ? 'Set the pacing for your live game, open the lobby for players, and start when ready.'
            : 'Choose how many questions to play and how long contestants have, then start the quiz.'}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void validateAndSave(isGameMode ? 'start' : 'teams');
        }}
        className="arena-card max-w-lg space-y-6 p-6 sm:p-8"
      >
        {hasScores && (
          <div className="rounded-xl border border-amber-400/25 bg-warning-subtle px-4 py-3 text-sm text-amber-200">
            Scores have already been recorded for this quiz, so the existing
            question order will stay locked.
          </div>
        )}

        <div>
          <label
            htmlFor="go-live-count"
            className="block text-sm font-medium text-ink-primary"
          >
            How many questions
          </label>
          <input
            id="go-live-count"
            type="number"
            min={1}
            max={maxAllowedQuestions}
            step={1}
            required
            value={questionCount}
            onChange={(e) => setQuestionCount(e.target.value)}
            className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas/80 px-4 font-display text-lg font-semibold text-ink-primary tabular-nums transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
            Up to {maxAllowedQuestions} saved{' '}
            {maxAllowedQuestions === 1 ? 'question' : 'questions'}
            {isGameMode && questions.length > 100 ? ' (max 100 per game)' : ''}.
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

        {isGameMode && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="go-live-reveal-seconds"
                  className="block text-sm font-medium text-ink-primary"
                >
                  Show answers for (seconds)
                </label>
                <input
                  id="go-live-reveal-seconds"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={revealSeconds}
                  onChange={(e) => setRevealSeconds(e.target.value)}
                  className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas/80 px-4 font-display text-lg font-semibold text-ink-primary tabular-nums transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </div>

              <div>
                <label
                  htmlFor="go-live-leaderboard-seconds"
                  className="block text-sm font-medium text-ink-primary"
                >
                  Show leaderboard for (seconds)
                </label>
                <input
                  id="go-live-leaderboard-seconds"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={leaderboardSeconds}
                  onChange={(e) => setLeaderboardSeconds(e.target.value)}
                  className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas/80 px-4 font-display text-lg font-semibold text-ink-primary tabular-nums transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-border-subtle bg-canvas/75 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-ink-primary">
                  Auto-play
                </p>
                <p className="text-xs text-ink-muted">
                  Automatically moves from each question to answers, leaderboard,
                  and the next question.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoPlay}
                aria-label="Auto-play"
                data-testid="go-live-autoplay-switch"
                disabled={busy}
                onClick={() => setAutoPlay((prev) => !prev)}
                className={[
                  'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
                  autoPlay
                    ? 'bg-accent'
                    : 'border border-border-strong bg-surface-elevated',
                ].join(' ')}
              >
                <span
                  aria-hidden="true"
                  className={[
                    'inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200',
                    autoPlay ? 'translate-x-6' : 'translate-x-1',
                  ].join(' ')}
                />
              </button>
            </div>
          </>
        )}

        <div className="space-y-3 pt-2">
          {isGameMode ? (
            <>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={savingAction === 'start'}
                disabled={busy}
                leftIcon={<Play className="h-5 w-5" />}
                className="h-13 text-base"
              >
                {savingAction === 'start' ? 'Starting game...' : 'Start game'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                loading={savingAction === 'lobby'}
                disabled={busy}
                leftIcon={<DoorOpen className="h-4 w-4" />}
                onClick={() => void validateAndSave('lobby')}
                className="h-11 text-sm"
              >
                {savingAction === 'lobby' ? 'Opening lobby...' : 'Open lobby'}
              </Button>
            </>
          ) : (
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={savingAction === 'teams'}
              disabled={busy}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              className="h-12 text-base"
            >
              {savingAction === 'teams' ? 'Starting quiz...' : 'Start quiz'}
            </Button>
          )}

          {formError && (
            <p role="alert" className="text-xs leading-relaxed text-red-300">
              {formError}
            </p>
          )}
        </div>
      </form>
    </div>
  );
};
