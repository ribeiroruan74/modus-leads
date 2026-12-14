export type Confidence = "high" | "medium" | "low";

/** Um valor extraído com a prova de onde veio. */
export interface Evidence {
  value: string;
  sourceUrl: string;
  snippet: string | null;
  confidence: Confidence;
  collectedAt: string;
}

export type ContactKind =
  | "phone"
  | "whatsapp"
  | "email"
  | "form"
  | "contact_page"
  | "instagram"
  | "linkedin"
  | "facebook"
  | "youtube"
  | "tiktok"
  | "x"
  | "other_social";

export interface ContactCandidate extends Evidence {
  kind: ContactKind;
  /** Valor normalizado usado para deduplicação (dígitos com DDI, e-mail minúsculo, URL canônica). */
  normalized: string;
  /** Rótulo legível: "Comercial", "Atendimento", "Fixo", "0800"... */
  label: string | null;
  /** false quando não há evidência de que seja um canal empresarial. */
  isBusiness: boolean;
}

export interface PageVisit {
  url: string;
  status: number | null;
  title: string | null;
  role: "home" | "contact" | "about" | "services" | "other";
}

export interface SkippedPage {
  url: string;
  reason: string;
}

export interface ExtractionFields {
  name: Evidence[];
  description: Evidence[];
  segment: Evidence[];
  productsServices: Evidence[];
  address: Evidence[];
  city: Evidence[];
  state: Evidence[];
}

export interface ExtractionResult {
  mode: "site" | "social";
  inputUrl: string;
  finalUrl: string;
  domain: string;
  fetchedAt: string;
  pages: PageVisit[];
  skipped: SkippedPage[];
  fields: ExtractionFields;
  contacts: ContactCandidate[];
  warnings: string[];
}

export type ProgressStep = 1 | 2 | 3 | 4 | 5;

export type ProgressEvent =
  | { type: "step"; step: ProgressStep; status: "running" | "done"; detail?: string }
  | { type: "result"; result: ExtractionResult }
  | { type: "error"; message: string; code: string };

export const STEP_LABELS: Record<ProgressStep, string> = {
  1: "Acessando o site",
  2: "Identificando informações institucionais",
  3: "Analisando páginas de contato",
  4: "Extraindo informações comerciais",
  5: "Organizando os dados",
};

export function emptyFields(): ExtractionFields {
  return { name: [], description: [], segment: [], productsServices: [], address: [], city: [], state: [] };
}
