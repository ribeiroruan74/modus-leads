import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft, Ban, Building2, Clock, ExternalLink, FileText, Globe, History, Briefcase, ListChecks, Mail, MapPin, MessageCircle, Phone,
  ShieldCheck, Sparkles, Target, Link2,
} from "lucide-react";
import { Badge, buttonClass, Card, CardHeader, ConfidenceBadge, PriorityBadge } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { ACTIVITY_TYPES, PRODUCT_INTEREST, SOURCE_LABEL } from "@/lib/constants";
import { isAIConfigured } from "@/lib/env";
import { cx, formatBRL, formatDate, formatDateTime, initials } from "@/lib/format";
import type { Activity, Company, Contact, FieldEvidenceRow, LeadSourceRow, Profile, Stage, Task } from "@/lib/types";
import { ActivityComposer, ContactsPanel, DealFields, EditCompany, GovernancePanel, StageSelect, TaskList } from "./panels";

const FIELD_LABEL: Record<string, string> = {
  name: "Nome", description: "Descrição", segment: "Segmento", productsServices: "Produtos e serviços", address: "Endereço", city: "Cidade", state: "UF",
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { supabase } = await requireMember();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { title: "Lead" };
  const { data } = await supabase.from("companies").select("name").eq("id", id).maybeSingle();
  return { title: data?.name ?? "Lead" };
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user, profile } = await requireMember();

  const [{ data: company }, contactsQ, activitiesQ, tasksQ, sourcesQ, evidenceQ, proposalsQ, analysesQ, stagesQ, membersQ] = await Promise.all([
    supabase.from("companies").select("*").eq("id", id).maybeSingle<Company>(),
    supabase.from("contacts").select("*").eq("company_id", id).order("created_at"),
    supabase.from("activities").select("*").eq("company_id", id).order("occurred_at", { ascending: false }).limit(200),
    supabase.from("tasks").select("*").eq("company_id", id).order("status").order("due_at", { ascending: true, nullsFirst: false }),
    supabase.from("lead_sources").select("*").eq("company_id", id).order("created_at"),
    supabase.from("field_evidence").select("*").eq("company_id", id).order("collected_at", { ascending: false }),
    supabase.from("proposals").select("id, category, status, created_at").eq("company_id", id).order("created_at", { ascending: false }),
    supabase.from("lead_analyses").select("id, model, created_at").eq("company_id", id).order("created_at", { ascending: false }).limit(5),
    supabase.from("pipeline_stages").select("*").order("position"),
    supabase.from("profiles").select("id, full_name, email").eq("active", true).order("full_name"),
  ]);
  if (!company) notFound();

  const contacts = (contactsQ.data ?? []) as Contact[];
  const activities = (activitiesQ.data ?? []) as Activity[];
  const tasks = (tasksQ.data ?? []) as Task[];
  const sources = (sourcesQ.data ?? []) as LeadSourceRow[];
  const evidence = (evidenceQ.data ?? []) as FieldEvidenceRow[];
  const stages = (stagesQ.data ?? []) as Stage[];
  const members = (membersQ.data ?? []) as Pick<Profile, "id" | "full_name" | "email">[];
  const memberName = (mid: string | null) => members.find((m) => m.id === mid)?.full_name || members.find((m) => m.id === mid)?.email || "Usuário removido";

  const usable = contacts.filter((c) => !c.do_not_contact);
  const blocked = company.do_not_contact;
  const firstOf = (k: string) => usable.find((c) => c.kind === k);
  const wa = firstOf("whatsapp");
  const email = firstOf("email");
  const phone = firstOf("phone");
  const linkedin = firstOf("linkedin");
  const stage = stages.find((s) => s.id === company.stage_id);

  const quick = [
    company.website_url && { href: company.website_url, label: "Site", icon: Globe },
    !blocked && wa && { href: `https://wa.me/${wa.normalized_value}`, label: "WhatsApp", icon: MessageCircle },
    !blocked && email && { href: `mailto:${email.value}`, label: "E-mail", icon: Mail },
    !blocked && phone && { href: `tel:+${phone.normalized_value}`, label: "Ligar", icon: Phone },
    linkedin && { href: linkedin.value, label: "LinkedIn", icon: Briefcase },
  ].filter(Boolean) as { href: string; label: string; icon: typeof Globe }[];

  return (
    <>
      <Link href="/leads" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg mb-4">
        <ArrowLeft className="size-3.5" /> Leads
      </Link>

      <header className="mb-6 animate-fade-in">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <div className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line bg-surface-2 text-lg font-semibold text-lime">{initials(company.name)}</div>
            <div className="min-w-0">
              <h1 className="text-[26px] font-semibold tracking-[-0.02em] leading-tight">{company.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                {company.domain && <span>{company.domain}</span>}
                {company.segment && <Badge>{company.segment}</Badge>}
                {company.product_interest && <Badge tone="lime">{PRODUCT_INTEREST[company.product_interest]}</Badge>}
                <PriorityBadge priority={company.priority} />
                {blocked && <Badge tone="danger"><Ban className="size-3" /> Não contatar</Badge>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <a key={q.label} href={q.href} target={q.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer nofollow" className={buttonClass("secondary", "sm")}>
                <q.icon className="size-3.5" /> {q.label}
              </a>
            ))}
          </div>
        </div>
        {blocked && <p className="mt-3 text-[12.5px] text-danger">Botões de contato desativados: esta empresa pediu para não ser abordada.</p>}
        <div className="mt-5">
          <StageSelect company={company} stages={stages} />
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5 min-w-0">
          <Card as="section">
            <CardHeader title="Informações gerais" icon={<Building2 className="size-3.5" />} />
            <div className="px-5 pb-5">
              <EditCompany company={company} members={members}>
                <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 text-sm">
                  <div className="sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1">Descrição</dt>
                    <dd className="text-fg/90 leading-relaxed">{company.description || <span className="text-graphite">Sem descrição</span>}</dd>
                  </div>
                  {company.legal_name && <div><dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1">Razão social</dt><dd>{company.legal_name}</dd></div>}
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1">Localização</dt>
                    <dd className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 size-3.5 text-graphite shrink-0" />
                      <span>{[company.address, [company.city, company.state].filter(Boolean).join("/")].filter(Boolean).join(" · ") || <span className="text-graphite">Não informada</span>}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1">Origem</dt>
                    <dd>{SOURCE_LABEL[company.source]} · {formatDate(company.created_at)}</dd>
                  </div>
                  {company.products_services.length > 0 && (
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1.5">Produtos e serviços</dt>
                      <dd className="flex flex-wrap gap-1.5">{company.products_services.map((s) => <Badge key={s}>{s}</Badge>)}</dd>
                    </div>
                  )}
                  {company.notes && (
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] uppercase tracking-[0.06em] text-subtle mb-1">Observações</dt>
                      <dd className="whitespace-pre-wrap text-fg/90">{company.notes}</dd>
                    </div>
                  )}
                </dl>
              </EditCompany>
            </div>
          </Card>

          <Card as="section">
            <CardHeader title="Inteligência comercial" icon={<Sparkles className="size-3.5 text-lime" />} />
            <div className="px-5 pb-5">
              {(analysesQ.data ?? []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-line-strong p-5">
                  <p className="text-sm font-medium">Nenhuma análise gerada</p>
                  <p className="mt-1 text-[13px] text-subtle leading-relaxed">
                    {isAIConfigured()
                      ? "A análise de oportunidades com a Claude API chega na Fase 2. A chave já está configurada no servidor."
                      : "A análise de oportunidades usa a Claude API (Fase 2) e exige ANTHROPIC_API_KEY no servidor. Até lá, esta seção não exibe nenhum conteúdo simulado."}
                  </p>
                </div>
              ) : (
                <ul className="text-sm">{(analysesQ.data ?? []).map((a) => <li key={a.id}>{a.model} · {formatDateTime(a.created_at)}</li>)}</ul>
              )}
            </div>
          </Card>

          <Card as="section">
            <CardHeader title="Histórico" icon={<History className="size-3.5" />} description="Contatos, movimentações e alterações, em ordem cronológica." />
            <div className="px-5 pb-5">
              <ActivityComposer companyId={company.id} members={members} currentUserId={user.id} />
              <ol className="mt-5 relative border-l border-line ml-2 space-y-4">
                {activities.map((a) => {
                  const system = ["stage_change", "created", "imported", "updated"].includes(a.type);
                  return (
                    <li key={a.id} className="ml-5 relative">
                      <span className={cx("absolute -left-[26.5px] top-1.5 size-2.5 rounded-full ring-4 ring-surface", system ? "bg-graphite" : "bg-lime")} />
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                        <span className={cx("font-medium", system ? "text-muted" : "text-lime")}>{ACTIVITY_TYPES[a.type as keyof typeof ACTIVITY_TYPES] ?? a.type}</span>
                        <span className="text-subtle">{formatDateTime(a.occurred_at)}</span>
                        <span className="text-graphite">· {a.user_id ? memberName(a.user_id) : "Sistema"}</span>
                        {a.responsible_id && a.responsible_id !== a.user_id && <span className="text-graphite">· resp. {memberName(a.responsible_id)}</span>}
                      </div>
                      <p className={cx("mt-0.5 text-sm whitespace-pre-wrap", system ? "text-muted" : "text-fg")}>{a.description}</p>
                    </li>
                  );
                })}
              </ol>
            </div>
          </Card>

          <Card as="section">
            <CardHeader title="Propostas" icon={<FileText className="size-3.5" />} />
            <div className="px-5 pb-5">
              {(proposalsQ.data ?? []).length === 0 ? (
                <p className="text-sm text-subtle">Nenhuma proposta associada. A geração de propostas em PDF está prevista para a Fase 3.</p>
              ) : (
                <ul className="text-sm space-y-1">
                  {(proposalsQ.data ?? []).map((p) => <li key={p.id}>{PRODUCT_INTEREST[p.category as keyof typeof PRODUCT_INTEREST]} · {p.status} · {formatDate(p.created_at)}</li>)}
                </ul>
              )}
            </div>
          </Card>

          <Card as="section">
            <CardHeader title="Fontes" icon={<Link2 className="size-3.5" />} description="Páginas usadas para identificar as informações e a evidência de cada campo." />
            <div className="px-5 pb-5 space-y-4">
              {sources.length === 0 && evidence.length === 0 ? (
                <p className="text-sm text-subtle">Cadastro manual, sem fontes de coleta registradas.</p>
              ) : (
                <>
                  <ul className="space-y-1.5">
                    {sources.map((s) => (
                      <li key={s.id} className="flex items-center gap-2 text-[13px]">
                        <Globe className="size-3.5 text-graphite shrink-0" />
                        <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:text-lime break-all inline-flex items-center gap-1">{s.url} <ExternalLink className="size-3 text-graphite shrink-0" /></a>
                        {s.http_status && <Badge className="ml-auto">{s.http_status}</Badge>}
                        {s.fetched_at && <span className="text-[11px] text-subtle whitespace-nowrap">{formatDate(s.fetched_at)}</span>}
                      </li>
                    ))}
                  </ul>
                  {evidence.length > 0 && (
                    <details className="group">
                      <summary className="cursor-pointer text-[13px] text-muted hover:text-fg">Ver {evidence.length} evidência(s) de campos</summary>
                      <ul className="mt-3 space-y-2">
                        {evidence.map((e) => (
                          <li key={e.id} className="rounded-lg border border-line bg-surface-2/50 px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] text-muted">{FIELD_LABEL[e.field] ?? e.field}</span>
                              <ConfidenceBadge level={e.confidence} />
                            </div>
                            <p className="text-sm mt-0.5">{e.value}</p>
                            {e.evidence && <p className="text-[11.5px] text-subtle mt-0.5">“{e.evidence}”</p>}
                            <p className="text-[11px] text-graphite mt-0.5 break-all">{e.source_url} · {formatDate(e.collected_at)}</p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </div>
          </Card>
        </div>

        <aside className="space-y-5 min-w-0">
          <Card>
            <CardHeader title="Negócio" icon={<Target className="size-3.5" />} action={<span className="text-sm font-semibold tabular-nums">{formatBRL(company.estimated_value)}</span>} />
            <div className="px-5 pb-5">
              <p className="text-[12px] text-subtle mb-4">
                {stage?.name} desde {formatDate(company.stage_changed_at)}
              </p>
              <DealFields company={company} members={members} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Contatos" icon={<Phone className="size-3.5" />} />
            <div className="px-5 pb-5"><ContactsPanel companyId={company.id} contacts={contacts} /></div>
          </Card>
          <Card>
            <CardHeader title="Atividades e tarefas" icon={<ListChecks className="size-3.5" />} />
            <div className="px-3 pb-5"><TaskList companyId={company.id} tasks={tasks} members={members} /></div>
          </Card>
          <Card>
            <CardHeader title="LGPD e governança" icon={<ShieldCheck className="size-3.5" />} />
            <div className="px-5 pb-5"><GovernancePanel company={company} isAdmin={profile.role === "admin"} /></div>
          </Card>
          <p className="flex items-center gap-1.5 px-1 text-[11.5px] text-graphite">
            <Clock className="size-3" /> Atualizado em {formatDateTime(company.updated_at)}
          </p>
        </aside>
      </div>
    </>
  );
}
