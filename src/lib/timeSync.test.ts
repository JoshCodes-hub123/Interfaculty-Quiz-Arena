import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTimeSample,
  computeRemainingMs,
  computeServerNow,
  parseServerTimeMs,
  selectBestTimeSample,
} from './timeSync';

test('parseServerTimeMs handles ISO string, numeric ms, and object shapes', () => {
  const iso = '2026-12-11T16:00:00.000Z';
  const expected = Date.parse(iso);
  assert.equal(parseServerTimeMs(iso), expected);
  assert.equal(parseServerTimeMs(expected), expected);
  assert.equal(parseServerTimeMs({ server_time: iso }), expected);
});

test('selectBestTimeSample chooses the sample with the lowest round-trip time', () => {
  const s1 = buildTimeSample(1000, 1300, 2000); // rtt 300ms
  const s2 = buildTimeSample(2000, 2040, 2520); // rtt 40ms (best)
  const s3 = buildTimeSample(3000, 3150, 3575); // rtt 150ms

  const best = selectBestTimeSample([s1, s2, s3]);
  assert.equal(best.rttMs, 40);
  assert.equal(best.offsetMs, 500);
});

test('computeRemainingMs uses server offset rather than raw browser clock', () => {
  // Server is 5 seconds ahead of client clock
  const offsetMs = 5000;
  const clientNowMs = Date.parse('2026-12-11T16:00:00.000Z');
  assert.equal(
    computeServerNow(offsetMs, clientNowMs),
    Date.parse('2026-12-11T16:00:05.000Z'),
  );

  // Deadline is 20s after clientNowMs, so only 15s remain in server time
  const remaining = computeRemainingMs(
    '2026-12-11T16:00:20.000Z',
    offsetMs,
    clientNowMs,
  );
  assert.equal(remaining, 15000);

  // Past deadline clamps to 0
  const expired = computeRemainingMs(
    '2026-12-11T16:00:02.000Z',
    offsetMs,
    clientNowMs,
  );
  assert.equal(expired, 0);
});
