export interface LoginValidationResult {
  valid: boolean;
  emailError: string | null;
  passwordError: string | null;
}

export function validateLoginInput(
  email: string,
  password: string,
): LoginValidationResult {
  const trimmedEmail = email.trim();
  let emailError: string | null = null;
  let passwordError: string | null = null;

  if (!trimmedEmail) {
    emailError = 'Please enter your email address.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    emailError = 'Please enter a valid email address.';
  }

  if (!password) {
    passwordError = 'Please enter your password.';
  }

  return {
    valid: emailError === null && passwordError === null,
    emailError,
    passwordError,
  };
}

export function resolvePostLoginRoute(fromPath: string | null | undefined): string {
  if (!fromPath || typeof fromPath !== 'string') {
    return '/admin';
  }
  const normalized = fromPath.trim();
  if (normalized.startsWith('/admin') || normalized.startsWith('/projector')) {
    return normalized;
  }
  return '/admin';
}

export interface AdminQueryResult {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

export type AdminLookupFn = (
  column: 'user_id' | 'id',
  userId: string,
) => PromiseLike<AdminQueryResult>;

/**
 * Checks whether a user ID exists in the `admins` table.
 * Supports both `user_id` and `id` primary/foreign key column naming conventions
 * without modifying the database schema.
 */
export async function checkAdminMembership(
  lookupByColumn: AdminLookupFn,
  userId: string,
): Promise<boolean> {
  if (!userId) return false;

  const firstAttempt = await lookupByColumn('user_id', userId);

  if (!firstAttempt.error) {
    return Boolean(firstAttempt.data);
  }

  // PostgreSQL 42703: undefined_column — fallback to `id` column
  const isUndefinedColumn =
    firstAttempt.error.code === '42703' ||
    (firstAttempt.error.message ?? '').toLowerCase().includes('user_id');

  if (isUndefinedColumn) {
    const fallbackAttempt = await lookupByColumn('id', userId);

    if (!fallbackAttempt.error) {
      return Boolean(fallbackAttempt.data);
    }

    // If RLS blocks non-admins with 42501, treat as non-admin
    if (fallbackAttempt.error.code === '42501') {
      return false;
    }

    throw new Error(
      fallbackAttempt.error.message || 'Failed to verify administrator status.',
    );
  }

  if (firstAttempt.error.code === '42501') {
    return false;
  }

  throw new Error(
    firstAttempt.error.message || 'Failed to verify administrator status.',
  );
}
