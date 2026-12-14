import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface LeadFilters {
  q?: string;
  segment?: string;
  interest?: string;
  stage?: string;
  priority?: string;
  owner?: string;
  sort?: string;
}

/** Remove caracteres com significado no filtro do PostgREST. */
export function safeTerm(v: string | undefined): string {
  return (v ?? "").replace(/[%*,()\\:"'.]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function applyLeadFilters<T extends { or: (s: string) => T; eq: (c: string, v: unknown) => T; is: (c: string, v: null) => T }>(query: T, f: LeadFilters): T {
  let q = query;
  const term = safeTerm(f.q);
  if (term) q = q.or(`name.ilike.%${term}%,domain.ilike.%${term}%,segment.ilike.%${term}%,city.ilike.%${term}%`);
  if (f.segment) q = f.segment === "__none" ? q.is("segment", null) : q.eq("segment", f.segment.slice(0, 80));
  if (f.interest && ["web", "ai", "flow", "integrated"].includes(f.interest)) q = q.eq("product_interest", f.interest);
  if (f.interest === "__none") q = q.is("product_interest", null);
  if (f.stage && /^[1-9]$/.test(f.stage)) q = q.eq("stage_id", Number(f.stage));
  if (f.priority && ["low", "medium", "high"].includes(f.priority)) q = q.eq("priority", f.priority);
  if (f.owner && /^[0-9a-f-]{36}$/i.test(f.owner)) q = q.eq("owner_id", f.owner);
  return q;
}

export const SORTS: Record<string, { column: string; ascending: boolean; label: string }> = {
  recent: { column: "created_at", ascending: false, label: "Mais recentes" },
  oldest: { column: "created_at", ascending: true, label: "Mais antigos" },
  updated: { column: "updated_at", ascending: false, label: "Atualizados recentemente" },
  name: { column: "name", ascending: true, label: "Nome (A-Z)" },
  value: { column: "estimated_value", ascending: false, label: "Maior valor" },
  next: { column: "next_action_at", ascending: true, label: "Próxima ação" },
};

export async function distinctSegments(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from("companies").select("segment").not("segment", "is", null).limit(2000);
  return [...new Set((data ?? []).map((r: { segment: string }) => r.segment))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
