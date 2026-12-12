import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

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
          : 'flex min-h-screen items-center justify-center px-6 py-12 text-ink-primary'
      }
    >
      <section className="arena-card w-full max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink-primary">
          Page not found
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
          We couldn&apos;t find the page you were looking for. Head back to the
          join screen or open the organiser view.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/play"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover whitespace-nowrap shrink-0"
          >
            Join a quiz
          </Link>
          <Link
            to="/admin"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface-elevated px-4 text-sm font-medium text-ink-primary transition-colors duration-200 hover:bg-surface-hover whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Organiser home</span>
          </Link>
        </div>
      </section>
    </main>
  );
};
