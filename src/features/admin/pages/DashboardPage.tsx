import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';
import { Button, Spinner } from '../../../components';
import { useCompetition } from '../CompetitionContext';
import { useAdmin } from '../useAdmin';

export const DashboardPage: React.FC = () => {
  const { user } = useAdmin();
  const {
    competition,
    faculties,
    questions,
    participants,
    pendingRequests,
    mainRoundQuestionCount,
    stepsDone,
    loading,
    error,
    refresh,
  } = useCompetition();

  const isGameMode = competition?.mode === 'game';

  const steps = [
    {
      number: 1,
      title: 'Competition',
      description: competition
        ? isGameMode
          ? `${competition.name} · Live game`
          : `${competition.name} · ${faculties.length} ${faculties.length === 1 ? 'faculty' : 'faculties'} · Code ${competition.join_code}`
        : 'Create a live game or a team competition.',
      to: '/admin/competition',
      done: stepsDone.competition,
    },
    {
      number: 2,
      title: 'Questions',
      description:
        questions.length > 0
          ? `${questions.length} ${questions.length === 1 ? 'question' : 'questions'} saved`
          : 'Paste your questions, upload a file, or scan a photo.',
      to: '/admin/questions',
      done: stepsDone.questions,
    },
    {
      number: 3,
      title: isGameMode ? 'Players' : 'Participants',
      description: isGameMode
        ? participants.length > 0
          ? `${participants.length} ${participants.length === 1 ? 'player' : 'players'} joined`
          : 'See players as they join with their name.'
        : participants.length > 0 || pendingRequests.length > 0
          ? `${participants.length} in the competition${pendingRequests.length > 0 ? ` · ${pendingRequests.length} waiting` : ''}`
          : 'Accept contestants as they join with your code.',
      to: '/admin/participants',
      done: stepsDone.participants,
    },
    {
      number: 4,
      title: 'Go live',
      description:
        mainRoundQuestionCount > 0
          ? `${mainRoundQuestionCount} ${mainRoundQuestionCount === 1 ? 'question' : 'questions'} ready for live play`
          : 'Choose how many questions and timing settings.',
      to: '/admin/go-live',
      done: stepsDone.goLive,
    },
  ];

  const nextStep = steps.find((s) => !s.done) ?? steps[steps.length - 1];
  const primaryLabel = !stepsDone.competition
    ? 'Start with Competition'
    : !stepsDone.questions
      ? 'Continue to Questions'
      : !stepsDone.participants
        ? isGameMode
          ? 'Continue to Players'
          : 'Continue to Participants'
        : 'Go live';

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading your quiz..." />
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink-primary">
          Welcome back
        </h1>
        {user?.email && (
          <p className="mt-1.5 text-sm text-ink-muted">{user.email}</p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-danger/30 bg-danger-subtle px-5 py-4 text-sm text-red-200"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      )}

      <section
        aria-label="Quiz setup steps"
        className="arena-card p-6 sm:p-8"
      >
        <ol className="divide-y divide-border-subtle">
          {steps.map((step) => (
            <li key={step.number}>
              <Link
                to={step.to}
                className="group flex items-center justify-between gap-4 rounded-xl py-5 transition-colors duration-200 first:pt-1 last:pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <span
                    aria-hidden="true"
                    className={[
                      'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-semibold tabular-nums transition-colors duration-200',
                      step.done
                        ? 'bg-success-subtle text-emerald-400'
                        : 'border border-border-strong bg-canvas text-ink-secondary group-hover:border-accent/60 group-hover:text-ink-primary',
                    ].join(' ')}
                  >
                    {step.done ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      step.number
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-base font-semibold text-ink-primary transition-colors duration-200 group-hover:text-accent-bright">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-secondary">
                      {step.description}
                    </p>
                  </div>
                </div>

                <ChevronRight
                  className="h-5 w-5 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-ink-primary"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <div>
        <Link
          to={nextStep.to}
          className="inline-flex h-12 items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-accent px-7 text-base font-semibold text-white shadow-[0_8px_24px_-8px_rgba(99,102,241,0.65)] transition-all duration-200 hover:bg-accent-hover whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <span>{primaryLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
};
