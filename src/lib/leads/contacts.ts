import { classifyEmail, normalizeEmail, normalizePhone, parseSocialUrl } from "./normalize";
import type { ContactInput } from "./schema";

export interface NormalizedContact {
  kind: string;
  value: string;
  normalized_value: string;
  label: string | null;
  is_business: boolean;
  source_url: string | null;
  evidence: string | null;
  confidence: string | null;
  collected_at: string | null;
}

/** Normaliza (ou rejeita) um contato digitado/editado. Retorna mensagem de erro amigável. */
export function normalizeContact(c: ContactInput): { ok: true; contact: NormalizedContact } | { ok: false; error: string } {
  const base = {
    label: c.label?.trim() || null,
    is_business: c.is_business,
    source_url: c.source_url || null,
    evidence: c.evidence || null,
    confidence: c.confidence || null,
    collected_at: c.collected_at || null,
  };
  const v = c.value.trim();
  if (c.kind === "phone" || c.kind === "whatsapp") {
    const p = normalizePhone(v);
    if (!p) return { ok: false, error: `Telefone inválido: ${v}` };
    return { ok: true, contact: { ...base, kind: c.kind, value: p.display, normalized_value: p.normalized } };
  }
  if (c.kind === "email") {
    const e = normalizeEmail(v);
    if (!e) return { ok: false, error: `E-mail inválido: ${v}` };
    return { ok: true, contact: { ...base, kind: "email", value: e, normalized_value: e, label: base.label ?? classifyEmail(e).label } };
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
  } catch {
    return { ok: false, error: `Link inválido: ${v}` };
  }
  if (["instagram", "linkedin", "facebook", "youtube", "tiktok", "x"].includes(c.kind)) {
    const s = parseSocialUrl(url.toString());
    if (!s) return { ok: false, error: `Perfil não reconhecido como página empresarial: ${v}` };
    return { ok: true, contact: { ...base, kind: s.kind, value: s.url, normalized_value: s.url.toLowerCase(), label: base.label ?? s.handle } };
  }
  return { ok: true, contact: { ...base, kind: c.kind, value: url.toString(), normalized_value: url.toString().toLowerCase() } };
}
