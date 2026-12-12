import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { supabaseEnv } from '../lib/supabase';
import { Button } from './Button';

export const SupabaseConfigError: React.FC = () => {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-6 py-12">
      <section
        role="alert"
        className="w-full max-w-xl rounded-2xl bg-surface p-8 sm:p-10"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger-subtle text-red-400">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-ink-primary">
              Connection details missing
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
              Interfaculty Quiz Arena needs your Supabase project details before
              it can open.
            </p>
          </div>
        </div>

        <ul className="mt-6 space-y-2 rounded-xl bg-canvas px-4 py-4 text-sm text-red-300">
          {supabaseEnv.issues.map((issue) => (
            <li key={issue} className="flex items-start gap-2">
              <span aria-hidden="true" className="text-red-400">
                &bull;
              </span>
              <span>{issue}</span>
            </li>
          ))}
        </ul>

        <div className="mt-6 space-y-3 text-sm text-ink-secondary">
          <p>
            Add these two settings to your <code>.env</code> file, then restart
            the app:
          </p>
          <pre className="overflow-x-auto rounded-xl bg-canvas p-4 text-xs leading-relaxed text-ink-primary">
            {`VITE_SUPABASE_URL="https://your-project-ref.supabase.co"\nVITE_SUPABASE_ANON_KEY="your-public-anon-key"`}
          </pre>
        </div>

        <div className="mt-7">
          <Button
            variant="primary"
            leftIcon={<RotateCcw className="h-4 w-4" />}
            onClick={() => window.location.reload()}
          >
            Try again
          </Button>
        </div>
      </section>
    </main>
  );
};
