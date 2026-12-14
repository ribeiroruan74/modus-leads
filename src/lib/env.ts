export function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return supabaseEnv() !== null;
}

/** Somente servidor. */
export function isAIConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

export function scraperLimits() {
  const n = (v: string | undefined, d: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x > 0 ? Math.floor(x) : d;
  };
  return { per10min: n(process.env.SCRAPER_LIMIT_PER_10MIN, 10), perDay: n(process.env.SCRAPER_LIMIT_PER_DAY, 100) };
}
