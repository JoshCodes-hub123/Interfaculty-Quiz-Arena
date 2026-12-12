import type { SupabaseClient } from '@supabase/supabase-js';
import type { TimeSample } from './types';

export function parseServerTimeMs(rawValue: unknown): number {
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return rawValue;
  }
  if (typeof rawValue === 'string') {
    const parsed = Date.parse(rawValue);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }
  if (rawValue && typeof rawValue === 'object') {
    const record = rawValue as Record<string, unknown>;
    const candidate =
      record.server_time ?? record.now ?? record.timestamp ?? record.time;
    if (candidate !== undefined) {
      return parseServerTimeMs(candidate);
    }
  }
  throw new Error('Unable to parse server timestamp returned by server_time().');
}

export function buildTimeSample(
  clientStartMs: number,
  clientEndMs: number,
  serverTimeMs: number,
): TimeSample {
  const rttMs = Math.max(0, clientEndMs - clientStartMs);
  const clientMidpointMs = clientStartMs + rttMs / 2;
  const offsetMs = serverTimeMs - clientMidpointMs;
  return {
    serverTimeMs,
    clientMidpointMs,
    rttMs,
    offsetMs,
  };
}

export function selectBestTimeSample(samples: TimeSample[]): TimeSample {
  if (samples.length === 0) {
    throw new Error('Cannot select best time sample from an empty array.');
  }
  return samples.reduce((best, candidate) =>
    candidate.rttMs < best.rttMs ? candidate : best,
  );
}

export function computeServerNow(
  offsetMs: number,
  clientNowMs: number = Date.now(),
): number {
  return clientNowMs + offsetMs;
}

export function computeRemainingMs(
  deadlineIso: string | null | undefined,
  offsetMs: number,
  clientNowMs: number = Date.now(),
): number {
  if (!deadlineIso) return 0;
  const deadlineMs = Date.parse(deadlineIso);
  if (Number.isNaN(deadlineMs)) return 0;
  const serverNow = computeServerNow(offsetMs, clientNowMs);
  return Math.max(0, deadlineMs - serverNow);
}

export async function syncServerTime(
  client: SupabaseClient,
  sampleCount: number = 5,
): Promise<TimeSample> {
  const samples: TimeSample[] = [];
  const totalSamples = Math.max(1, sampleCount);

  for (let i = 0; i < totalSamples; i += 1) {
    const t0 = Date.now();
    const { data, error } = await client.rpc('server_time');
    const t1 = Date.now();

    if (error) {
      throw new Error(`server_time() RPC failed: ${error.message}`);
    }

    const serverTimeMs = parseServerTimeMs(data);
    samples.push(buildTimeSample(t0, t1, serverTimeMs));
  }

  return selectBestTimeSample(samples);
}
