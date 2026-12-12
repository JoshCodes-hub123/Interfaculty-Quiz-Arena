import React from 'react';
import { formatCountdownSeconds } from '../lib/liveQuizLogic';

export interface CircularTimerProps {
  remainingMs: number;
  totalSeconds: number;
  isPaused?: boolean;
  isClosed?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showUnit?: boolean;
  testId?: string;
}

const SIZE_SPEC = {
  sm: { px: 76, stroke: 6, textClass: 'text-2xl' },
  md: { px: 96, stroke: 7, textClass: 'text-3xl' },
  lg: { px: 140, stroke: 9, textClass: 'text-5xl' },
  xl: { px: 168, stroke: 11, textClass: 'text-6xl' },
};

/**
 * Circular SVG countdown ring.
 * - Normal: electric indigo
 * - Paused: amber
 * - Last 5 seconds: transitions amber (5s-3s) then red (<= 2.5s / 0s)
 */
export const CircularTimer: React.FC<CircularTimerProps> = ({
  remainingMs,
  totalSeconds,
  isPaused = false,
  isClosed = false,
  size = 'md',
  showUnit = false,
  testId,
}) => {
  const { px, stroke, textClass } = SIZE_SPEC[size];
  const radius = (px - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  const totalMs = Math.max(1000, totalSeconds * 1000);
  const ratio = isClosed ? 0 : Math.min(1, Math.max(0, remainingMs / totalMs));
  const dashOffset = circumference * (1 - ratio);

  const inLastFive = !isClosed && !isPaused && remainingMs > 0 && remainingMs <= 5000;
  const inFinalRed = isClosed || (!isPaused && remainingMs <= 2500);
  const inAmberWarning = isPaused || (inLastFive && !inFinalRed);

  const strokeColor = inFinalRed
    ? '#EF4444'
    : inAmberWarning
      ? '#F59E0B'
      : '#6366F1';

  const numberClass = inFinalRed
    ? 'text-red-400'
    : inAmberWarning
      ? 'text-amber-300'
      : 'text-white';

  const displaySeconds = isClosed ? 0 : formatCountdownSeconds(remainingMs);

  return (
    <div
      data-testid={testId}
      className="relative inline-flex shrink-0 items-center justify-center select-none"
      style={{ width: px, height: px }}
      aria-label={
        isClosed
          ? 'Time is up'
          : isPaused
            ? `Paused at ${displaySeconds} seconds`
            : `${displaySeconds} seconds remaining`
      }
    >
      <svg
        width={px}
        height={px}
        viewBox={`0 0 ${px} ${px}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={px / 2}
          cy={px / 2}
          r={radius}
          fill="rgba(15, 22, 44, 0.75)"
          stroke="rgba(255, 255, 255, 0.1)"
          strokeWidth={stroke}
        />
        <circle
          cx={px / 2}
          cy={px / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition:
              'stroke-dashoffset 120ms linear, stroke 200ms ease',
          }}
        />
      </svg>

      <span
        className={[
          'absolute inset-0 flex items-center justify-center font-display font-bold leading-none tabular-nums transition-colors duration-200',
          textClass,
          numberClass,
        ].join(' ')}
      >
        {displaySeconds}
        {showUnit ? (
          <span className="ml-0.5 text-[0.45em] font-semibold opacity-75">
            s
          </span>
        ) : null}
      </span>
    </div>
  );
};
