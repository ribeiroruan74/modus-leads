import type { Metadata } from "next";
import Link from "next/link";
import { KanbanSquare, ScanSearch } from "lucide-react";
import { buttonClass, Card, EmptyState, PageHeader } from "@/components/ui";
import { FilterBar } from "@/components/leads/filter-bar";
import { requireMember } from "@/lib/auth";
import { formatBRL } from "@/lib/format";
import { applyLeadFilters, distinctSegments, SORTS, type LeadFilters } from "@/lib/leads/query";
import type { Profile, Stage } from "@/lib/types";
import { Kanban } from "./kanban";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage({ searchParams }: { searchParams: Promise<LeadFilters> }) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const sort = SORTS[sp.sort ?? "recent"] ?? SORTS.recent;
  let q = supabase
    .from("companies")
    .select("id, name, domain, segment, product_interest, priority, estimated_value, next_action, next_action_at, owner_id, stage_id, do_not_contact");
  q = applyLeadFilters(q, { ...sp, stage: undefined });
  q = q.order(sort.column, { ascending: sort.ascending, nullsFirst: false }).limit(1000);
  const [{ data }, { data: stages }, { data: profiles }, segments] = await Promise.all([
    q,
    supabase.from("pipeline_stages").select("*").order("position"),
    supabase.from("profiles").select("id, full_name, email").eq("active", true),
    distinctSegments(supabase),
  ]);
  const cards = data ?? [];
  const owners = Object.fromEntries(((profiles ?? []) as Profile[]).map((p) => [p.id, p.full_name || p.email]));
  const open = cards.filter((c) => c.stage_id !== 8 && c.stage_id !== 9);
  const value = open.reduce((a, c) => a + (Number(c.estimated_value) || 0), 0);

  return (
    <>
      <PageHeader
        eyebrow="CRM"
        title="Pipeline"
        description={`${open.length} negócio(s) em aberto · ${formatBRL(value)} em valor estimado`}
        actions={<Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar empresa</Link>}
      />
      <FilterBar
        segments={segments}
        owners={Object.entries(owners).map(([id, name]) => ({ id, name }))}
        sorts={{ recent: SORTS.recent, oldest: SORTS.oldest, value: SORTS.value, next: SORTS.next, name: SORTS.name }}
        show={["q", "segment", "interest", "priority", "owner", "sort"]}
      />
      {cards.length === 0 && !Object.values(sp).some(Boolean) ? (
        <Card>
          <EmptyState
            icon={<KanbanSquare className="size-5" />}
            title="O pipeline está vazio"
            description="Importe a primeira empresa para começar a acompanhar o processo comercial."
            action={<Link href="/importar" className={buttonClass("primary")}><ScanSearch className="size-4" /> Importar empresa</Link>}
          />
        </Card>
      ) : (
        <Kanban initial={cards.map((c) => ({ ...c, estimated_value: c.estimated_value == null ? null : Number(c.estimated_value) }))} stages={(stages ?? []) as Stage[]} owners={owners} />
      )}
    </>
  );
}
