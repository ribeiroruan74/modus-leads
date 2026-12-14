import type { ContactCandidate, Evidence, ExtractionResult } from "@/lib/scraper/types";
import type { LeadPayload } from "@/lib/leads/schema";

export interface ReviewContact {
  key: string;
  kind: ContactCandidate["kind"];
  value: string;
  label: string | null;
  isBusiness: boolean;
  selected: boolean;
  confidence: ContactCandidate["confidence"] | null;
  sourceUrl: string | null;
  snippet: string | null;
  collectedAt: string | null;
}

export interface ReviewForm {
  name: string;
  legal_name: string;
  website_url: string;
  domain: string;
  description: string;
  segment: string;
  products_services: string;
  city: string;
  state: string;
  address: string;
  product_interest: string;
  priority: "low" | "medium" | "high";
  owner_id: string;
  estimated_value: string;
  notes: string;
  contacts: ReviewContact[];
}

export const FIELD_KEYS = ["name", "description", "segment", "address", "city", "state"] as const;

const top = (list: Evidence[]) => list[0]?.value ?? "";

export function formFromResult(r: ExtractionResult, ownerId: string): ReviewForm {
  return {
    name: top(r.fields.name),
    legal_name: "",
    website_url: r.mode === "site" ? r.finalUrl : "",
    domain: r.mode === "site" ? r.domain : "",
    description: top(r.fields.description),
    // Segmento extraído é sinal fraco (tipo schema.org em inglês): só sugere, o usuário escolhe.
    segment: "",
    products_services: r.fields.productsServices.map((e) => e.value).join("\n"),
    city: top(r.fields.city),
    state: top(r.fields.state),
    address: top(r.fields.address),
    product_interest: "",
    priority: "medium",
    owner_id: ownerId,
    estimated_value: "",
    notes: "",
    contacts: r.contacts.map((c, i) => ({
      key: `${c.kind}-${c.normalized}-${i}`,
      kind: c.kind,
      value: c.value,
      label: c.label,
      isBusiness: c.isBusiness,
      // Só vem marcado o que tem evidência de canal empresarial e confiança acima de baixa.
      selected: c.isBusiness && c.confidence !== "low",
      confidence: c.confidence,
      sourceUrl: c.sourceUrl,
      snippet: c.snippet,
      collectedAt: c.collectedAt,
    })),
  };
}

export function emptyForm(ownerId: string): ReviewForm {
  return {
    name: "", legal_name: "", website_url: "", domain: "", description: "", segment: "", products_services: "",
    city: "", state: "", address: "", product_interest: "", priority: "medium", owner_id: ownerId, estimated_value: "",
    notes: "", contacts: [],
  };
}

export function payloadFromForm(f: ReviewForm, r: ExtractionResult | null, source: "url_import" | "manual"): LeadPayload {
  const contacts = f.contacts
    .filter((c) => c.selected && c.value.trim())
    .map((c) => ({
      kind: c.kind,
      value: c.value.trim(),
      label: c.label,
      is_business: c.isBusiness,
      source_url: c.sourceUrl,
      evidence: c.snippet,
      confidence: c.confidence,
      collected_at: c.collectedAt,
    }));
  const evidence = r
    ? (Object.entries(r.fields) as [string, Evidence[]][]).flatMap(([field, list]) =>
        list.slice(0, field === "productsServices" ? 15 : 3).map((e) => ({
          field,
          value: e.value,
          source_url: e.sourceUrl,
          evidence: e.snippet,
          confidence: e.confidence,
          collected_at: e.collectedAt,
        })),
      )
    : [];
  const sources = r
    ? r.mode === "social"
      ? [{ url: r.inputUrl, kind: "social" as const, http_status: null, fetched_at: null }]
      : r.pages.map((p) => ({ url: p.url, kind: "page" as const, http_status: p.status, fetched_at: r.fetchedAt }))
    : [];
  return {
    company: {
      name: f.name,
      legal_name: f.legal_name,
      website_url: f.website_url,
      domain: f.domain,
      description: f.description,
      segment: f.segment,
      products_services: f.products_services.split(/\n|;/).map((s) => s.trim()).filter(Boolean),
      city: f.city,
      state: f.state,
      address: f.address,
      product_interest: (f.product_interest || null) as "web" | "ai" | "flow" | "integrated" | null,
      priority: f.priority,
      owner_id: f.owner_id || null,
      estimated_value: f.estimated_value || null,
      notes: f.notes,
      source,
    },
    contacts,
    sources,
    evidence,
  };
}
