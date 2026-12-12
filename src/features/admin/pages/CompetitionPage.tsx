import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { Button, Modal, QrCodeCard, Spinner, useToast } from '../../../components';
import {
  createCompetitionWithFaculties,
  createGameCompetition,
  deleteCompetition,
  updateCompetitionAndFaculties,
  updateCompetitionSettings,
} from '../../../lib/competitionService';
import { parseFacultiesList } from '../../../lib/questionParser';
import type { CompetitionMode } from '../../../lib/types';
import { useCompetition } from '../CompetitionContext';

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }

  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const CompetitionPage: React.FC = () => {
  const { competition, faculties, loading, error, refresh } = useCompetition();
  const toast = useToast();

  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [selectedType, setSelectedType] = useState<CompetitionMode>('game');
  const [nameInput, setNameInput] = useState('');
  const [facultiesInput, setFacultiesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isGameMode = competition?.mode === 'game';

  const siteOrigin = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  }, []);

  const displayAddress = useMemo(() => {
    return siteOrigin.replace(/^https?:\/\//i, '');
  }, [siteOrigin]);

  const joinLink = useMemo(() => {
    if (!competition?.join_code || !siteOrigin) return '';
    return `${siteOrigin}/play?code=${encodeURIComponent(competition.join_code)}`;
  }, [competition?.join_code, siteOrigin]);

  const openCreateModal = (initialType: CompetitionMode = 'game') => {
    setSelectedType(initialType);
    setNameInput('');
    setFacultiesInput('');
    setFormError(null);
    setModalMode('create');
  };

  const openEditModal = () => {
    if (!competition) return;
    setSelectedType(competition.mode);
    setNameInput(competition.name);
    setFacultiesInput(faculties.map((f) => f.name).join('\n'));
    setFormError(null);
    setModalMode('edit');
  };

  const closeModal = () => {
    if (saving) return;
    setModalMode(null);
    setFormError(null);
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedName = nameInput.trim();

    if (!trimmedName) {
      setFormError(
        selectedType === 'game'
          ? 'Please enter a game name.'
          : 'Please enter a competition name.',
      );
      return;
    }

    if (selectedType === 'teams') {
      const parsedFaculties = parseFacultiesList(facultiesInput);
      if (parsedFaculties.length === 0) {
        setFormError('Please enter at least one faculty, one per line.');
        return;
      }

      setSaving(true);
      try {
        if (modalMode === 'create') {
          await createCompetitionWithFaculties(trimmedName, parsedFaculties);
          await refresh();
          toast.success(
            'Competition created',
            'Share the join code with your contestants.',
          );
        } else if (modalMode === 'edit' && competition) {
          await updateCompetitionAndFaculties(
            competition.id,
            trimmedName,
            parsedFaculties,
            faculties,
          );
          await refresh();
          toast.success('Changes saved', 'Your competition details are updated.');
        }
        setModalMode(null);
      } catch (err) {
        console.error('[QuizArena] Save competition failed:', err);
        setFormError(
          err instanceof Error
            ? err.message
            : 'Could not save right now. Please try again.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    // Game mode: only game name required
    setSaving(true);
    try {
      if (modalMode === 'create') {
        await createGameCompetition(trimmedName);
        await refresh();
        toast.success(
          'Game created',
          'Share the site address or QR code so players can join with their name.',
        );
      } else if (modalMode === 'edit' && competition) {
        await updateCompetitionSettings(competition.id, { name: trimmedName });
        await refresh();
        toast.success('Changes saved', 'Your game name is updated.');
      }
      setModalMode(null);
    } catch (err) {
      console.error('[QuizArena] Save game failed:', err);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not save right now. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = async () => {
    if (!competition?.join_code) return;
    const ok = await copyTextToClipboard(competition.join_code);
    if (ok) {
      setCopiedCode(true);
      toast.success('Join code copied');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } else {
      toast.error('Could not copy', 'Select the code and copy it manually.');
    }
  };

  const handleCopyLink = async () => {
    if (!joinLink) return;
    const ok = await copyTextToClipboard(joinLink);
    if (ok) {
      setCopiedLink(true);
      toast.success('Join link copied');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } else {
      toast.error('Could not copy', 'Select the link and copy it manually.');
    }
  };

  const handleCopyOrigin = async () => {
    if (!siteOrigin) return;
    const ok = await copyTextToClipboard(siteOrigin);
    if (ok) {
      setCopiedOrigin(true);
      toast.success('Site address copied');
      window.setTimeout(() => setCopiedOrigin(false), 2000);
    } else {
      toast.error('Could not copy', 'Select the address and copy it manually.');
    }
  };

  const handleDeleteCompetition = async () => {
    if (!competition) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteCompetition(competition.id);
      setConfirmDeleteOpen(false);
      await refresh();
      toast.info('Competition deleted', 'You can now create a new one.');
    } catch (err) {
      console.error('[QuizArena] Delete competition failed:', err);
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Could not delete this competition. Please try again.',
      );
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading competition..." />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink-primary">
            {competition ? competition.name : 'Competition'}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            {competition
              ? isGameMode
                ? 'Players visit this address or scan the QR code and join with just their name.'
                : 'Share this join code with contestants so they can request to join.'
              : 'Choose a live game for everyone to join by name, or teams with faculties and a join code.'}
          </p>
        </div>

        {competition && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Pencil className="h-3.5 w-3.5" />}
              onClick={openEditModal}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => openCreateModal('game')}
            >
              New
            </Button>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => {
                setDeleteError(null);
                setConfirmDeleteOpen(true);
              }}
              className="text-ink-muted hover:text-red-400"
            >
              Delete competition
            </Button>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-danger-subtle px-5 py-4 text-sm text-red-200"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            Try again
          </Button>
        </div>
      )}

      {!competition ? (
        <section className="arena-card flex flex-col items-center justify-center px-6 py-16 text-center sm:px-10">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-subtle text-accent-bright">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-semibold text-ink-primary">
            Start a new quiz
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-secondary">
            Run a fast live game where anyone joins with just a name, or a team
            competition with faculties and a join code.
          </p>

          <div className="mt-8 grid w-full max-w-lg gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="choose-game-mode-btn"
              onClick={() => openCreateModal('game')}
              className="flex flex-col items-start rounded-2xl border-2 border-accent/60 bg-accent-subtle/60 p-5 text-left transition-all duration-200 hover:border-accent hover:bg-accent-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Sparkles
                className="h-5 w-5 text-accent-bright"
                aria-hidden="true"
              />
              <span className="mt-3 font-display text-base font-bold text-white">
                Game
              </span>
              <span className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Players join with only a name. Runs like a live game show.
              </span>
            </button>

            <button
              type="button"
              data-testid="choose-teams-mode-btn"
              onClick={() => openCreateModal('teams')}
              className="flex flex-col items-start rounded-2xl border border-border-subtle bg-canvas/70 p-5 text-left transition-all duration-200 hover:border-border-strong hover:bg-surface-elevated cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Users
                className="h-5 w-5 text-ink-secondary"
                aria-hidden="true"
              />
              <span className="mt-3 font-display text-base font-bold text-white">
                Teams
              </span>
              <span className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Faculties, join code, and organiser approval.
              </span>
            </button>
          </div>
        </section>
      ) : isGameMode ? (
        /* GAME MODE: Huge site address + Copy button + QR code (no code, no faculties) */
        <section className="arena-card px-6 py-10 text-center sm:px-10">
          <p className="text-sm font-medium text-accent-light">
            Live game · Join address
          </p>

          <p
            data-testid="game-site-address"
            className="mt-3 break-all font-display text-2xl font-bold tracking-tight text-white sm:text-4xl select-all"
          >
            {displayAddress || siteOrigin}
          </p>

          <div className="mt-6 flex justify-center">
            <Button
              variant="primary"
              size="lg"
              leftIcon={
                copiedOrigin ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )
              }
              onClick={() => void handleCopyOrigin()}
              className="min-w-40"
            >
              {copiedOrigin ? 'Copied' : 'Copy address'}
            </Button>
          </div>

          {siteOrigin && (
            <div className="mt-8 flex flex-col items-center gap-3">
              <QrCodeCard
                value={siteOrigin}
                size={210}
                label={`QR code to join ${competition.name}`}
              />
              <p className="text-sm text-ink-secondary">
                Players scan this QR code or type the address above to join with
                their name.
              </p>
            </div>
          )}
        </section>
      ) : (
        /* TEAMS MODE: Existing huge monospace join code + link + faculties list */
        <div className="space-y-6">
          <section className="arena-card px-6 py-10 text-center sm:px-10">
            <p className="text-sm font-medium text-ink-secondary">Join code</p>
            <p
              data-testid="competition-join-code"
              className="mt-3 font-mono text-5xl font-bold tracking-[0.24em] text-white tabular-nums sm:text-6xl select-all"
            >
              {competition.join_code || '—'}
            </p>

            <div className="mt-7 flex justify-center">
              <Button
                variant="primary"
                size="lg"
                leftIcon={
                  copiedCode ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )
                }
                onClick={handleCopyCode}
                className="min-w-36"
              >
                {copiedCode ? 'Copied' : 'Copy'}
              </Button>
            </div>

            {joinLink && (
              <div className="mx-auto mt-8 flex max-w-xl flex-col items-center gap-3 rounded-xl border border-border-subtle bg-canvas px-4 py-3 sm:flex-row sm:justify-between">
                <div className="flex min-w-0 items-center gap-2.5 text-left">
                  <Link2
                    className="h-4 w-4 shrink-0 text-ink-muted"
                    aria-hidden="true"
                  />
                  <span
                    data-testid="competition-join-link"
                    className="truncate text-sm text-ink-secondary select-all"
                  >
                    {joinLink}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={
                    copiedLink ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                  onClick={handleCopyLink}
                >
                  {copiedLink ? 'Copied' : 'Copy link'}
                </Button>
              </div>
            )}
          </section>

          <section className="arena-card p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-semibold text-ink-primary">
                Faculties ({faculties.length})
              </h2>
            </div>

            {faculties.length === 0 ? (
              <p className="mt-4 text-sm text-ink-secondary">
                No faculties added yet. Click Edit above to add them.
              </p>
            ) : (
              <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {faculties.map((faculty) => (
                  <li
                    key={faculty.id}
                    className="rounded-xl border border-border-subtle bg-canvas px-4 py-3 text-sm font-medium text-ink-primary"
                  >
                    {faculty.name}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* Create / Edit Competition Modal */}
      <Modal
        open={modalMode !== null}
        onClose={closeModal}
        title={
          modalMode === 'edit'
            ? selectedType === 'game'
              ? 'Edit game'
              : 'Edit competition'
            : selectedType === 'game'
              ? 'Create a live game'
              : 'Create team competition'
        }
        description={
          modalMode === 'create' && competition
            ? 'Creating a new one will replace the current active quiz.'
            : undefined
        }
      >
        <form id="competition-form" onSubmit={handleSave} className="space-y-5">
          {modalMode === 'create' && (
            <div>
              <span className="block text-sm font-medium text-ink-primary">
                Quiz type
              </span>
              <div
                role="radiogroup"
                aria-label="Quiz type"
                className="mt-2 grid grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedType === 'game'}
                  onClick={() => {
                    setSelectedType('game');
                    setFormError(null);
                  }}
                  className={[
                    'rounded-xl border px-4 py-3 text-left transition-all duration-200 cursor-pointer',
                    selectedType === 'game'
                      ? 'border-accent bg-accent-subtle text-white'
                      : 'border-border-subtle bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink-primary',
                  ].join(' ')}
                >
                  <span className="block font-display text-sm font-bold">
                    Game
                  </span>
                  <span className="mt-0.5 block text-xs opacity-80">
                    Join with a name
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedType === 'teams'}
                  onClick={() => {
                    setSelectedType('teams');
                    setFormError(null);
                  }}
                  className={[
                    'rounded-xl border px-4 py-3 text-left transition-all duration-200 cursor-pointer',
                    selectedType === 'teams'
                      ? 'border-accent bg-accent-subtle text-white'
                      : 'border-border-subtle bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink-primary',
                  ].join(' ')}
                >
                  <span className="block font-display text-sm font-bold">
                    Teams
                  </span>
                  <span className="mt-0.5 block text-xs opacity-80">
                    Faculties and code
                  </span>
                </button>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="competition-name"
              className="block text-sm font-medium text-ink-primary"
            >
              {selectedType === 'game' ? 'Game name' : 'Competition name'}
            </label>
            <input
              id="competition-name"
              type="text"
              required
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={
                selectedType === 'game'
                  ? 'e.g. Friday Night Trivia'
                  : 'e.g. Annual Interfaculty Quiz 2026'
              }
              className="mt-2 block h-11 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>

          {selectedType === 'teams' && (
            <div>
              <label
                htmlFor="competition-faculties"
                className="block text-sm font-medium text-ink-primary"
              >
                Faculties (one per line)
              </label>
              <textarea
                id="competition-faculties"
                rows={7}
                required
                value={facultiesInput}
                onChange={(e) => setFacultiesInput(e.target.value)}
                placeholder={
                  'Faculty of Science\nFaculty of Engineering\nFaculty of Law\nFaculty of Arts'
                }
                className="mt-2 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-3 text-sm leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
              />
            </div>
          )}

          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-end gap-3">
              <Button
                variant="ghost"
                size="md"
                onClick={closeModal}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={saving}
              >
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </div>

            {formError && (
              <p
                role="alert"
                className="text-right text-xs leading-relaxed text-red-300"
              >
                {formError}
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* Delete Competition Confirmation Modal */}
      <Modal
        open={confirmDeleteOpen}
        onClose={deleting ? () => {} : () => setConfirmDeleteOpen(false)}
        title="Delete competition?"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setConfirmDeleteOpen(false)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void handleDeleteCompetition()}
            >
              {deleting ? 'Deleting...' : 'Delete competition'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-ink-secondary">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-ink-primary">
              {competition?.name}
            </span>
            ? This will remove all its questions, players, and scores
            permanently.
          </p>
          {deleteError && (
            <p role="alert" className="text-xs leading-relaxed text-red-300">
              {deleteError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
