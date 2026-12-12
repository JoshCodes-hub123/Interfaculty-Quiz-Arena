import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Check, LogOut, Menu, X } from 'lucide-react';
import { Button, useToast } from '../../components';
import { useCompetition } from './CompetitionContext';
import { useAdmin } from './useAdmin';

interface StepNavItem {
  number: number;
  label: string;
  to: string;
  key: 'competition' | 'questions' | 'participants' | 'goLive';
}

export const ORGANISER_STEPS: StepNavItem[] = [
  { number: 1, label: 'Competition', to: '/admin/competition', key: 'competition' },
  { number: 2, label: 'Questions', to: '/admin/questions', key: 'questions' },
  { number: 3, label: 'Participants', to: '/admin/participants', key: 'participants' },
  { number: 4, label: 'Go live', to: '/admin/go-live', key: 'goLive' },
];

export const AdminLayout: React.FC = () => {
  const { user, signOut } = useAdmin();
  const { stepsDone, pendingRequests } = useCompetition();
  const toast = useToast();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await signOut();
      toast.info('Signed out', 'You have been signed out.');
      navigate('/login', { replace: true });
    } catch {
      toast.error('Could not sign out', 'Please try again.');
    } finally {
      setSigningOut(false);
    }
  };

  const renderStepLinks = (onNavigate?: () => void) => (
    <nav aria-label="Setup steps" className="flex-1 space-y-1.5 px-3 py-5">
      {ORGANISER_STEPS.map((step) => {
        const done = stepsDone[step.key];
        const waitingCount =
          step.key === 'participants' ? pendingRequests.length : 0;

        return (
          <NavLink
            key={step.to}
            to={step.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                isActive
                  ? 'bg-accent-subtle text-ink-primary'
                  : 'text-ink-secondary hover:bg-surface-elevated hover:text-ink-primary',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className={[
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                      done
                        ? 'bg-success-subtle text-emerald-400'
                        : isActive
                          ? 'bg-accent text-white'
                          : 'bg-surface-elevated text-ink-muted',
                    ].join(' ')}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : step.number}
                  </span>
                  <span className="truncate">{step.label}</span>
                </span>

                {waitingCount > 0 && (
                  <span className="text-xs font-semibold text-accent tabular-nums">
                    {waitingCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  const renderSidebarFooter = () => (
    <div className="border-t border-border-subtle p-4">
      <p
        className="mb-3 truncate px-1 text-xs text-ink-muted"
        title={user?.email ?? ''}
      >
        {user?.email ?? 'Organiser'}
      </p>
      <Button
        variant="ghost"
        size="sm"
        fullWidth
        loading={signingOut}
        leftIcon={<LogOut className="h-4 w-4" />}
        onClick={handleLogout}
        className="justify-start px-3 text-ink-secondary hover:text-ink-primary"
      >
        {signingOut ? 'Signing out...' : 'Log out'}
      </Button>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink-primary">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border-subtle bg-surface lg:flex">
        <div className="flex h-16 items-center px-6">
          <Link
            to="/admin"
            className="text-base font-semibold tracking-tight text-ink-primary transition-colors hover:text-accent whitespace-nowrap truncate"
          >
            Quiz Arena
          </Link>
        </div>

        {renderStepLinks()}
        {renderSidebarFooter()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/70"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-surface">
            <div className="flex h-16 items-center justify-between px-6">
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="text-base font-semibold tracking-tight text-ink-primary truncate"
              >
                Quiz Arena
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-elevated hover:text-ink-primary cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {renderStepLinks(() => setMobileMenuOpen(false))}
            {renderSidebarFooter()}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border-subtle bg-canvas/95 px-4 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface hover:text-ink-primary cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <Link to="/admin" className="text-sm font-semibold text-ink-primary">
            Quiz Arena
          </Link>
        </header>

        <main className="flex-1 px-6 pt-8 pb-24 sm:px-10 sm:pt-10 lg:px-12 lg:pt-12">
          <div className="mx-auto w-full max-w-4xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};
