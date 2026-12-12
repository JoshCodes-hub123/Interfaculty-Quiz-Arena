import type { OptionLetter } from './types';

export interface OptionVisualTheme {
  letter: OptionLetter;
  label: string;
  badgeBg: string;
  badgeText: string;
  tileBg: string;
  tileBorder: string;
  selectedBg: string;
  selectedBorder: string;
  ringClass: string;
  barBg: string;
  badge: string;
  bg: string;
  border: string;
  bgSelected: string;
  borderSelected: string;
  ring: string;
  bar: string;
}

/**
 * Distinct non-green, non-red colour identities for options A, B, C, D:
 * A = Blue, B = Amber, C = Violet, D = Pink.
 * Green and red remain strictly reserved for correct / wrong feedback.
 */
export const OPTION_THEMES: Record<OptionLetter, OptionVisualTheme> = {
  A: {
    letter: 'A',
    label: 'Option A',
    badgeBg: 'bg-blue-500',
    badgeText: 'text-white',
    tileBg: 'bg-blue-500/[0.11] hover:bg-blue-500/[0.17]',
    tileBorder: 'border-blue-400/40',
    selectedBg: 'bg-blue-500/25',
    selectedBorder: 'border-blue-400',
    ringClass: 'ring-blue-400/60',
    barBg: 'bg-blue-500',
    badge: 'bg-blue-500 text-white',
    bg: 'bg-blue-500/[0.11] hover:bg-blue-500/[0.17]',
    border: 'border-blue-400/40',
    bgSelected: 'bg-blue-500/25',
    borderSelected: 'border-blue-400',
    ring: 'ring-blue-400/60',
    bar: 'bg-blue-500',
  },
  B: {
    letter: 'B',
    label: 'Option B',
    badgeBg: 'bg-amber-500',
    badgeText: 'text-slate-950',
    tileBg: 'bg-amber-500/[0.11] hover:bg-amber-500/[0.17]',
    tileBorder: 'border-amber-400/40',
    selectedBg: 'bg-amber-500/25',
    selectedBorder: 'border-amber-400',
    ringClass: 'ring-amber-400/60',
    barBg: 'bg-amber-500',
    badge: 'bg-amber-500 text-slate-950',
    bg: 'bg-amber-500/[0.11] hover:bg-amber-500/[0.17]',
    border: 'border-amber-400/40',
    bgSelected: 'bg-amber-500/25',
    borderSelected: 'border-amber-400',
    ring: 'ring-amber-400/60',
    bar: 'bg-amber-500',
  },
  C: {
    letter: 'C',
    label: 'Option C',
    badgeBg: 'bg-violet-500',
    badgeText: 'text-white',
    tileBg: 'bg-violet-500/[0.11] hover:bg-violet-500/[0.17]',
    tileBorder: 'border-violet-400/40',
    selectedBg: 'bg-violet-500/25',
    selectedBorder: 'border-violet-400',
    ringClass: 'ring-violet-400/60',
    barBg: 'bg-violet-500',
    badge: 'bg-violet-500 text-white',
    bg: 'bg-violet-500/[0.11] hover:bg-violet-500/[0.17]',
    border: 'border-violet-400/40',
    bgSelected: 'bg-violet-500/25',
    borderSelected: 'border-violet-400',
    ring: 'ring-violet-400/60',
    bar: 'bg-violet-500',
  },
  D: {
    letter: 'D',
    label: 'Option D',
    badgeBg: 'bg-pink-500',
    badgeText: 'text-white',
    tileBg: 'bg-pink-500/[0.11] hover:bg-pink-500/[0.17]',
    tileBorder: 'border-pink-400/40',
    selectedBg: 'bg-pink-500/25',
    selectedBorder: 'border-pink-400',
    ringClass: 'ring-pink-400/60',
    barBg: 'bg-pink-500',
    badge: 'bg-pink-500 text-white',
    bg: 'bg-pink-500/[0.11] hover:bg-pink-500/[0.17]',
    border: 'border-pink-400/40',
    bgSelected: 'bg-pink-500/25',
    borderSelected: 'border-pink-400',
    ring: 'ring-pink-400/60',
    bar: 'bg-pink-500',
  },
};
