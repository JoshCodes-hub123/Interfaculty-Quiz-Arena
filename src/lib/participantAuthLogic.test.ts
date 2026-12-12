import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAnonymousSignInError,
  isAuthRequiredError,
  isPollConnected,
  isSessionExpired,
  isTransientConnectError,
  normalizeJoinCodeInput,
  shouldFetchLiveQuestionForPhase,
} from './participantAuthLogic.ts';

test('normalizeJoinCodeInput removes all whitespace and uppercases code', () => {
  assert.equal(normalizeJoinCodeInput('  sci 2026  '), 'SCI2026');
  assert.equal(normalizeJoinCodeInput('ab-12\ncd'), 'AB-12CD');
});

test('formatAnonymousSignInError explains disabled anonymous sign-ins clearly', () => {
  const msg1 = formatAnonymousSignInError({
    code: 'anonymous_provider_disabled',
    message: 'Anonymous sign-ins are disabled',
    status: 422,
  });
  assert.match(msg1, /Allow anonymous sign-ins/i);

  const msg2 = formatAnonymousSignInError({
    message: 'Anonymous sign-ins are disabled',
  });
  assert.match(msg2, /Supabase/i);
});

test('formatAnonymousSignInError handles rate limit, captcha, network, and generic errors', () => {
  assert.match(
    formatAnonymousSignInError({ status: 429, message: 'Too many requests' }),
    /same network|this network/i,
  );
  assert.match(
    formatAnonymousSignInError({ message: 'captcha verification failed' }),
    /CAPTCHA/i,
  );
  assert.match(
    formatAnonymousSignInError({ message: 'Failed to fetch' }),
    /internet connection/i,
  );
  assert.match(
    formatAnonymousSignInError({ message: 'Signups not allowed for this instance' }),
    /Signups not allowed for this instance/,
  );
});

test('isAuthRequiredError and isTransientConnectError classify Supabase errors accurately', () => {
  assert.equal(isAuthRequiredError({ code: '42501', message: 'permission denied' }), true);
  assert.equal(isAuthRequiredError({ status: 401, message: 'JWT expired' }), true);
  assert.equal(isAuthRequiredError({ message: 'Competition not found' }), false);

  assert.equal(isTransientConnectError({ message: 'Load failed' }), true);
  assert.equal(isTransientConnectError({ status: 503, message: 'Service Unavailable' }), true);
  assert.equal(isTransientConnectError({ status: 422, message: 'Anonymous sign-ins are disabled' }), false);
});

test('isSessionExpired flags expired or near-expiry timestamps', () => {
  const now = 1_700_000_000_000;
  assert.equal(isSessionExpired(Math.floor(now / 1000) - 5, now), true);
  assert.equal(isSessionExpired(Math.floor(now / 1000) + 5, now), true);
  assert.equal(isSessionExpired(Math.floor(now / 1000) + 600, now), false);
  assert.equal(isSessionExpired(undefined, now), false);
});

test('isPollConnected shows reconnecting only when two consecutive polls fail', () => {
  assert.equal(isPollConnected(0), true);
  assert.equal(isPollConnected(1), true);
  assert.equal(isPollConnected(2), false);
  assert.equal(isPollConnected(5), false);
});

test('shouldFetchLiveQuestionForPhase matches question_open, question_closed, and answer_revealed', () => {
  assert.equal(shouldFetchLiveQuestionForPhase('question_open'), true);
  assert.equal(shouldFetchLiveQuestionForPhase('question_closed'), true);
  assert.equal(shouldFetchLiveQuestionForPhase('answer_revealed'), true);
  assert.equal(shouldFetchLiveQuestionForPhase('waiting'), false);
  assert.equal(shouldFetchLiveQuestionForPhase('not_started'), false);
  assert.equal(shouldFetchLiveQuestionForPhase('finished'), false);
});
