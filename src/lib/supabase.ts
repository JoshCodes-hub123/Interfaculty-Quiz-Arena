import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { validateSupabaseEnv } from './supabaseConfig';

export const supabaseEnv = validateSupabaseEnv(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export const isSupabaseConfigured = supabaseEnv.isValid;

function createSafeBrowserStorage() {
  const memoryStore = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return memoryStore.get(key) ?? null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        memoryStore.set(key, value);
      }
    },
    removeItem(key: string): void {
      try {
        window.localStorage.removeItem(key);
      } catch {
        memoryStore.delete(key);
      }
    },
  };
}

export const supabase: SupabaseClient | null = supabaseEnv.isValid
  ? createClient(supabaseEnv.url, supabaseEnv.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: typeof window !== 'undefined' ? createSafeBrowserStorage() : undefined,
      },
    })
  : null;

export function syncRealtimeAuth(accessToken: string | null | undefined): void {
  if (!supabase) return;
  try {
    void supabase.realtime.setAuth(accessToken ?? '');
  } catch (err) {
    console.error('[QuizArena] Could not sync realtime auth:', err);
  }
}

if (supabase && typeof window !== 'undefined') {
  void supabase.auth
    .getSession()
    .then(({ data }) => {
      if (data.session?.access_token) {
        syncRealtimeAuth(data.session.access_token);
      }
    })
    .catch(() => {
      // Ignore initial session lookup errors
    });

  supabase.auth.onAuthStateChange((_event, session) => {
    syncRealtimeAuth(session?.access_token ?? '');
  });
}

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      `Supabase is not configured. Check environment variables: ${supabaseEnv.issues.join(' ')}`,
    );
  }
  return supabase;
}
