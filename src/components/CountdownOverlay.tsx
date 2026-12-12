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

  const isGo = step === 'GO!';

  return (
    <AnimatePresence>
      {countdown && step && (
        <motion.div
          key="countdown-overlay-backdrop"
          data-testid="countdown-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#070b1a]/95 px-6 text-center backdrop-blur-md"
        >
          {/* Subtle radial glow behind numbers, quick bright flash on GO! */}
          <motion.div
            key={isGo ? 'go-flash' : 'num-glow'}
            aria-hidden="true"
            initial={{ opacity: isGo ? 0.85 : 0.35, scale: isGo ? 0.6 : 0.9 }}
            animate={{ opacity: isGo ? 0 : 0.28, scale: isGo ? 1.8 : 1.05 }}
            transition={{ duration: isGo ? 0.45 : 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute h-[28rem] w-[28rem] rounded-full blur-3xl"
            style={{
              background: isGo
                ? 'radial-gradient(circle, rgba(129,140,248,0.85) 0%, rgba(99,102,241,0.3) 45%, transparent 72%)'
                : 'radial-gradient(circle, rgba(99,102,241,0.45) 0%, transparent 70%)',
            }}
          />

          <p className="relative z-10 font-display text-lg font-semibold tracking-wide text-ink-secondary sm:text-2xl">
            Question {countdown.question_number}
          </p>

          <div className="relative z-10 mt-6 flex h-56 items-center justify-center sm:h-72">
            <AnimatePresence mode="wait">
              <motion.span
                key={step}
                data-testid="countdown-overlay-number"
                initial={{ opacity: 0, scale: 0.45 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.3 }}
                transition={
                  isGo
                    ? { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
                    : { type: 'spring', stiffness: 420, damping: 18 }
                }
                className={[
                  'font-display font-extrabold tracking-tight tabular-nums select-none leading-none',
                  isGo
                    ? 'text-[clamp(6.5rem,20vw,14rem)] text-accent-bright drop-shadow-[0_0_48px_rgba(99,102,241,0.75)]'
                    : 'text-[clamp(7.5rem,24vw,17rem)] text-white drop-shadow-[0_12px_36px_rgba(0,0,0,0.6)]',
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
