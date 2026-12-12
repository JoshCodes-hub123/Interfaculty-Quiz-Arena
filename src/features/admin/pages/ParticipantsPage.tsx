import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Trash2, UserCheck, Users, X } from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '../../../components';
import {
  acceptJoinRequest,
  rejectJoinRequest,
  removeParticipant,
  updateCompetitionSettings,
} from '../../../lib/competitionService';
import { supabase } from '../../../lib/supabase';
import type { Participant } from '../../../lib/types';
import { useCompetition } from '../CompetitionContext';

function extractOnlineIdsFromPresence(
  presenceState: Record<string, Array<Record<string, unknown>>>,
): Set<string> {
  const ids = new Set<string>();
  for (const [key, presences] of Object.entries(presenceState)) {
    if (key) ids.add(key);
    for (const meta of presences) {
      if (typeof meta.participant_id === 'string' && meta.participant_id) {
        ids.add(meta.participant_id);
      }
      if (typeof meta.user_id === 'string' && meta.user_id) {
        ids.add(meta.user_id);
      }
      if (typeof meta.id === 'string' && meta.id) {
        ids.add(meta.id);
      }
    }
  }
  return ids;
}

export const ParticipantsPage: React.FC = () => {
  const {
    competition,
    faculties,
    pendingRequests,
    participants,
    loading,
    refresh,
    refreshWaitingAndParticipants,
  } = useCompetition();
  const toast = useToast();

  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [acceptingAll, setAcceptingAll] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const [removingParticipant, setRemovingParticipant] =
    useState<Participant | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [togglingJoining, setTogglingJoining] = useState(false);

  const isGameMode = competition?.mode === 'game';

  const facultyNameById = useMemo(() => {
    const map = new Map<string, string>();
    faculties.forEach((f) => map.set(f.id, f.name));
    return map;
  }, [faculties]);

  const participantsByFaculty = useMemo(() => {
    const groups: Array<{ facultyId: string; facultyName: string; members: Participant[] }> =
      faculties.map((f) => ({
        facultyId: f.id,
        facultyName: f.name,
        members: participants.filter((p) => p.faculty_id === f.id),
      }));

    const unassigned = participants.filter(
      (p) => !p.faculty_id || !facultyNameById.has(p.faculty_id),
    );
    if (unassigned.length > 0) {
      groups.push({
        facultyId: 'unassigned',
        facultyName: 'Other',
        members: unassigned,
      });
    }

    return groups.filter((g) => g.members.length > 0);
  }, [faculties, participants, facultyNameById]);

  // Realtime subscription on join_requests + participants, Presence on competition channel,
  // plus refetch on reconnect, tab focus, and 3-second polling fallback.
  useEffect(() => {
    if (!competition?.id || !supabase) return;

    const client = supabase;
    const compId = competition.id;
    let active = true;

    const safeRefresh = () => {
      if (active) {
        void refreshWaitingAndParticipants();
      }
    };

    safeRefresh();

    const dbChannel = client
      .channel(`admin-join-requests-${compId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'join_requests',
          filter: `competition_id=eq.${compId}`,
        },
        safeRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'participants',
          filter: `competition_id=eq.${compId}`,
        },
        safeRefresh,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          safeRefresh();
        }
      });

    const presenceChannel = client.channel(`competition:${compId}`);
    const syncPresence = () => {
      if (!active) return;
      const state = presenceChannel.presenceState() as Record<
        string,
        Array<Record<string, unknown>>
      >;
      setOnlineIds(extractOnlineIdsFromPresence(state));
    };

    presenceChannel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        safeRefresh();
      }
    };

    const handleFocus = () => {
      safeRefresh();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    const pollTimer = window.setInterval(safeRefresh, 3000);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(pollTimer);
      void client.removeChannel(dbChannel);
      void client.removeChannel(presenceChannel);
    };
  }, [competition?.id, refreshWaitingAndParticipants]);

  const handleCopyCode = async () => {
    if (!competition?.join_code) return;
    try {
      await navigator.clipboard.writeText(competition.join_code);
      setCopiedCode(true);
      toast.success('Join code copied');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.error('Could not copy', 'Select the code and copy it manually.');
    }
  };

  const handleAccept = async (requestId: string) => {
    setRequestError(null);
    setBusyRequestId(requestId);
    try {
      await acceptJoinRequest(requestId);
      await refreshWaitingAndParticipants();
      toast.success('Participant accepted');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not accept this request.';
      setRequestError(message);
      toast.error(message);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleDecline = async (requestId: string) => {
    setRequestError(null);
    setBusyRequestId(requestId);
    try {
      await rejectJoinRequest(requestId);
      await refreshWaitingAndParticipants();
      toast.info('Request declined');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not decline this request.';
      setRequestError(message);
      toast.error(message);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleAcceptAll = async () => {
    if (pendingRequests.length === 0) return;
    setRequestError(null);
    setAcceptingAll(true);

    let accepted = 0;
    let firstError: string | null = null;

    for (const req of pendingRequests) {
      try {
        await acceptJoinRequest(req.id);
        accepted += 1;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Could not accept a request.';
        if (!firstError) firstError = msg;
      }
    }

    await refreshWaitingAndParticipants();
    setAcceptingAll(false);

    if (firstError) {
      setRequestError(firstError);
      if (accepted > 0) {
        toast.warning(
          `Accepted ${accepted} ${accepted === 1 ? 'participant' : 'participants'}`,
          firstError,
        );
      } else {
        toast.error(firstError);
      }
    } else if (accepted > 0) {
      toast.success(
        `Accepted ${accepted} ${accepted === 1 ? 'participant' : 'participants'}`,
      );
    }
  };

  const handleConfirmRemove = async () => {
    if (!removingParticipant) return;
    setRemovingBusy(true);
    try {
      await removeParticipant(removingParticipant);
      setRemovingParticipant(null);
      await refreshWaitingAndParticipants();
      toast.info(isGameMode ? 'Player removed' : 'Participant removed');
    } catch (err) {
      toast.error(
        isGameMode ? 'Could not remove player' : 'Could not remove participant',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setRemovingBusy(false);
    }
  };

  const handleToggleJoiningOpen = async () => {
    if (!competition || togglingJoining) return;
    const nextOpen = !competition.joining_open;
    setTogglingJoining(true);
    try {
      await updateCompetitionSettings(competition.id, {
        joining_open: nextOpen,
      });
      await refresh();
      toast.info(
        nextOpen ? 'New players can join' : 'New players paused',
        nextOpen
          ? 'Anyone with the address can now enter their name.'
          : 'People already in the game can keep playing.',
      );
    } catch (err) {
      toast.error(
        'Could not update setting',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setTogglingJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" label="Loading participants..." />
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Participants
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Accept contestants as they join your competition.
          </p>
        </div>

        <section className="arena-card flex flex-col items-center justify-center px-6 py-20 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Create your competition to get a join code that contestants can use.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_rgba(99,102,241,0.55)] transition-all duration-200 hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (isGameMode) {
    const onlineCount = participants.filter(
      (p) => onlineIds.has(p.id) || Boolean(p.user_id && onlineIds.has(p.user_id)),
    ).length;

    return (
      <div className="space-y-8">
        <div className="arena-card flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
              Players
            </h1>
            <p
              data-testid="players-total-count"
              className="mt-1.5 text-sm text-ink-secondary tabular-nums"
            >
              {participants.length}{' '}
              {participants.length === 1 ? 'player' : 'players'} joined
              {onlineCount > 0 ? ` · ${onlineCount} online now` : ''}
            </p>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border-subtle bg-canvas/80 px-4 py-3 sm:justify-end">
            <div>
              <p className="text-sm font-medium text-ink-primary">
                Allow new players
              </p>
              <p className="text-xs text-ink-muted">
                {competition.joining_open
                  ? 'Joining is open'
                  : 'Joining is closed'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={competition.joining_open}
              aria-label="Allow new players"
              data-testid="allow-new-players-switch"
              disabled={togglingJoining}
              onClick={() => void handleToggleJoiningOpen()}
              className={[
                'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-50',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
                competition.joining_open ? 'bg-accent' : 'bg-surface-elevated border border-border-strong',
              ].join(' ')}
            >
              <span
                aria-hidden="true"
                className={[
                  'inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200',
                  competition.joining_open ? 'translate-x-6' : 'translate-x-1',
                ].join(' ')}
              />
            </button>
          </div>
        </div>

        <section aria-labelledby="joined-players-heading" className="space-y-4">
          <h2
            id="joined-players-heading"
            className="font-display text-lg font-semibold text-ink-primary tabular-nums"
          >
            Joined players ({participants.length})
          </h2>

          {participants.length === 0 ? (
            <div className="arena-card flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-elevated text-ink-muted">
                <Users className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-base font-medium text-ink-primary">
                No players have joined yet
              </p>
              <p className="mt-1.5 max-w-sm text-sm text-ink-secondary">
                Share the game address or open the projector lobby so players can
                enter their name.
              </p>
            </div>
          ) : (
            <ul className="arena-card divide-y divide-border-subtle overflow-hidden">
              {participants.map((member) => {
                const isOnline =
                  onlineIds.has(member.id) ||
                  Boolean(member.user_id && onlineIds.has(member.user_id));

                return (
                  <li
                    key={member.id}
                    data-testid="game-player-row"
                    className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-200 hover:bg-surface-elevated/40 sm:px-6"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        title={isOnline ? 'Online' : 'Offline'}
                        aria-label={isOnline ? 'Online' : 'Offline'}
                        className={[
                          'h-2.5 w-2.5 shrink-0 rounded-full',
                          isOnline ? 'bg-emerald-400' : 'bg-border-strong',
                        ].join(' ')}
                      />
                      <span className="truncate text-sm font-medium text-ink-primary sm:text-base">
                        {member.name}
                      </span>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${member.name}`}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => setRemovingParticipant(member)}
                      className="text-ink-muted hover:text-red-400 shrink-0"
                    >
                      Remove
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Confirm Remove Player Modal */}
        <Modal
          open={removingParticipant !== null}
          onClose={removingBusy ? () => {} : () => setRemovingParticipant(null)}
          title="Remove player?"
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => setRemovingParticipant(null)}
                disabled={removingBusy}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={removingBusy}
                onClick={() => void handleConfirmRemove()}
              >
                {removingBusy ? 'Removing...' : 'Remove'}
              </Button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-ink-secondary">
            Are you sure you want to remove{' '}
            <span className="font-semibold text-ink-primary">
              {removingParticipant?.name}
            </span>{' '}
            from this game? They will not be able to rejoin with the same phone.
          </p>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Top: Title + Big Monospace Join Code */}
      <div className="arena-card flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink-primary">
            Participants
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Ask contestants to enter this join code on their phone or laptop.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-xl border border-border-subtle bg-canvas/80 px-5 py-3 text-left sm:text-right">
            <p className="text-xs font-medium text-ink-muted">Join code</p>
            <p
              data-testid="participants-join-code"
              className="mt-0.5 font-mono text-4xl font-bold tracking-[0.2em] text-white tabular-nums sm:text-5xl select-all"
            >
              {competition.join_code || '—'}
            </p>
          </div>
          <Button
            variant="secondary"
            size="md"
            aria-label="Copy join code"
            leftIcon={
              copiedCode ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4" />
              )
            }
            onClick={() => void handleCopyCode()}
          >
            {copiedCode ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>

      {/* Waiting to join */}
      <section aria-labelledby="waiting-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="waiting-heading"
            className="font-display text-lg font-semibold text-ink-primary tabular-nums"
          >
            Waiting to join ({pendingRequests.length})
          </h2>

          {pendingRequests.length > 0 && (
            <Button
              variant="primary"
              size="md"
              loading={acceptingAll}
              disabled={busyRequestId !== null}
              leftIcon={<UserCheck className="h-4 w-4" />}
              onClick={() => void handleAcceptAll()}
            >
              {acceptingAll ? 'Accepting...' : 'Accept all'}
            </Button>
          )}
        </div>

        {requestError && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-sm text-red-200"
          >
            {requestError}
          </div>
        )}

        {pendingRequests.length === 0 ? (
          <div className="arena-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-elevated text-ink-muted">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm text-ink-secondary">
              No one is waiting right now. New requests will appear here
              automatically.
            </p>
          </div>
        ) : (
          <ul className="arena-card divide-y divide-border-subtle overflow-hidden">
            {pendingRequests.map((request) => {
              const facultyName =
                (request.faculty_id && facultyNameById.get(request.faculty_id)) ||
                'Unknown faculty';
              const isRowBusy = busyRequestId === request.id || acceptingAll;

              return (
                <li
                  key={request.id}
                  data-testid="waiting-request-row"
                  className="flex flex-col gap-4 px-6 py-5 transition-colors duration-200 hover:bg-surface-elevated/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-base text-ink-primary">
                    <span className="font-semibold">{request.name}</span>{' '}
                    <span className="text-ink-secondary">from</span>{' '}
                    <span className="font-medium text-ink-primary">
                      {facultyName}
                    </span>
                  </p>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <Button
                      variant="primary"
                      size="md"
                      loading={busyRequestId === request.id}
                      disabled={isRowBusy}
                      leftIcon={<Check className="h-4 w-4" />}
                      onClick={() => void handleAccept(request.id)}
                      className="min-w-28"
                    >
                      Accept
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={isRowBusy}
                      leftIcon={<X className="h-4 w-4" />}
                      onClick={() => void handleDecline(request.id)}
                      className="min-w-28"
                    >
                      Decline
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* In the competition */}
      <section aria-labelledby="accepted-heading" className="space-y-4">
        <h2
          id="accepted-heading"
          className="font-display text-lg font-semibold text-ink-primary tabular-nums"
        >
          In the competition ({participants.length})
        </h2>

        {participants.length === 0 ? (
          <div className="arena-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-surface-elevated text-ink-muted">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm text-ink-secondary">
              No participants have been accepted yet.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {participantsByFaculty.map((group) => (
              <div
                key={group.facultyId}
                className="arena-card p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-ink-secondary">
                    {group.facultyName}
                  </h3>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {group.members.length}{' '}
                    {group.members.length === 1 ? 'contestant' : 'contestants'}
                  </span>
                </div>

                <ul className="mt-3 divide-y divide-border-subtle">
                  {group.members.map((member) => {
                    const isOnline =
                      onlineIds.has(member.id) ||
                      Boolean(member.user_id && onlineIds.has(member.user_id));

                    return (
                      <li
                        key={member.id}
                        className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-0"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {isOnline ? (
                            <span
                              title="Online"
                              aria-label="Online"
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400"
                            />
                          ) : (
                            <span
                              title="Offline"
                              aria-label="Offline"
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-border-strong"
                            />
                          )}
                          <span className="truncate text-sm font-medium text-ink-primary">
                            {member.name}
                          </span>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => setRemovingParticipant(member)}
                          className="text-ink-muted hover:text-red-400"
                        >
                          Remove
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Confirm Remove Participant Modal */}
      <Modal
        open={removingParticipant !== null}
        onClose={removingBusy ? () => {} : () => setRemovingParticipant(null)}
        title="Remove participant?"
        size="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setRemovingParticipant(null)}
              disabled={removingBusy}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={removingBusy}
              onClick={() => void handleConfirmRemove()}
            >
              {removingBusy ? 'Removing...' : 'Remove'}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-secondary">
          Are you sure you want to remove{' '}
          <span className="font-semibold text-ink-primary">
            {removingParticipant?.name}
          </span>{' '}
          from the competition?
        </p>
      </Modal>
    </div>
  );
};
