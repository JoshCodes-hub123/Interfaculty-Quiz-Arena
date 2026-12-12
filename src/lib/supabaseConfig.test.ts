import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSupabaseEnv } from './supabaseConfig';

test('flags both missing env vars when undefined', () => {
  const result = validateSupabaseEnv(undefined, undefined);
  assert.equal(result.isValid, false);
  assert.deepEqual(result.missingVars, [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_ANON_KEY',
  ]);
  assert.equal(result.issues.length, 2);
});

test('flags placeholder values from .env.example', () => {
  const result = validateSupabaseEnv(
    'https://your-project-ref.supabase.co',
    'your-public-anon-key',
  );
  assert.equal(result.isValid, false);
  assert.deepEqual(result.missingVars, [
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_ANON_KEY',
  ]);
});

test('flags malformed URL while accepting valid anon key', () => {
  const result = validateSupabaseEnv('not-a-url', 'eyJhbGciOiJIUzI1NiJ9.valid');
  assert.equal(result.isValid, false);
  assert.equal(result.missingVars.length, 0);
  assert.equal(result.issues.length, 1);
  assert.match(result.issues[0], /not a valid URL/i);
});

test('accepts valid HTTPS Supabase URL and anon key', () => {
  const result = validateSupabaseEnv(
    'https://abcdef123456.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example',
  );
  assert.equal(result.isValid, true);
  assert.equal(result.missingVars.length, 0);
  assert.equal(result.issues.length, 0);
});
