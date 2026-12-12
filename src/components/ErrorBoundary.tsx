import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './Button';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled application error:', error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleResetRoute = (): void => {
    this.setState({ hasError: false, errorMessage: null });
    window.location.assign('/login');
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl bg-surface p-8 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-danger-subtle text-red-400">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>

          <h1 className="mt-5 text-xl font-semibold text-ink-primary">
            Something went wrong
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            The page ran into a problem. Reload to pick up where you left off —
            your quiz data is safe.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={this.handleReload}
            >
              Reload page
            </Button>
            <Button variant="secondary" onClick={this.handleResetRoute}>
              Back to sign in
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
