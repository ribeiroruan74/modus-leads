import type { Metadata } from "next";
import Link from "next/link";
import { Ban, Download, Plus, ScanSearch, Users } from "lucide-react";
import { Badge, buttonClass, Card, EmptyState, PageHeader, PriorityBadge } from "@/components/ui";
import { FilterBar } from "@/components/leads/filter-bar";
import { requireMember } from "@/lib/auth";
import { PRODUCT_INTEREST } from "@/lib/constants";
import { formatBRL, formatDate, relativeTime } from "@/lib/format";
import { applyLeadFilters, distinctSegments, SORTS, type LeadFilters } from "@/lib/leads/query";
import type { Company, Profile, Stage } from "@/lib/types";

export const metadata: Metadata = { title: "Leads" };
const PAGE_SIZE = 50;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<LeadFilters & { page?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const sort = SORTS[sp.sort ?? "recent"] ?? SORTS.recent;
  const page = Math.max(1, Number(sp.page) || 1);

  let query = supabase.from("companies").select("*", { count: "exact" });
  query = applyLeadFilters(query, sp);
  query = query.order(sort.column, { ascending: sort.ascending, nullsFirst: false }).order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const [{ data, count, error }, { data: stages }, { data: profiles }, segments] = await Promise.all([
    query,
    supabase.from("pipeline_stages").select("*").order("position"),
    supabase.from("profiles").select("id, full_name, email").eq("active", true),
    distinctSegments(supabase),
  ]);
  const companies = (data ?? []) as Company[];
  const stageMap = new Map(((stages ?? []) as Stage[]).map((s) => [s.id, s]));
  const owners = ((profiles ?? []) as Profile[]).map((p) => ({ id: p.id, name: p.full_name || p.email }));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string" && v) as [string, string][]);
    u.set("page", String(p));
    return `/leads?${u.toString()}`;
  };

  return (
    <>
      <PageHeader
        eyebrow="CRM"
        title="Leads"
        description={`${total} empresa${total === 1 ? "" : "s"} ${Object.keys(sp).some((k) => k !== "sort" && k !== "page" && sp[k as keyof typeof sp]) ? "encontrada(s) com os filtros" : "cadastrada(s)"}`}
        actions={
          <>
            <a href="/api/leads/export" className={buttonClass("secondary")}><Download className="size-4" /> Exportar CSV</a>
            <Link href="/leads/novo" className={buttonClass("secondary")}><Plus className="size-4" /> Manual</Link>
            <Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar</Link>
          </>
        }
      />
      <FilterBar segments={segments} stages={(stages ?? []) as Stage[]} owners={owners} sorts={SORTS} />
      {error && <p className="text-danger text-sm mb-4">Erro ao carregar leads.</p>}
      <Card className="overflow-hidden">
        {companies.length === 0 ? (
          <EmptyState
            icon={<Users className="size-5" />}
            title={total === 0 && !sp.q ? "Nenhum lead cadastrado ainda" : "Nenhum lead encontrado"}
            description={total === 0 && !sp.q ? "Comece importando uma empresa pela URL do site." : "Ajuste os filtros ou a busca."}
            action={<Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar empresa</Link>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-[0.06em] text-subtle border-b border-line">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Empresa</th>
                  <th className="text-left font-medium px-4 py-3">Etapa</th>
                  <th className="text-left font-medium px-4 py-3 hidden md:table-cell">Segmento</th>
                  <th className="text-left font-medium px-4 py-3 hidden lg:table-cell">Produto</th>
                  <th className="text-left font-medium px-4 py-3">Prioridade</th>
                  <th className="text-right font-medium px-4 py-3 hidden sm:table-cell">Valor</th>
                  <th className="text-left font-medium px-4 py-3 hidden xl:table-cell">Próxima ação</th>
                  <th className="text-left font-medium px-4 py-3 hidden xl:table-cell">Responsável</th>
                  <th className="text-right font-medium px-5 py-3 hidden md:table-cell">Criado</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => {
                  const st = stageMap.get(c.stage_id);
                  const overdue = c.next_action_at && new Date(c.next_action_at) < new Date();
                  return (
                    <tr key={c.id} className="border-b border-line last:border-0 hover:bg-surface-2/60 transition-colors">
                      <td className="px-5 py-3 max-w-[280px]">
                        <Link href={`/leads/${c.id}`} className="font-medium hover:text-lime flex items-center gap-1.5">
                          <span className="truncate">{c.name}</span>
                          {c.do_not_contact && <Ban className="size-3.5 text-danger shrink-0" aria-label="Não contatar" />}
                        </Link>
                        <p className="text-[12px] text-subtle truncate">{c.domain ?? [c.city, c.state].filter(Boolean).join("/") ?? ""}</p>
                      </td>
                      <td className="px-4 py-3"><Badge tone={st?.is_won ? "lime" : st?.is_lost ? "danger" : "neutral"}>{st?.name}</Badge></td>
                      <td className="px-4 py-3 hidden md:table-cell text-muted">{c.segment ?? <span className="text-graphite">-</span>}</td>
                      <td className="px-4 py-3 hidden lg:table-cell text-muted">{c.product_interest ? PRODUCT_INTEREST[c.product_interest] : <span className="text-graphite">-</span>}</td>
                      <td className="px-4 py-3"><PriorityBadge priority={c.priority} /></td>
                      <td className="px-4 py-3 text-right hidden sm:table-cell tabular-nums text-muted">{c.estimated_value != null ? formatBRL(c.estimated_value) : <span className="text-graphite">-</span>}</td>
                      <td className="px-4 py-3 hidden xl:table-cell max-w-[220px]">
                        {c.next_action ? (
                          <>
                            <p className="truncate text-muted">{c.next_action}</p>
                            {c.next_action_at && <p className={overdue ? "text-[11.5px] text-danger" : "text-[11.5px] text-subtle"}>{relativeTime(c.next_action_at)}</p>}
                          </>
                        ) : <span className="text-graphite">-</span>}
                      </td>
                      <td className="px-4 py-3 hidden xl:table-cell text-muted truncate">{c.owner_id ? ownerName.get(c.owner_id) : <span className="text-graphite">-</span>}</td>
                      <td className="px-5 py-3 text-right hidden md:table-cell text-subtle whitespace-nowrap">{formatDate(c.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm text-muted" aria-label="Paginação">
          <span>Página {page} de {pages}</span>
          <div className="flex gap-2">
            {page > 1 && <Link href={pageHref(page - 1)} className={buttonClass("secondary", "sm")}>Anterior</Link>}
            {page < pages && <Link href={pageHref(page + 1)} className={buttonClass("secondary", "sm")}>Próxima</Link>}
          </div>
        </nav>
      )}
    </>
  );
}
