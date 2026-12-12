import React, { useMemo, useState } from 'react';
import { Check, Copy, Link2, Pencil, Plus, Trash2, Trophy } from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '../../../components';
import {
  createCompetitionWithFaculties,
  deleteCompetition,
  updateCompetitionAndFaculties,
} from '../../../lib/competitionService';
import { parseFacultiesList } from '../../../lib/questionParser';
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
  const [nameInput, setNameInput] = useState('');
  const [facultiesInput, setFacultiesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const joinLink = useMemo(() => {
    if (!competition?.join_code) return '';
    return `${window.location.origin}/play?code=${encodeURIComponent(competition.join_code)}`;
  }, [competition?.join_code]);

  const openCreateModal = () => {
    setNameInput('');
    setFacultiesInput('');
    setFormError(null);
    setModalMode('create');
  };

  const openEditModal = () => {
    if (!competition) return;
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
    const parsedFaculties = parseFacultiesList(facultiesInput);

    if (!trimmedName) {
      setFormError('Please enter a competition name.');
      return;
    }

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

  const handleDeleteCompetition = async () => {
    if (!competition) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await deleteCompetition(competition.id);
      setConfirmDeleteOpen(false);
      await refresh();
      toast.info('Competition deleted', 'You can now create a new competition.');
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
              ? 'Share this join code with contestants so they can request to join.'
              : 'Set up your quiz name and the faculties taking part.'}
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
              onClick={openCreateModal}
            >
              New competition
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
        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-subtle text-accent-bright">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-semibold text-ink-primary">
            No competition yet
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-secondary">
            Create your competition and list the faculties taking part to get a
            join code for contestants.
          </p>
          <div className="mt-8">
            <Button
              variant="primary"
              size="lg"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={openCreateModal}
              className="h-12 px-7 text-base"
            >
              Create competition
            </Button>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Huge Monospace Join Code Card */}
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

          {/* Faculties List */}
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
          modalMode === 'edit' ? 'Edit competition' : 'Create competition'
        }
        description={
          modalMode === 'create' && competition
            ? 'Starting a new competition will replace the current active one.'
            : undefined
        }
      >
        <form id="competition-form" onSubmit={handleSave} className="space-y-5">
          <div>
            <label
              htmlFor="competition-name"
              className="block text-sm font-medium text-ink-primary"
            >
              Competition name
            </label>
            <input
              id="competition-name"
              type="text"
              required
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. Annual Interfaculty Quiz 2026"
              className="mt-2 block h-11 w-full rounded-xl border border-border-subtle bg-canvas px-3.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>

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
              placeholder={'Faculty of Science\nFaculty of Engineering\nFaculty of Law\nFaculty of Arts'}
              className="mt-2 block w-full rounded-xl border border-border-subtle bg-canvas px-3.5 py-3 text-sm leading-relaxed text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>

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
            ? This will remove all its faculties, questions, participants, and
            scores permanently.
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
