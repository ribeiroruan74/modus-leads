import type { Confidence, ContactCandidate, Evidence, ExtractionFields } from "./types";
import { emptyFields } from "./types";

const RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

function better(a: Confidence, b: Confidence): Confidence {
  return RANK[a] >= RANK[b] ? a : b;
}

/** Junta evidências do mesmo valor, mantendo a de maior confiança e elevando quando há múltiplas fontes. */
export function mergeEvidence(list: Evidence[], max = 8): Evidence[] {
  const map = new Map<string, Evidence & { hits: number }>();
  for (const e of list) {
    if (!e.value) continue;
    const key = e.value.toLowerCase().replace(/\s+/g, " ").trim();
    const prev = map.get(key);
    if (!prev) map.set(key, { ...e, hits: 1 });
    else {
      const keep = RANK[e.confidence] > RANK[prev.confidence] ? { ...e, hits: prev.hits + 1 } : { ...prev, hits: prev.hits + 1 };
      map.set(key, keep);
    }
  }
  return [...map.values()]
    .map(({ hits, ...e }) => (hits >= 2 && e.confidence === "low" ? { ...e, confidence: "medium" as Confidence } : e))
    .sort((a, b) => RANK[b.confidence] - RANK[a.confidence])
    .slice(0, max);
}

export function mergeFields(all: ExtractionFields[]): ExtractionFields {
  const out = emptyFields();
  for (const k of Object.keys(out) as (keyof ExtractionFields)[]) {
    out[k] = mergeEvidence(all.flatMap((f) => f[k]), k === "productsServices" ? 15 : 6);
  }
  return out;
}

export function mergeContacts(list: ContactCandidate[]): ContactCandidate[] {
  const map = new Map<string, ContactCandidate>();
  for (const c of list) {
    // Telefone e WhatsApp com o mesmo número são canais diferentes; mantemos ambos.
    const key = `${c.kind}:${c.normalized}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, c);
      continue;
    }
    const keepNew = RANK[c.confidence] > RANK[prev.confidence];
    const base = keepNew ? c : prev;
    map.set(key, {
      ...base,
      confidence: better(c.confidence, prev.confidence),
      isBusiness: c.isBusiness || prev.isBusiness,
      label: base.label ?? (keepNew ? prev.label : c.label),
    });
  }
  const order: ContactCandidate["kind"][] = ["whatsapp", "phone", "email", "form", "contact_page", "instagram", "linkedin", "facebook", "youtube", "tiktok", "x", "other_social"];
  return [...map.values()].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || RANK[b.confidence] - RANK[a.confidence],
  );
}
