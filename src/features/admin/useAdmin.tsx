import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { checkAdminMembership } from '../../lib/authUtils';
import { supabase } from '../../lib/supabase';

export interface SignInResult {
  ok: boolean;
  error: string | null;
}

export interface AdminContextValue {
  session: Session | null;
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<SignInResult>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AdminAuthContext = createContext<AdminContextValue | null>(null);

export const AdminAuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const verificationSeqRef = useRef(0);
  const verifiedUserIdRef = useRef<string | null>(null);
  const signingInRef = useRef(false);
  const preserveNotAuthorisedRef = useRef(false);

  const verifySession = useCallback(
    async (nextSession: Session | null, options?: { silent?: boolean }) => {
      const seq = ++verificationSeqRef.current;

      if (!supabase) {
        if (seq !== verificationSeqRef.current) return;
        setSession(null);
        setUser(null);
        setIsAdmin(false);
        setLoading(false);
        return;
      }

      const pathname =
        typeof window !== 'undefined' ? window.location.pathname : '';
      const isParticipantRoute =
        pathname === '/' || pathname.startsWith('/play');

      if (
        !nextSession?.user ||
        isParticipantRoute ||
        nextSession.user.is_anonymous
      ) {
        if (seq !== verificationSeqRef.current) return;
        verifiedUserIdRef.current = null;
        setSession(null);
        setUser(null);
        setIsAdmin(false);
        setLoading(false);
        if (!preserveNotAuthorisedRef.current) {
          setError(null);
        }
        preserveNotAuthorisedRef.current = false;
        return;
      }

      if (!options?.silent) {
        setLoading(true);
      }

      try {
        const client = supabase;
        const authorised = await checkAdminMembership(
          (column, userId) =>
            client.from('admins').select(column).eq(column, userId).maybeSingle(),
          nextSession.user.id,
        );

        if (seq !== verificationSeqRef.current) return;

        if (!authorised) {
          verifiedUserIdRef.current = null;
          preserveNotAuthorisedRef.current = true;
          setSession(null);
          setUser(null);
          setIsAdmin(false);
          setError('Not authorised');
          setLoading(false);
          await supabase.auth.signOut();
          return;
        }

        verifiedUserIdRef.current = nextSession.user.id;
        setSession(nextSession);
        setUser(nextSession.user);
        setIsAdmin(true);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (seq !== verificationSeqRef.current) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to verify administrator permissions.';
        verifiedUserIdRef.current = null;
        setSession(null);
        setUser(null);
        setIsAdmin(false);
        setError(message);
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setSession(null);
          setUser(null);
          setIsAdmin(false);
          setError(sessionError.message);
          setLoading(false);
          return;
        }
        void verifySession(data.session);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Failed to restore session.',
        );
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;

      // Avoid competing with the active signIn() handler
      if (signingInRef.current) return;

      if (event === 'SIGNED_OUT') {
        void verifySession(null);
        return;
      }

      if (
        event === 'TOKEN_REFRESHED' &&
        nextSession?.user &&
        verifiedUserIdRef.current === nextSession.user.id
      ) {
        setSession(nextSession);
        setUser(nextSession.user);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        const silent = verifiedUserIdRef.current === nextSession?.user?.id;
        window.setTimeout(() => {
          if (active) {
            void verifySession(nextSession, { silent });
          }
        }, 0);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [verifySession]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      if (!supabase) {
        const msg = 'Supabase client is not configured.';
        setError(msg);
        return { ok: false, error: msg };
      }

      signingInRef.current = true;
      preserveNotAuthorisedRef.current = false;
      setError(null);

      try {
        const { data, error: authError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

        if (authError || !data.session || !data.user) {
          const message = authError?.message || 'Invalid email or password.';
          setError(message);
          return { ok: false, error: message };
        }

        const client = supabase;
        const authorised = await checkAdminMembership(
          (column, userId) =>
            client.from('admins').select(column).eq(column, userId).maybeSingle(),
          data.user.id,
        );

        if (!authorised) {
          preserveNotAuthorisedRef.current = true;
          verifiedUserIdRef.current = null;
          setSession(null);
          setUser(null);
          setIsAdmin(false);
          setError('Not authorised');
          await supabase.auth.signOut();
          return { ok: false, error: 'Not authorised' };
        }

        verifiedUserIdRef.current = data.user.id;
        setSession(data.session);
        setUser(data.user);
        setIsAdmin(true);
        setError(null);
        setLoading(false);
        return { ok: true, error: null };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to sign in. Check your network connection.';
        setError(message);
        return { ok: false, error: message };
      } finally {
        signingInRef.current = false;
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    preserveNotAuthorisedRef.current = false;
    verifiedUserIdRef.current = null;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      throw new Error(signOutError.message);
    }
    setSession(null);
    setUser(null);
    setIsAdmin(false);
    setError(null);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<AdminContextValue>(
    () => ({
      session,
      user,
      isAdmin,
      loading,
      error,
      signIn,
      signOut,
      clearError,
    }),
    [session, user, isAdmin, loading, error, signIn, signOut, clearError],
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
};

export function useAdmin(): AdminContextValue {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdmin must be used within an AdminAuthProvider.');
  }
  return context;
}
