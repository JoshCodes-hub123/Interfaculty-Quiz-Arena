// Lightweight Web Audio API sound cues for the projector screen (no audio files required).

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!audioContext) {
    try {
      audioContext = new AudioCtx();
    } catch {
      return null;
    }
  }

  if (audioContext.state === 'suspended') {
    void audioContext.resume().catch(() => {
      // Browser autoplay policy may suspend until user gesture
    });
  }

  return audioContext;
}

export function unlockProjectorAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore resume error
    });
  }
}

export function playCountdownTick(finalSecond = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(finalSecond ? 980 : 720, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(finalSecond ? 0.14 : 0.09, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.12);
  } catch {
    // Ignore audio errors
  }
}

export function playRevealChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 warm chime

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.48);
    });
  } catch {
    // Ignore audio errors
  }
}

export function playPodiumFanfare(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // Uplifting C major fanfare arpeggio: C5 -> E5 -> G5 -> C6
    const notes = [
      { freq: 523.25, start: 0, dur: 0.28, vol: 0.1 },
      { freq: 659.25, start: 0.12, dur: 0.28, vol: 0.1 },
      { freq: 783.99, start: 0.24, dur: 0.34, vol: 0.11 },
      { freq: 1046.5, start: 0.38, dur: 0.85, vol: 0.14 },
      { freq: 783.99, start: 0.38, dur: 0.85, vol: 0.07 },
      { freq: 523.25, start: 0.38, dur: 0.85, vol: 0.07 },
    ];

    for (const note of notes) {
      const start = now + note.start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(note.vol, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + note.dur + 0.04);
    }
  } catch {
    // Ignore audio errors
  }
}
