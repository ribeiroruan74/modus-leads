import { z } from "zod";
import { BR_STATES, cleanText, normalizeDomainInput } from "./normalize";

const optText = (max: number) =>
  z
    .string()
    .max(max * 2)
    .optional()
    .nullable()
    .transform((v) => (v == null ? null : cleanText(v, max) || null));

const optUrl = z
  .string()
  .max(2048)
  .optional()
  .nullable()
  .transform((v, ctx) => {
    const t = v?.trim();
    if (!t) return null;
    try {
      const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
      return u.toString();
    } catch {
      ctx.addIssue({ code: "custom", message: "URL inválida" });
      return z.NEVER;
    }
  });

export const companyInputSchema = z.object({
  name: z
    .string()
    .transform((v) => cleanText(v, 200))
    .refine((v) => v.length > 0, "Informe o nome da empresa"),
  legal_name: optText(200),
  website_url: optUrl,
  domain: z
    .string()
    .optional()
    .nullable()
    .transform((v) => normalizeDomainInput(v)),
  description: optText(2000),
  segment: optText(80),
  products_services: z
    .array(z.string())
    .max(40)
    .optional()
    .default([])
    .transform((arr) => [...new Set(arr.map((s) => cleanText(s, 120)).filter(Boolean))]),
  city: optText(100),
  state: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      const s = v?.trim().toUpperCase();
      return s && (BR_STATES as readonly string[]).includes(s) ? s : null;
    }),
  address: optText(400),
  product_interest: z.enum(["web", "ai", "flow", "integrated"]).optional().nullable().or(z.literal("").transform(() => null)),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  owner_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  estimated_value: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (v == null || v === "") return null;
      const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n) || n < 0) {
        ctx.addIssue({ code: "custom", message: "Valor estimado inválido" });
        return z.NEVER;
      }
      return Math.round(n * 100) / 100;
    }),
  notes: optText(4000),
  next_action: optText(300),
  next_action_at: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("").transform(() => null)),
});

export type CompanyInput = z.infer<typeof companyInputSchema>;

export const CONTACT_KINDS = [
  "phone", "whatsapp", "email", "form", "contact_page", "instagram", "linkedin", "facebook", "youtube", "tiktok", "x", "other_social",
] as const;

export const contactInputSchema = z.object({
  kind: z.enum(CONTACT_KINDS),
  value: z.string().min(1).max(600),
  label: z.string().max(80).optional().nullable(),
  is_business: z.boolean().default(true),
  source_url: z.string().max(2048).optional().nullable(),
  evidence: z.string().max(600).optional().nullable(),
  confidence: z.enum(["high", "medium", "low"]).optional().nullable(),
  collected_at: z.string().optional().nullable(),
});

export type ContactInput = z.infer<typeof contactInputSchema>;

export const evidenceInputSchema = z.object({
  field: z.string().max(40),
  value: z.string().max(1000),
  source_url: z.string().max(2048).optional().nullable(),
  evidence: z.string().max(600).optional().nullable(),
  confidence: z.enum(["high", "medium", "low"]).optional().nullable(),
  collected_at: z.string().optional().nullable(),
});

export const sourceInputSchema = z.object({
  url: z.string().max(2048),
  kind: z.enum(["page", "social", "manual", "csv"]).default("page"),
  http_status: z.number().int().optional().nullable(),
  fetched_at: z.string().optional().nullable(),
});

export const leadPayloadSchema = z.object({
  company: companyInputSchema.extend({ source: z.enum(["url_import", "manual", "csv"]).default("manual") }),
  contacts: z.array(contactInputSchema).max(60).default([]),
  sources: z.array(sourceInputSchema).max(10).default([]),
  evidence: z.array(evidenceInputSchema).max(80).default([]),
});

export type LeadPayload = z.input<typeof leadPayloadSchema>;
