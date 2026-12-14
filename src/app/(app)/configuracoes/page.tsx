import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleDashed, Database, ShieldCheck, Sparkles, Users } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { isAIConfigured, scraperLimits } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { SCRAPER_USER_AGENT } from "@/lib/scraper/safe-fetch";
import { MAX_PAGES_PER_IMPORT } from "@/lib/scraper";
import type { Profile } from "@/lib/types";
import { ExtendRetentionButton, MembersTable } from "./members";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const { supabase, user, profile } = await requireMember();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: members }, { data: retention }, { data: runs }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at"),
    supabase.from("companies").select("id, name, retention_review_at").lte("retention_review_at", today).order("retention_review_at").limit(50),
    supabase.from("scrape_runs").select("id, url, status, error, pages_fetched, created_at").order("created_at", { ascending: false }).limit(10),
  ]);
  const limits = scraperLimits();
  const integrations = [
    { ok: true, name: "Supabase", detail: "Banco e autenticação conectados" },
    { ok: isAIConfigured(), name: "Claude API", detail: isAIConfigured() ? "Chave configurada no servidor" : "Defina ANTHROPIC_API_KEY para habilitar a Fase 2" },
  ];
  return (
    <>
      <PageHeader eyebrow="Sistema" title="Configurações" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader title="Equipe" icon={<Users className="size-3.5" />} description="Usuários são convidados pelo painel do Supabase (Authentication > Users) e ativados aqui por um administrador." />
          <div className="px-5 pb-4"><MembersTable members={(members ?? []) as Profile[]} currentUserId={user.id} isAdmin={profile.role === "admin"} /></div>
        </Card>
        <Card>
          <CardHeader title="Integrações" icon={<Database className="size-3.5" />} />
          <ul className="px-5 pb-5 space-y-3">
            {integrations.map((i) => (
              <li key={i.name} className="flex gap-3">
                {i.ok ? <CheckCircle2 className="size-4 text-lime mt-0.5" /> : <CircleDashed className="size-4 text-graphite mt-0.5" />}
                <div><p className="text-sm font-medium">{i.name}</p><p className="text-[12.5px] text-subtle">{i.detail}</p></div>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Política do scraper" icon={<Sparkles className="size-3.5" />} />
          <ul className="px-5 pb-5 space-y-1.5 text-[13px] text-muted list-disc pl-9">
            <li>Até {MAX_PAGES_PER_IMPORT} páginas do mesmo domínio por importação</li>
            <li>Respeita robots.txt (bloqueia tudo se ele estiver indisponível)</li>
            <li>Limite: {limits.per10min} importações a cada 10 min e {limits.perDay} por dia, por usuário</li>
            <li>Sem login, CAPTCHA, paywall ou perfis de redes sociais</li>
            <li className="break-all">User-Agent: {SCRAPER_USER_AGENT}</li>
          </ul>
        </Card>
        <Card>
          <CardHeader title="LGPD: revisão de retenção" icon={<ShieldCheck className="size-3.5" />} description="Leads com revisão vencida. Decida manter (com justificativa comercial) ou excluir os dados na ficha." />
          <div className="px-5 pb-4">
            {(retention ?? []).length === 0 ? <p className="text-sm text-subtle py-2">Nenhuma revisão pendente.</p> : (
              <ul className="divide-y divide-line">
                {(retention ?? []).map((c) => (
                  <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                    <Link href={`/leads/${c.id}`} className="hover:text-lime flex-1 truncate">{c.name}</Link>
                    <span className="text-[12px] text-subtle">{formatDate(c.retention_review_at + "T12:00:00Z")}</span>
                    <ExtendRetentionButton id={c.id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Suas últimas importações" />
          <ul className="px-5 pb-4 divide-y divide-line">
            {(runs ?? []).length === 0 && <li className="py-2 text-sm text-subtle">Nenhuma importação.</li>}
            {(runs ?? []).map((r) => (
              <li key={r.id} className="py-2 text-[13px]">
                <div className="flex gap-2"><span className="truncate flex-1">{r.url}</span><span className={r.status === "done" ? "text-lime" : r.status === "running" ? "text-muted" : "text-warn"}>{{ done: "concluída", running: "em andamento", error: "erro", blocked: "bloqueada" }[r.status as string]}</span></div>
                {r.error && <p className="text-[11.5px] text-subtle truncate">{r.error}</p>}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
