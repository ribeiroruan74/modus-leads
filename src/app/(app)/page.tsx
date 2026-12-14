import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarCheck, FileText, Handshake, MessageSquare, ScanSearch, Search, Sparkles, Trophy, Users, Wallet } from "lucide-react";
import { buttonClass, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { BarList, ColumnChart, Funnel } from "@/components/charts";
import { requireMember } from "@/lib/auth";
import { ACTIVITY_TYPES, PRODUCT_INTEREST, SOURCE_LABEL } from "@/lib/constants";
import { cx, formatBRL, formatNumber, relativeTime } from "@/lib/format";
import type { DashboardMetrics } from "@/lib/types";

export const metadata: Metadata = { title: "Overview" };

function Kpi({ label, value, icon: Icon, hint, accent }: { label: string; value: string; icon: typeof Users; hint?: string; accent?: boolean }) {
  return (
    <Card className={cx("p-4 sm:p-5", accent && "border-lime/25 bg-gradient-to-br from-lime/[0.07] to-transparent")}>
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-medium text-muted">{label}</p>
        <Icon className={cx("size-4", accent ? "text-lime" : "text-graphite")} strokeWidth={1.8} />
      </div>
      <p className="mt-3 text-[28px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {hint && <p className="mt-2 text-[11.5px] text-subtle">{hint}</p>}
    </Card>
  );
}

export default async function DashboardPage() {
  const { supabase, profile } = await requireMember();
  const [{ data: m, error }, { data: recent }] = await Promise.all([
    supabase.rpc("dashboard_metrics", { p_days: 30 }),
    supabase.from("activities").select("id, type, description, created_at, company_id, companies(name)").order("created_at", { ascending: false }).limit(12),
  ]);
  const metrics = m as DashboardMetrics | null;
  const first = profile.full_name?.split(" ")[0];

  if (error || !metrics) {
    return (
      <>
        <PageHeader title="Overview" />
        <Card><EmptyState title="Não foi possível carregar os indicadores" description="Verifique se as migrations do banco foram aplicadas (veja o README)." /></Card>
      </>
    );
  }

  const weekFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const weekly = metrics.weekly.map((w) => ({ label: weekFmt.format(new Date(w.week + "T00:00:00Z")), full: new Date(w.week + "T00:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC" }), value: w.count }));
  const funnel = metrics.funnel.filter((f) => f.stage_id <= 8).map((f) => ({ name: f.name, reached: f.reached }));
  const lost = metrics.funnel.find((f) => f.stage_id === 9)?.current ?? 0;
  const interest = metrics.by_interest.map((r) => ({ label: r.key === "none" ? "Não definido" : PRODUCT_INTEREST[r.key as keyof typeof PRODUCT_INTEREST] ?? r.key, value: r.count }));
  const sources = metrics.by_source.map((r) => ({ label: SOURCE_LABEL[r.key as keyof typeof SOURCE_LABEL] ?? r.key, value: r.count }));

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={first ? `Olá, ${first}` : "Operação comercial"}
        description="Indicadores calculados em tempo real a partir do banco."
        actions={<Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar empresa</Link>}
      />

      {metrics.total === 0 ? (
        <Card className="mb-6 overflow-hidden grid-bg">
          <EmptyState
            icon={<Sparkles className="size-5 text-lime" />}
            title="Nenhum lead ainda"
            description="Os indicadores aparecem assim que a primeira empresa for cadastrada. Comece colando a URL de um site."
            action={<Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar primeira empresa</Link>}
          />
        </Card>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi label="Total de leads" value={formatNumber(metrics.total)} icon={Users} />
        <Kpi label="Novos leads" value={formatNumber(metrics.new)} icon={ArrowUpRight} hint="últimos 30 dias" />
        <Kpi label="Leads pesquisados" value={formatNumber(metrics.researched)} icon={Search} hint="alcançaram “Pesquisado”" />
        <Kpi label="Contatos realizados" value={formatNumber(metrics.contacted)} icon={MessageSquare} hint="alcançaram “Primeiro contato”" />
        <Kpi label="Reuniões agendadas" value={formatNumber(metrics.meetings)} icon={CalendarCheck} />
        <Kpi label="Propostas enviadas" value={formatNumber(metrics.proposals)} icon={FileText} />
        <Kpi label="Negócios fechados" value={formatNumber(metrics.won)} icon={Trophy} hint={metrics.won_value ? formatBRL(metrics.won_value) : undefined} />
        <Kpi label="Valor potencial do pipeline" value={formatBRL(metrics.pipeline_value)} icon={Wallet} accent hint={metrics.without_value ? `${metrics.without_value} negócio(s) sem valor estimado` : "negócios em aberto"} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Evolução de leads" description="Novos cadastros por semana" />
          <div className="px-5 pb-5"><ColumnChart data={weekly} caption="Novos leads por semana nas últimas 12 semanas" /></div>
        </Card>
        <Card>
          <CardHeader title="Conversão por etapa" description={lost ? `${lost} lead(s) perdido(s)` : undefined} />
          <div className="px-5 pb-5"><Funnel data={funnel} caption="Leads que alcançaram cada etapa" /></div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <Card>
          <CardHeader title="Leads por segmento" />
          <div className="px-5 pb-5"><BarList data={metrics.by_segment.map((s) => ({ label: s.label, value: s.count }))} caption="Leads por segmento" /></div>
        </Card>
        <Card>
          <CardHeader title="Por produto de interesse" />
          <div className="px-5 pb-5"><BarList data={interest} caption="Leads por produto de interesse" /></div>
        </Card>
        <Card>
          <CardHeader title="Origem dos leads" />
          <div className="px-5 pb-5"><BarList data={sources} caption="Leads por origem" /></div>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Atividades recentes" action={<Link href="/atividades" className="text-[12.5px] text-muted hover:text-lime">Ver todas</Link>} />
        <div className="px-5 pb-4">
          {(recent ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-subtle">Nada registrado ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {(recent ?? []).map((a) => {
                const company = (a.companies as unknown as { name: string } | null)?.name;
                return (
                  <li key={a.id} className="flex items-start gap-3 py-2.5">
                    <Handshake className="mt-0.5 size-4 text-graphite shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <Link href={`/leads/${a.company_id}`} className="font-medium hover:text-lime">{company}</Link>
                        <span className="text-muted"> · {a.description}</span>
                      </p>
                      <p className="text-[11.5px] text-subtle">{ACTIVITY_TYPES[a.type as keyof typeof ACTIVITY_TYPES] ?? a.type} · {relativeTime(a.created_at)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}
