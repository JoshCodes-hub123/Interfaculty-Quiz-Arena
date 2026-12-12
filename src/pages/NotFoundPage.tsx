import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export interface NotFoundPageProps {
  embedded?: boolean;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  embedded = false,
}) => {
  return (
    <main
      className={
        embedded
          ? 'flex items-center justify-center py-20 text-ink-primary'
          : 'flex min-h-screen items-center justify-center bg-canvas px-6 py-12 text-ink-primary'
      }
    >
      <section className="w-full max-w-md rounded-2xl bg-surface p-8 text-center">
        <h1 className="text-2xl font-bold text-ink-primary">Page not found</h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
          We couldn&apos;t find the page you were looking for. Head back to the
          dashboard or open the participant screen.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/admin"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <Link
            to="/play"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-surface-elevated px-4 text-sm font-medium text-ink-primary transition-colors hover:bg-surface-hover whitespace-nowrap shrink-0"
          >
            Open Participant Screen
          </Link>
        </div>
      </section>
    </main>
  );
};
