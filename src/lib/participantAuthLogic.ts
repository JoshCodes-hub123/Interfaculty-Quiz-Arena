export interface AuthErrorLike {
  message?: string | null;
  code?: string | null;
  status?: number | null;
}

export function normalizeJoinCodeInput(raw: string): string {
  return raw.replace(/\s+/g, '').trim().toUpperCase();
}

export function isAuthRequiredError(error: AuthErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.status === 401 || error.status === 403) return true;
  const code = (error.code ?? '').toLowerCase();
  if (code === '42501' || code === 'pgrst301' || code === 'pgrst302') return true;
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('permission denied') ||
    msg.includes('not authenticated') ||
    msg.includes('jwt') ||
    msg.includes('unauthorized') ||
    msg.includes('auth.uid') ||
    msg.includes('must be logged in') ||
    msg.includes('must be signed in')
  );
}

export function isTransientConnectError(
  error: AuthErrorLike | null | undefined,
): boolean {
  if (!error) return false;
  if (typeof error.status === 'number' && error.status >= 500) return true;
  const msg = (error.message ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('timeout')
  );
}

export function formatAnonymousSignInError(
  error: AuthErrorLike | null | undefined,
): string {
  const code = (error?.code ?? '').toLowerCase();
  const rawMessage = (error?.message ?? '').trim();
  const lower = rawMessage.toLowerCase();

  if (
    code === 'anonymous_provider_disabled' ||
    (lower.includes('anonymous') && lower.includes('disabled'))
  ) {
    return "Anonymous sign-ins are turned off in Supabase. The organiser needs to enable 'Allow anonymous sign-ins' in Supabase → Authentication → Sign In / Providers.";
  }

  if (lower.includes('captcha')) {
    return 'CAPTCHA is blocking guest sign-ins in Supabase. The organiser needs to disable CAPTCHA for anonymous sign-ins.';
  }

  if (
    error?.status === 429 ||
    code === 'over_request_rate_limit' ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Too many people tried to connect from this network at once. Wait a few seconds and try again.';
  }

  if (isTransientConnectError(error)) {
    return 'Cannot reach the quiz server right now. Check your internet connection and try again.';
  }

  if (rawMessage) {
    return `Could not connect to the quiz (${rawMessage}). Please try again.`;
  }

  return 'Could not connect to the quiz right now. Please refresh and try again.';
}

export function isSessionExpired(
  expiresAtSeconds: number | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (typeof expiresAtSeconds !== 'number' || !Number.isFinite(expiresAtSeconds)) {
    return false;
  }
  return expiresAtSeconds * 1000 <= nowMs + 10_000;
}

/**
 * Show 'Reconnecting...' only if the last two consecutive polls both failed.
 */
export function isPollConnected(consecutivePollFailures: number): boolean {
  return consecutivePollFailures < 2;
}

export function shouldFetchLiveQuestionForPhase(phase: string | null | undefined): boolean {
  return (
    phase === 'question_open' ||
    phase === 'question_closed' ||
    phase === 'answer_revealed'
  );
}
