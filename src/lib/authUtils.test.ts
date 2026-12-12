import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAdminMembership,
  resolvePostLoginRoute,
  validateLoginInput,
  type AdminLookupFn,
} from './authUtils';

test('validateLoginInput rejects empty and malformed inputs', () => {
  const empty = validateLoginInput('', '');
  assert.equal(empty.valid, false);
  assert.ok(empty.emailError);
  assert.ok(empty.passwordError);

  const badEmail = validateLoginInput('not-an-email', 'secret');
  assert.equal(badEmail.valid, false);
  assert.ok(badEmail.emailError);
  assert.equal(badEmail.passwordError, null);

  const ok = validateLoginInput('admin@university.edu', 'strong-pass');
  assert.equal(ok.valid, true);
  assert.equal(ok.emailError, null);
  assert.equal(ok.passwordError, null);
});

test('resolvePostLoginRoute permits only admin and projector routes', () => {
  assert.equal(resolvePostLoginRoute(undefined), '/admin');
  assert.equal(resolvePostLoginRoute('/admin/live'), '/admin/live');
  assert.equal(resolvePostLoginRoute('/projector'), '/projector');
  assert.equal(resolvePostLoginRoute('/play'), '/admin');
  assert.equal(resolvePostLoginRoute('https://evil.example'), '/admin');
});

test('checkAdminMembership returns true when admins.user_id matches', async () => {
  const lookup: AdminLookupFn = async (col, val) => ({
    data: col === 'user_id' && val === 'u-1' ? { user_id: 'u-1' } : null,
    error: null,
  });

  assert.equal(await checkAdminMembership(lookup, 'u-1'), true);
  assert.equal(await checkAdminMembership(lookup, 'u-2'), false);
});

test('checkAdminMembership falls back to admins.id when user_id column does not exist', async () => {
  const lookup: AdminLookupFn = async (col, val) => {
    if (col === 'user_id') {
      return {
        data: null,
        error: {
          code: '42703',
          message: 'column admins.user_id does not exist',
        },
      };
    }
    return {
      data: col === 'id' && val === 'u-admin' ? { id: 'u-admin' } : null,
      error: null,
    };
  };

  assert.equal(await checkAdminMembership(lookup, 'u-admin'), true);
  assert.equal(await checkAdminMembership(lookup, 'u-regular'), false);
});
