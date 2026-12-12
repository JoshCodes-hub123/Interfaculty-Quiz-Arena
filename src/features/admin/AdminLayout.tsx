import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Check,
  FileQuestion,
  LogOut,
  Menu,
  Radio,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Button, useToast } from '../../components';
import { useCompetition } from './CompetitionContext';
import { useAdmin } from './useAdmin';

interface StepNavItem {
  number: number;
  label: string;
  to: string;
  key: 'competition' | 'questions' | 'participants' | 'goLive';
  icon: React.ComponentType<{ className?: string }>;
}

export const ORGANISER_STEPS: StepNavItem[] = [
  {
    number: 1,
    label: 'Competition',
    to: '/admin/competition',
    key: 'competition',
    icon: Trophy,
  },
  {
    number: 2,
    label: 'Questions',
    to: '/admin/questions',
    key: 'questions',
    icon: FileQuestion,
  },
  {
    number: 3,
    label: 'Participants',
    to: '/admin/participants',
    key: 'participants',
    icon: Users,
  },
  {
    number: 4,
    label: 'Go live',
    to: '/admin/go-live',
    key: 'goLive',
    icon: Radio,
  },
];

export const AdminLayout: React.FC = () => {
  const { user, signOut } = useAdmin();
  const { competition, stepsDone, pendingRequests } = useCompetition();
  const isGameMode = competition?.mode === 'game';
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
        const Icon = step.icon;
        const stepLabel =
          step.key === 'participants' && isGameMode ? 'Players' : step.label;
        const waitingCount =
          step.key === 'participants' && !isGameMode
            ? pendingRequests.length
            : 0;

        return (
          <NavLink
            key={step.to}
            to={step.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 whitespace-nowrap',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                isActive
                  ? 'bg-accent-subtle text-ink-primary'
                  : 'text-ink-secondary hover:bg-surface-elevated/70 hover:text-ink-primary',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={[
                      'h-4 w-4 shrink-0 transition-colors duration-200',
                      isActive
                        ? 'text-accent-bright'
                        : 'text-ink-muted group-hover:text-ink-primary',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <span className="truncate">{stepLabel}</span>
                </span>

                <span className="flex items-center gap-2 shrink-0">
                  {waitingCount > 0 && (
                    <span className="text-xs font-semibold text-accent-bright tabular-nums">
                      {waitingCount}
                    </span>
                  )}
                  {done && (
                    <Check
                      className="h-3.5 w-3.5 text-emerald-400"
                      aria-label="Completed"
                    />
                  )}
                </span>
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
    <div className="flex min-h-screen text-ink-primary">
      {/* Slim Desktop Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-border-subtle bg-surface/85 backdrop-blur-md lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link
            to="/admin"
            className="font-display text-base font-bold tracking-tight text-ink-primary transition-colors duration-200 hover:text-accent-bright whitespace-nowrap truncate"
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
            className="fixed inset-0 bg-[#040712]/75 backdrop-blur-sm"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[80vw] flex-col border-r border-border-subtle bg-surface shadow-[var(--shadow-modal)]">
            <div className="flex h-16 items-center justify-between px-5">
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="font-display text-base font-bold tracking-tight text-ink-primary truncate"
              >
                Quiz Arena
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-secondary transition-colors duration-200 hover:bg-surface-elevated hover:text-ink-primary cursor-pointer"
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
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border-subtle bg-canvas/90 px-4 backdrop-blur-md lg:hidden">
          <button
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink-secondary transition-colors duration-200 hover:bg-surface hover:text-ink-primary cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <Link
            to="/admin"
            className="font-display text-sm font-bold text-ink-primary"
          >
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
