import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Trash2, UserCheck, X } from 'lucide-react';
import { Button, Modal, Spinner, useToast } from '../../../components';
import {
  acceptJoinRequest,
  rejectJoinRequest,
  removeParticipant,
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
      toast.info('Participant removed');
    } catch (err) {
      toast.error(
        'Could not remove participant',
        err instanceof Error ? err.message : 'Please try again.',
      );
    } finally {
      setRemovingBusy(false);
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
          <h1 className="text-3xl font-bold text-ink-primary">Participants</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Accept contestants as they join your competition.
          </p>
        </div>

        <section className="flex flex-col items-center justify-center rounded-2xl bg-surface px-6 py-20 text-center">
          <h2 className="text-lg font-semibold text-ink-primary">
            Create a competition first
          </h2>
          <p className="mt-2 max-w-md text-sm text-ink-secondary">
            Create your competition to get a join code that contestants can use.
          </p>
          <div className="mt-7">
            <Link
              to="/admin/competition"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              Go to Competition
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {/* Top: Title + Big Join Code */}
      <div className="flex flex-col gap-6 rounded-2xl bg-surface p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h1 className="text-3xl font-bold text-ink-primary">Participants</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Ask contestants to enter this join code on their laptop.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-left sm:text-right">
            <p className="text-xs font-medium text-ink-muted">Join code</p>
            <p
              data-testid="participants-join-code"
              className="mt-0.5 text-3xl font-bold tracking-[0.18em] text-ink-primary tabular-nums sm:text-4xl select-all"
            >
              {competition.join_code || '—'}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            aria-label="Copy join code"
            leftIcon={
              copiedCode ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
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
            className="text-lg font-semibold text-ink-primary"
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
            className="rounded-xl bg-danger-subtle px-4 py-3 text-sm text-red-200"
          >
            {requestError}
          </div>
        )}

        {pendingRequests.length === 0 ? (
          <div className="rounded-2xl bg-surface px-6 py-12 text-center">
            <p className="text-sm text-ink-secondary">
              No one is waiting right now. New requests will appear here
              automatically.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border-subtle rounded-2xl bg-surface">
            {pendingRequests.map((request) => {
              const facultyName =
                (request.faculty_id && facultyNameById.get(request.faculty_id)) ||
                'Unknown faculty';
              const isRowBusy = busyRequestId === request.id || acceptingAll;

              return (
                <li
                  key={request.id}
                  data-testid="waiting-request-row"
                  className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-base text-ink-primary">
                    <span className="font-semibold">{request.name}</span>{' '}
                    <span className="text-ink-secondary">from</span>{' '}
                    <span className="font-medium">{facultyName}</span>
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
          className="text-lg font-semibold text-ink-primary"
        >
          In the competition ({participants.length})
        </h2>

        {participants.length === 0 ? (
          <div className="rounded-2xl bg-surface px-6 py-12 text-center">
            <p className="text-sm text-ink-secondary">
              No participants have been accepted yet.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {participantsByFaculty.map((group) => (
              <div
                key={group.facultyId}
                className="rounded-2xl bg-surface p-5 sm:p-6"
              >
                <h3 className="text-sm font-semibold text-ink-secondary">
                  {group.facultyName}
                </h3>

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
