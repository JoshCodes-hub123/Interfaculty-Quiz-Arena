import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { Button, Spinner } from '../../components';
import { resolvePostLoginRoute, validateLoginInput } from '../../lib/authUtils';
import { useAdmin } from './useAdmin';

interface LoginLocationState {
  from?: string;
}

export const LoginPage: React.FC = () => {
  const { isAdmin, loading: authLoading, error: authError, signIn, clearError } =
    useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LoginLocationState | null) ?? null;
  const targetRoute = resolvePostLoginRoute(state?.from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && isAdmin) {
      navigate(targetRoute, { replace: true });
    }
  }, [authLoading, isAdmin, navigate, targetRoute]);

  const activeError = submitError || authError;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    clearError();

    const validation = validateLoginInput(email, password);
    setEmailError(validation.emailError);
    setPasswordError(validation.passwordError);

    if (!validation.valid) {
      return;
    }

    setSubmitting(true);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (!result.ok) {
      setSubmitError(result.error || 'Could not sign you in. Please try again.');
      return;
    }

    navigate(targetRoute, { replace: true });
  };

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <div className="flex flex-col items-center gap-4">
          <Spinner size="lg" />
          <p className="text-sm text-ink-secondary">Checking your sign-in...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col justify-between px-6 py-8 sm:px-10">
      <header className="flex items-center justify-between">
        <span className="font-display text-base font-bold tracking-tight text-ink-primary whitespace-nowrap">
          Interfaculty Quiz Arena
        </span>
        <Link
          to="/play"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary transition-colors duration-200 hover:text-ink-primary whitespace-nowrap"
        >
          <span>Participant Screen</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </header>

      <section className="mx-auto my-auto w-full max-w-sm py-12">
        <div className="text-center">
          <h1 className="font-display text-3xl font-bold text-ink-primary">
            Organiser Sign In
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Sign in with your organiser account to manage the quiz.
          </p>
        </div>

        {activeError && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-red-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
              aria-hidden="true"
            />
            <span>{activeError}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          noValidate
          className="arena-card mt-6 space-y-5 p-6 sm:p-8"
        >
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-ink-primary"
            >
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (emailError) setEmailError(null);
                if (submitError) setSubmitError(null);
              }}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'login-email-error' : undefined}
              placeholder="organiser@university.edu"
              className={[
                'mt-2 block h-11 w-full rounded-xl border bg-canvas px-3.5 text-sm text-ink-primary placeholder:text-ink-muted',
                'transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                emailError
                  ? 'border-danger'
                  : 'border-border-subtle focus:border-accent',
              ].join(' ')}
            />
            {emailError && (
              <p
                id="login-email-error"
                className="mt-1.5 text-xs text-red-400"
              >
                {emailError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-ink-primary"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (passwordError) setPasswordError(null);
                if (submitError) setSubmitError(null);
              }}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={
                passwordError ? 'login-password-error' : undefined
              }
              placeholder="Enter your password"
              className={[
                'mt-2 block h-11 w-full rounded-xl border bg-canvas px-3.5 text-sm text-ink-primary placeholder:text-ink-muted',
                'transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                passwordError
                  ? 'border-danger'
                  : 'border-border-subtle focus:border-accent',
              ].join(' ')}
            />
            {passwordError && (
              <p
                id="login-password-error"
                className="mt-1.5 text-xs text-red-400"
              >
                {passwordError}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={submitting}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </section>

      <div aria-hidden="true" className="h-4" />
    </main>
  );
};
