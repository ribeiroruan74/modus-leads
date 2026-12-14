"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { memberOrError } from "@/lib/auth";
import { normalizeContact, type NormalizedContact } from "@/lib/leads/contacts";
import { normalizeDomainInput, normalizeEmail, normalizePhone } from "@/lib/leads/normalize";
import { companyInputSchema, contactInputSchema, leadPayloadSchema, type LeadPayload } from "@/lib/leads/schema";
import { MANUAL_ACTIVITY_TYPES } from "@/lib/constants";
import type { Company, Contact } from "@/lib/types";

export type DuplicateMatch = { company_id: string; company_name: string; reasons: { reason: string; value: string }[] };
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; duplicates?: DuplicateMatch[]; fieldErrors?: Record<string, string> };

const uuid = z.string().uuid();

function zodMessage(err: z.ZodError): { error: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  for (const i of err.issues) {
    const key = i.path.join(".");
    if (!fieldErrors[key]) fieldErrors[key] = i.message;
  }
  return { error: err.issues[0]?.message || "Dados inválidos", fieldErrors };
}

function dbError(e: { code?: string; message?: string } | null): string {
  if (!e) return "Erro desconhecido";
  if (e.code === "23505") return "Já existe uma empresa com este domínio.";
  if (e.code === "42501") return "Sem permissão para esta operação.";
  return "Não foi possível salvar. Tente novamente.";
}

function normalizeAll(contacts: z.infer<typeof contactInputSchema>[]): { contacts: NormalizedContact[]; errors: string[] } {
  const out: NormalizedContact[] = [];
  const errors: string[] = [];
  for (const c of contacts) {
    const r = normalizeContact(c);
    if (r.ok) out.push(r.contact);
    else errors.push(r.error);
  }
  return { contacts: out, errors };
}

/** Verifica duplicidade por domínio, telefone e e-mail. */
export async function checkDuplicates(input: { domain?: string | null; phones?: string[]; emails?: string[]; excludeId?: string }): Promise<ActionResult<DuplicateMatch[]>> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  const domain = normalizeDomainInput(input.domain ?? null);
  const phones = [...new Set((input.phones ?? []).map((p) => normalizePhone(p)?.normalized).filter((x): x is string => !!x))];
  const emails = [...new Set((input.emails ?? []).map((e) => normalizeEmail(e)).filter((x): x is string => !!x))];
  if (!domain && !phones.length && !emails.length) return { ok: true, data: [] };
  const { data, error } = await s.supabase.rpc("find_duplicate_companies", { p_domain: domain, p_phones: phones, p_emails: emails });
  if (error) return { ok: false, error: dbError(error) };
  const map = new Map<string, DuplicateMatch>();
  for (const r of (data ?? []) as { company_id: string; company_name: string; reason: string; matched_value: string }[]) {
    if (r.company_id === input.excludeId) continue;
    const m = map.get(r.company_id) ?? { company_id: r.company_id, company_name: r.company_name, reasons: [] };
    m.reasons.push({ reason: r.reason, value: r.matched_value });
    map.set(r.company_id, m);
  }
  return { ok: true, data: [...map.values()] };
}

/** Cadastra uma empresa nova (importada, manual ou CSV). Recusa se houver duplicidade. */
export async function createLead(payload: LeadPayload): Promise<ActionResult<{ id: string }>> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  const parsed = leadPayloadSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const p = parsed.data;
  const { contacts, errors } = normalizeAll(p.contacts);
  if (errors.length) return { ok: false, error: errors[0] };
  const domain = p.company.domain ?? (p.company.website_url ? normalizeDomainInput(p.company.website_url) : null);

  const dup = await checkDuplicates({
    domain,
    phones: contacts.filter((c) => c.kind === "phone" || c.kind === "whatsapp").map((c) => c.normalized_value),
    emails: contacts.filter((c) => c.kind === "email").map((c) => c.value),
  });
  if (!dup.ok) return dup;
  if (dup.data.length) return { ok: false, error: "Esta empresa parece já estar cadastrada.", duplicates: dup.data };

  const { data, error } = await s.supabase.rpc("create_lead", {
    p: { company: { ...p.company, domain }, contacts, sources: p.sources, evidence: p.evidence },
  });
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: { id: data as string } };
}

export async function getCompanyForMerge(id: string): Promise<ActionResult<{ company: Company; contacts: Contact[] }>> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Empresa inválida" };
  const [{ data: company }, { data: contacts }] = await Promise.all([
    s.supabase.from("companies").select("*").eq("id", id).maybeSingle<Company>(),
    s.supabase.from("contacts").select("*").eq("company_id", id),
  ]);
  if (!company) return { ok: false, error: "Empresa não encontrada" };
  return { ok: true, data: { company, contacts: (contacts ?? []) as Contact[] } };
}

const MERGEABLE = [
  "name", "legal_name", "website_url", "description", "segment", "products_services", "city", "state", "address",
  "product_interest", "priority", "owner_id", "notes",
] as const;

/**
 * Atualiza uma empresa existente com dados de uma nova importação.
 * Só os campos listados em `set` (escolhidos pelo usuário) são alterados.
 */
export async function mergeLead(companyId: string, payload: LeadPayload & { set: Record<string, unknown> }): Promise<ActionResult<{ id: string }>> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const keys = Object.keys(payload.set ?? {}).filter((k): k is (typeof MERGEABLE)[number] => (MERGEABLE as readonly string[]).includes(k));
  const partial = companyInputSchema.partial().safeParse(payload.set ?? {});
  if (!partial.success) return { ok: false, ...zodMessage(partial.error) };
  const set: Record<string, unknown> = {};
  for (const k of keys) set[k] = (partial.data as Record<string, unknown>)[k] ?? null;

  const rest = leadPayloadSchema.omit({ company: true }).safeParse(payload);
  if (!rest.success) return { ok: false, ...zodMessage(rest.error) };
  const { contacts, errors } = normalizeAll(rest.data.contacts);
  if (errors.length) return { ok: false, error: errors[0] };

  const { error } = await s.supabase.rpc("merge_lead", {
    p_company_id: companyId,
    p: { set, contacts, sources: rest.data.sources, evidence: rest.data.evidence },
  });
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: { id: companyId } };
}

/** Edição completa a partir da ficha do lead. */
export async function updateCompany(id: string, input: unknown): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Empresa inválida" };
  const parsed = companyInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const c = parsed.data;
  const domain = c.domain ?? (c.website_url ? normalizeDomainInput(c.website_url) : null);
  if (domain) {
    const dup = await checkDuplicates({ domain, excludeId: id });
    if (dup.ok && dup.data.length) return { ok: false, error: `O domínio ${domain} já pertence a ${dup.data[0].company_name}.`, duplicates: dup.data };
  }
  const { error } = await s.supabase.from("companies").update({ ...c, domain }).eq("id", id);
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const quickSchema = z.object({
  priority: z.enum(["low", "medium", "high"]).optional(),
  estimated_value: companyInputSchema.shape.estimated_value.optional(),
  owner_id: companyInputSchema.shape.owner_id.optional(),
  next_action: companyInputSchema.shape.next_action.optional(),
  next_action_at: companyInputSchema.shape.next_action_at.optional(),
  notes: companyInputSchema.shape.notes.optional(),
  segment: companyInputSchema.shape.segment.optional(),
  product_interest: companyInputSchema.shape.product_interest.optional(),
});

export async function updateCompanyFields(id: string, input: z.input<typeof quickSchema>): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Empresa inválida" };
  const parsed = quickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in (input as object)));
  if (!Object.keys(patch).length) return { ok: true, data: undefined };
  const { error } = await s.supabase.from("companies").update(patch).eq("id", id);
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function moveStage(id: string, stageId: number): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(id).success || !Number.isInteger(stageId) || stageId < 1 || stageId > 9) {
    return { ok: false, error: "Movimentação inválida" };
  }
  const { error, count } = await s.supabase.from("companies").update({ stage_id: stageId }, { count: "exact" }).eq("id", id);
  if (error) return { ok: false, error: dbError(error) };
  if (!count) return { ok: false, error: "Empresa não encontrada" };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const activitySchema = z.object({
  type: z.enum(MANUAL_ACTIVITY_TYPES),
  description: z.string().transform((v) => v.trim()).pipe(z.string().min(1, "Descreva a atividade").max(4000)),
  occurred_at: z.string().datetime({ offset: true }).optional().nullable(),
  responsible_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  next_action: z.string().max(300).optional().nullable(),
  next_action_at: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("").transform(() => null)),
});

/** Registra atividade; se houver próxima ação, cria tarefa e atualiza a empresa. */
export async function addActivity(companyId: string, input: z.input<typeof activitySchema>): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const a = parsed.data;
  const { error } = await s.supabase.from("activities").insert({
    company_id: companyId,
    type: a.type,
    description: a.description,
    occurred_at: a.occurred_at ?? new Date().toISOString(),
    responsible_id: a.responsible_id ?? s.user.id,
  });
  if (error) return { ok: false, error: dbError(error) };
  const next = a.next_action?.trim();
  if (next) {
    const { error: tErr } = await s.supabase.from("tasks").insert({
      company_id: companyId,
      title: next.slice(0, 300),
      due_at: a.next_action_at ?? null,
      assignee_id: a.responsible_id ?? s.user.id,
    });
    if (tErr) return { ok: false, error: dbError(tErr) };
    await s.supabase.from("companies").update({ next_action: next.slice(0, 300), next_action_at: a.next_action_at ?? null }).eq("id", companyId);
  }
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const taskSchema = z.object({
  title: z.string().transform((v) => v.trim()).pipe(z.string().min(1, "Informe a tarefa").max(300)),
  due_at: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("").transform(() => null)),
  assignee_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
});

export async function addTask(companyId: string, input: z.input<typeof taskSchema>): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const { error } = await s.supabase.from("tasks").insert({ company_id: companyId, ...parsed.data, assignee_id: parsed.data.assignee_id ?? s.user.id });
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function setTaskStatus(taskId: string, done: boolean): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(taskId).success) return { ok: false, error: "Tarefa inválida" };
  const { data: task, error } = await s.supabase
    .from("tasks")
    .update({ status: done ? "done" : "open", completed_at: done ? new Date().toISOString() : null })
    .eq("id", taskId)
    .select("company_id, title")
    .maybeSingle();
  if (error || !task) return { ok: false, error: dbError(error) };
  if (done) {
    await s.supabase.from("activities").insert({ company_id: task.company_id, type: "follow_up", description: `Tarefa concluída: ${task.title}` });
  }
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function addContact(companyId: string, input: z.input<typeof contactInputSchema>): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const parsed = contactInputSchema.safeParse({ ...input, source_url: null, evidence: "Cadastrado manualmente", confidence: null });
  if (!parsed.success) return { ok: false, ...zodMessage(parsed.error) };
  const r = normalizeContact(parsed.data);
  if (!r.ok) return { ok: false, error: r.error };
  if (r.contact.kind === "phone" || r.contact.kind === "whatsapp" || r.contact.kind === "email") {
    const dup = await checkDuplicates({
      phones: r.contact.kind === "email" ? [] : [r.contact.normalized_value],
      emails: r.contact.kind === "email" ? [r.contact.value] : [],
      excludeId: companyId,
    });
    if (dup.ok && dup.data.length) return { ok: false, error: `Este contato já está cadastrado em ${dup.data[0].company_name}.`, duplicates: dup.data };
  }
  const { error } = await s.supabase.from("contacts").insert({ company_id: companyId, ...r.contact, collected_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.code === "23505" ? "Este contato já existe nesta empresa." : dbError(error) };
  await s.supabase.from("activities").insert({ company_id: companyId, type: "updated", description: `Contato adicionado: ${r.contact.value}` });
  revalidatePath(`/leads/${companyId}`);
  return { ok: true, data: undefined };
}

/** Exclusão de contato (correção / direito de eliminação). */
export async function deleteContact(contactId: string): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(contactId).success) return { ok: false, error: "Contato inválido" };
  const { data, error } = await s.supabase.from("contacts").delete().eq("id", contactId).select("company_id, kind").maybeSingle();
  if (error || !data) return { ok: false, error: dbError(error) };
  await s.supabase.from("activities").insert({ company_id: data.company_id, type: "updated", description: `Contato excluído (${data.kind})` });
  revalidatePath(`/leads/${data.company_id}`);
  return { ok: true, data: undefined };
}

export async function setContactDoNotContact(contactId: string, value: boolean): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(contactId).success) return { ok: false, error: "Contato inválido" };
  const { data, error } = await s.supabase.from("contacts").update({ do_not_contact: value }).eq("id", contactId).select("company_id, value").maybeSingle();
  if (error || !data) return { ok: false, error: dbError(error) };
  await s.supabase.from("activities").insert({
    company_id: data.company_id,
    type: "updated",
    description: value ? `Contato marcado como "não contatar": ${data.value}` : `Contato liberado para abordagem: ${data.value}`,
  });
  revalidatePath(`/leads/${data.company_id}`);
  return { ok: true, data: undefined };
}

export async function setCompanyDoNotContact(companyId: string, value: boolean, reason: string | null): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const { error } = await s.supabase
    .from("companies")
    .update({ do_not_contact: value, do_not_contact_reason: value ? (reason?.trim().slice(0, 300) || null) : null })
    .eq("id", companyId);
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/** Exclusão definitiva (LGPD). Somente admin, garantido também pela RLS. */
export async function deleteCompany(companyId: string): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (s.profile.role !== "admin") return { ok: false, error: "Somente administradores podem excluir empresas." };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const { error, count } = await s.supabase.from("companies").delete({ count: "exact" }).eq("id", companyId);
  if (error) return { ok: false, error: dbError(error) };
  if (!count) return { ok: false, error: "Empresa não encontrada" };
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function extendRetention(companyId: string): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (!uuid.safeParse(companyId).success) return { ok: false, error: "Empresa inválida" };
  const next = new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10);
  const { error } = await s.supabase.from("companies").update({ retention_review_at: next }).eq("id", companyId);
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/configuracoes");
  return { ok: true, data: undefined };
}

export async function setMemberAccess(profileId: string, patch: { active?: boolean; role?: "admin" | "member" }): Promise<ActionResult> {
  const s = await memberOrError();
  if ("error" in s) return { ok: false, error: s.error! };
  if (s.profile.role !== "admin") return { ok: false, error: "Somente administradores." };
  if (!uuid.safeParse(profileId).success) return { ok: false, error: "Usuário inválido" };
  if (profileId === s.user.id) return { ok: false, error: "Você não pode alterar o próprio acesso." };
  const clean: Record<string, unknown> = {};
  if (typeof patch.active === "boolean") clean.active = patch.active;
  if (patch.role === "admin" || patch.role === "member") clean.role = patch.role;
  const { error } = await s.supabase.from("profiles").update(clean).eq("id", profileId);
  if (error) return { ok: false, error: dbError(error) };
  revalidatePath("/configuracoes");
  return { ok: true, data: undefined };
}
