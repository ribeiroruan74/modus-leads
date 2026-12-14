import Papa from "papaparse";
import { memberOrError } from "@/lib/auth";
import { PRODUCT_INTEREST, PRIORITY, SOURCE_LABEL } from "@/lib/constants";
import type { Company, Contact, Stage } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Neutraliza fórmulas (CSV injection) ao abrir no Excel/Sheets. */
function safeCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

export async function GET() {
  const s = await memberOrError();
  if ("error" in s) return new Response(JSON.stringify({ error: s.error }), { status: 401 });
  const [{ data: companies }, { data: contacts }, { data: stages }] = await Promise.all([
    s.supabase.from("companies").select("*").order("created_at", { ascending: false }).limit(10000),
    s.supabase.from("contacts").select("company_id, kind, value, do_not_contact").limit(50000),
    s.supabase.from("pipeline_stages").select("*"),
  ]);
  const stageName = new Map((stages as Stage[] | null)?.map((st) => [st.id, st.name]));
  const byCompany = new Map<string, Contact[]>();
  for (const c of (contacts ?? []) as Contact[]) {
    if (c.do_not_contact) continue;
    const list = byCompany.get(c.company_id) ?? [];
    list.push(c);
    byCompany.set(c.company_id, list);
  }
  const pick = (id: string, kinds: string[]) => (byCompany.get(id) ?? []).filter((c) => kinds.includes(c.kind)).map((c) => c.value).join(" | ");
  const rows = ((companies ?? []) as Company[]).map((c) => ({
    nome: c.name,
    dominio: c.domain,
    site: c.website_url,
    segmento: c.segment,
    produto_interesse: c.product_interest ? PRODUCT_INTEREST[c.product_interest] : "",
    etapa: stageName.get(c.stage_id),
    prioridade: PRIORITY[c.priority],
    valor_estimado: c.estimated_value,
    cidade: c.city,
    uf: c.state,
    endereco: c.address,
    telefones: pick(c.id, ["phone"]),
    whatsapp: pick(c.id, ["whatsapp"]),
    emails: pick(c.id, ["email"]),
    instagram: pick(c.id, ["instagram"]),
    linkedin: pick(c.id, ["linkedin"]),
    nao_contatar: c.do_not_contact ? "sim" : "não",
    origem: SOURCE_LABEL[c.source],
    proxima_acao: c.next_action,
    proxima_acao_em: c.next_action_at,
    criado_em: c.created_at,
  }));
  const csv = Papa.unparse(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, safeCell(v)]))), { delimiter: ";" });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="modus-leads-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
