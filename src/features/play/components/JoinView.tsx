import React, { useEffect, useState } from 'react';
import { Button } from '../../../components';
import { fetchJoinInfo, submitJoinRequest } from '../../../lib/participantService';
import type { JoinInfo } from '../../../lib/types';

export interface JoinViewProps {
  initialCode: string;
  onJoined: () => Promise<void>;
}

export const JoinView: React.FC<JoinViewProps> = ({ initialCode, onJoined }) => {
  const [code, setCode] = useState(initialCode.trim().toUpperCase());
  const [joinInfo, setJoinInfo] = useState<JoinInfo | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const runLookup = async (rawCode: string) => {
    const cleaned = rawCode.replace(/\s+/g, '').trim().toUpperCase();
    if (!cleaned) {
      setLookupError('Please enter the join code.');
      return;
    }

    setLookupError(null);
    setJoinError(null);
    setLookingUp(true);
    try {
      const info = await fetchJoinInfo(cleaned);
      setJoinInfo(info);
      setCode(info.join_code || cleaned);
      if (info.faculties.length === 1) {
        setFacultyId(info.faculties[0].id);
      } else {
        setFacultyId('');
      }
    } catch (err) {
      setJoinInfo(null);
      setLookupError(
        err instanceof Error
          ? err.message
          : 'That join code was not found. Please check the code and try again.',
      );
    } finally {
      setLookingUp(false);
    }
  };

  useEffect(() => {
    if (initialCode.trim()) {
      void runLookup(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const handleLookupSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runLookup(code);
  };

  const handleJoinSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!joinInfo) return;

    setJoinError(null);
    if (!name.trim()) {
      setJoinError('Please enter your name.');
      return;
    }
    if (!facultyId) {
      setJoinError('Please choose your faculty.');
      return;
    }

    setJoining(true);
    try {
      await submitJoinRequest(joinInfo.join_code || code, name.trim(), facultyId);
      await onJoined();
    } catch (err) {
      setJoinError(
        err instanceof Error
          ? err.message
          : 'Could not send your request. Please try again.',
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <section className="w-full max-w-md space-y-6 rounded-2xl bg-surface p-7 sm:p-9">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-ink-primary">Join the quiz</h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Enter the join code shown by the organiser.
        </p>
      </div>

      <form onSubmit={handleLookupSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="participant-join-code"
            className="block text-sm font-medium text-ink-primary"
          >
            Join code
          </label>
          <input
            id="participant-join-code"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setCode(next);
              setLookupError(null);
              if (joinInfo && next.trim() !== joinInfo.join_code) {
                setJoinInfo(null);
              }
            }}
            placeholder="ENTER CODE"
            className="mt-2 block h-14 w-full rounded-xl border border-border-strong bg-canvas px-4 text-center text-2xl font-bold tracking-[0.22em] text-ink-primary uppercase placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          />
        </div>

        {!joinInfo && (
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={lookingUp}
            disabled={!code.trim() || lookingUp}
            className="h-12 text-base"
          >
            {lookingUp ? 'Checking code...' : 'Continue'}
          </Button>
        )}

        {lookupError && (
          <p role="alert" className="text-center text-sm text-red-300">
            {lookupError}
          </p>
        )}
      </form>

      {joinInfo && (
        <form
          onSubmit={handleJoinSubmit}
          className="space-y-5 border-t border-border-subtle pt-6"
        >
          <div className="rounded-xl bg-canvas px-4 py-3.5 text-center">
            <p className="text-xs font-medium text-ink-muted">Competition</p>
            <p className="mt-1 text-lg font-semibold text-ink-primary">
              {joinInfo.competition_name}
            </p>
          </div>

          <div>
            <label
              htmlFor="participant-name"
              className="block text-sm font-medium text-ink-primary"
            >
              Your name
            </label>
            <input
              id="participant-name"
              type="text"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (joinError) setJoinError(null);
              }}
              placeholder="Enter your full name"
              className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas px-4 text-base text-ink-primary placeholder:text-ink-muted focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            />
          </div>

          <div>
            <label
              htmlFor="participant-faculty"
              className="block text-sm font-medium text-ink-primary"
            >
              Your faculty
            </label>
            <select
              id="participant-faculty"
              required
              value={facultyId}
              onChange={(e) => {
                setFacultyId(e.target.value);
                if (joinError) setJoinError(null);
              }}
              className="mt-2 block h-12 w-full rounded-xl border border-border-subtle bg-canvas px-4 text-base text-ink-primary focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
            >
              <option value="">Choose your faculty</option>
              {joinInfo.faculties.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 pt-1">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={joining}
              disabled={joining || !name.trim() || !facultyId}
              className="h-12 text-base"
            >
              {joining ? 'Sending request...' : 'Join'}
            </Button>

            {joinError && (
              <p role="alert" className="text-center text-sm text-red-300">
                {joinError}
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  );
};
