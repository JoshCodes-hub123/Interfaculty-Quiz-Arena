import React, { useEffect, useState } from 'react';
import { Button } from '../../../components';
import { fetchJoinInfo, submitJoinRequest } from '../../../lib/participantService';
import type { JoinInfo } from '../../../lib/types';

export interface JoinViewProps {
  initialCode: string;
  onJoined: () => Promise<void>;
  onBackToGame?: () => void;
}

export const JoinView: React.FC<JoinViewProps> = ({
  initialCode,
  onJoined,
  onBackToGame,
}) => {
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
    <section className="arena-card w-full max-w-md space-y-6 p-6 sm:p-9">
      <div className="text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Join the quiz
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Enter the code shown on the big screen.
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
            className="mt-2 block min-h-[60px] w-full rounded-xl border border-border-strong bg-canvas/90 px-4 text-center font-mono text-3xl font-bold tracking-[0.24em] text-white uppercase placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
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
            className="min-h-[56px] text-base font-semibold"
          >
            {lookingUp ? 'Checking code...' : 'Continue'}
          </Button>
        )}

        {lookupError && (
          <p
            role="alert"
            className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-center text-sm text-red-200"
          >
            {lookupError}
          </p>
        )}
      </form>

      {joinInfo && (
        <form
          onSubmit={handleJoinSubmit}
          className="space-y-5 border-t border-border-subtle pt-6"
        >
          <div className="rounded-xl border border-accent/25 bg-accent-subtle px-4 py-3.5 text-center">
            <p className="text-xs font-medium text-accent-light">Competition</p>
            <p className="mt-1 font-display text-lg font-semibold text-white">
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
              className="mt-2 block min-h-[56px] w-full rounded-xl border border-border-subtle bg-canvas/90 px-4 text-base text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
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
              className="mt-2 block min-h-[56px] w-full rounded-xl border border-border-subtle bg-canvas/90 px-4 text-base text-ink-primary transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <option value="">Choose your faculty</option>
              {joinInfo.faculties.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3 pt-1">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={joining}
              disabled={joining || !name.trim() || !facultyId}
              className="min-h-[56px] text-base font-semibold"
            >
              {joining ? 'Sending request...' : 'Join'}
            </Button>

            {joinError && (
              <p
                role="alert"
                className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-center text-sm text-red-200"
              >
                {joinError}
              </p>
            )}
          </div>
        </form>
      )}

      {onBackToGame && (
        <div className="border-t border-border-subtle pt-4 text-center">
          <button
            type="button"
            onClick={onBackToGame}
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer"
          >
            Back to open game
          </button>
        </div>
      )}
    </section>
  );
};
