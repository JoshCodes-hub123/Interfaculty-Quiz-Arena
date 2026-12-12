export interface SupabaseEnvValidation {
  isValid: boolean;
  url: string;
  anonKey: string;
  missingVars: string[];
  issues: string[];
}

const PLACEHOLDER_PATTERNS = [
  /^your-/i,
  /your-project-ref/i,
  /^my_/i,
  /^placeholder/i,
  /^replace_me/i,
];

function isPlaceholderValue(value: string): boolean {
  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value.trim()));
}

export function validateSupabaseEnv(
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
): SupabaseEnvValidation {
  const url = (rawUrl ?? '').trim();
  const anonKey = (rawAnonKey ?? '').trim();
  const missingVars: string[] = [];
  const issues: string[] = [];

  if (!url) {
    missingVars.push('VITE_SUPABASE_URL');
    issues.push('VITE_SUPABASE_URL is not set.');
  } else if (isPlaceholderValue(url)) {
    missingVars.push('VITE_SUPABASE_URL');
    issues.push('VITE_SUPABASE_URL still contains a placeholder value.');
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        issues.push('VITE_SUPABASE_URL must start with https:// or http://.');
      }
    } catch {
      issues.push('VITE_SUPABASE_URL is not a valid URL.');
    }
  }

  if (!anonKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY');
    issues.push('VITE_SUPABASE_ANON_KEY is not set.');
  } else if (isPlaceholderValue(anonKey)) {
    missingVars.push('VITE_SUPABASE_ANON_KEY');
    issues.push('VITE_SUPABASE_ANON_KEY still contains a placeholder value.');
  }

  return {
    isValid: missingVars.length === 0 && issues.length === 0,
    url,
    anonKey,
    missingVars,
    issues,
  };
}
