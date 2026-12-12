import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  computeCountdownOverlayStep,
  type CountdownBroadcastPayload,
} from '../lib/liveQuizLogic';

export interface CountdownOverlayProps {
  countdown: CountdownBroadcastPayload | null;
  offsetMs: number;
  onFinished?: () => void;
}

export const CountdownOverlay: React.FC<CountdownOverlayProps> = ({
  countdown,
  offsetMs,
  onFinished,
}) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!countdown) return;
    const interval = window.setInterval(() => {
      setTick((t) => (t + 1) % 1_000_000);
    }, 50);
    return () => window.clearInterval(interval);
  }, [countdown]);

  const step = countdown
    ? computeCountdownOverlayStep(
        countdown.target_server_ms,
        Date.now() + offsetMs,
      )
    : null;

  useEffect(() => {
    if (countdown && step === null && onFinished) {
      onFinished();
    }
  }, [countdown, step, onFinished]);

  return (
    <AnimatePresence>
      {countdown && step && (
        <motion.div
          key="countdown-overlay-backdrop"
          data-testid="countdown-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.08 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060910] px-6 text-center"
        >
          <p className="text-lg font-medium text-ink-secondary sm:text-2xl">
            Question {countdown.question_number}
          </p>

          <div className="mt-6 flex h-56 items-center justify-center sm:h-72">
            <AnimatePresence mode="wait">
              <motion.span
                key={step}
                data-testid="countdown-overlay-number"
                initial={{ opacity: 0, scale: 0.65 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.25 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className={[
                  'font-bold tracking-tight tabular-nums select-none leading-none',
                  step === 'GO!'
                    ? 'text-[clamp(6rem,18vw,13rem)] text-emerald-400'
                    : 'text-[clamp(7rem,22vw,16rem)] text-white',
                ].join(' ')}
              >
                {step}
              </motion.span>
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
