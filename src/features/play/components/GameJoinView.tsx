import React, { useState } from 'react';
import { Clock, RefreshCw, Sparkles } from 'lucide-react';
import { Button } from '../../../components';
import { joinOpenGame } from '../../../lib/participantService';
import type { OpenGameInfo } from '../../../lib/types';

export interface GameJoinViewProps {
  openGame: OpenGameInfo | null;
  checkingGame: boolean;
  onRefreshGame: () => Promise<void>;
  onJoined: () => Promise<void>;
  onSwitchToTeamCode: () => void;
}

export const GameJoinView: React.FC<GameJoinViewProps> = ({
  openGame,
  checkingGame,
  onRefreshGame,
  onJoined,
  onSwitchToTeamCode,
}) => {
  const [name, setName] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (joining) return;

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setJoinError('Please enter a name with at least 2 characters.');
      return;
    }

    setJoinError(null);
    setJoining(true);
    try {
      await joinOpenGame(trimmed);
      await onJoined();
    } catch (err) {
      setJoinError(
        err instanceof Error
          ? err.message
          : 'Could not join the game right now. Please try again.',
      );
    } finally {
      setJoining(false);
    }
  };

  // No open game right now
  if (!openGame) {
    return (
      <section
        data-testid="no-open-game-screen"
        className="arena-card w-full max-w-md space-y-6 p-7 text-center sm:p-10"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
          <Clock className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            No game is open right now.
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Wait for the organiser to open the lobby, then tap below to check
            again.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          loading={checkingGame}
          disabled={checkingGame}
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void onRefreshGame()}
          className="min-h-[56px] text-base font-semibold"
        >
          {checkingGame ? 'Checking...' : 'Check again'}
        </Button>

        <div className="border-t border-border-subtle pt-4">
          <button
            type="button"
            data-testid="switch-to-team-code-link"
            onClick={onSwitchToTeamCode}
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer"
          >
            I have a join code
          </button>
        </div>
      </section>
    );
  }

  // Game exists but joining is closed / already started
  if (!openGame.joinable) {
    return (
      <section
        data-testid="game-closed-screen"
        className="arena-card w-full max-w-md space-y-6 p-7 text-center sm:p-10"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-300">
          <Clock className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-accent-light">
            {openGame.name}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
            This game has already started.
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            New players cannot join right now. If the organiser reopens joining,
            tap below to check again.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="lg"
          fullWidth
          loading={checkingGame}
          disabled={checkingGame}
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => void onRefreshGame()}
          className="min-h-[56px] text-base font-semibold"
        >
          {checkingGame ? 'Checking...' : 'Check again'}
        </Button>

        <div className="border-t border-border-subtle pt-4">
          <button
            type="button"
            data-testid="switch-to-team-code-link"
            onClick={onSwitchToTeamCode}
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer"
          >
            I have a join code
          </button>
        </div>
      </section>
    );
  }

  // Open game join form: one name input + big Join button
  return (
    <section
      data-testid="game-join-screen"
      className="arena-card w-full max-w-md space-y-6 p-6 sm:p-9"
    >
      <div className="space-y-2.5 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-subtle text-accent-light">
          <Sparkles className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {openGame.name}
        </h1>
        <p className="text-sm text-ink-secondary">
          Enter your name to join the live game.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="game-player-name"
            className="block text-sm font-medium text-ink-primary"
          >
            Your name
          </label>
          <input
            id="game-player-name"
            data-testid="game-name-input"
            type="text"
            autoComplete="name"
            autoFocus
            maxLength={40}
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (joinError) setJoinError(null);
            }}
            placeholder="Enter your name"
            className="mt-2 block min-h-[56px] w-full rounded-xl border border-border-strong bg-canvas/90 px-4 text-lg font-medium text-white placeholder:text-ink-muted transition-colors duration-200 focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </div>

        <Button
          type="submit"
          data-testid="game-join-submit"
          variant="primary"
          size="lg"
          fullWidth
          loading={joining}
          disabled={joining || name.trim().length === 0}
          className="min-h-[58px] text-lg font-semibold"
        >
          {joining ? 'Joining...' : 'Join'}
        </Button>

        {joinError && (
          <p
            role="alert"
            data-testid="game-join-error"
            className="rounded-xl border border-red-400/25 bg-danger-subtle px-4 py-3 text-center text-sm text-red-200"
          >
            {joinError}
          </p>
        )}
      </form>

      <div className="border-t border-border-subtle pt-4 text-center">
        <button
          type="button"
          data-testid="switch-to-team-code-link"
          onClick={onSwitchToTeamCode}
          className="text-sm font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer"
        >
          I have a join code
        </button>
      </div>
    </section>
  );
};
