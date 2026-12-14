import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Lock } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { PRODUCT_INTEREST } from "@/lib/constants";
import { formatBRL, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Propostas" };

export default async function ProposalsPage() {
  const { supabase } = await requireMember();
  const [{ data: proposals }, { data: catalog }] = await Promise.all([
    supabase.from("proposals").select("id, category, status, created_at, company_id, companies(name)").order("created_at", { ascending: false }).limit(100),
    supabase.from("service_catalog").select("*").order("category").order("name"),
  ]);
  return (
    <>
      <PageHeader eyebrow="Fase 3" title="Propostas" description="Estrutura de dados pronta. O editor de propostas e a geração de PDF com a identidade Modus entram na Fase 3." />
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Propostas cadastradas" />
          {(proposals ?? []).length === 0 ? (
            <EmptyState icon={<FileText className="size-5" />} title="Nenhuma proposta ainda" description="Quando o módulo for liberado, as propostas serão criadas a partir da ficha de cada lead." />
          ) : (
            <ul className="px-5 pb-4 divide-y divide-line">
              {(proposals ?? []).map((p) => (
                <li key={p.id} className="py-3 flex items-center gap-3 text-sm">
                  <Link href={`/leads/${p.company_id}`} className="font-medium hover:text-lime">{(p.companies as unknown as { name: string } | null)?.name}</Link>
                  <Badge>{PRODUCT_INTEREST[p.category as keyof typeof PRODUCT_INTEREST]}</Badge>
                  <span className="ml-auto text-subtle">{p.status} · {formatDate(p.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Catálogo de serviços" icon={<Lock className="size-3.5" />} />
          <div className="px-5 pb-5">
            {(catalog ?? []).length === 0 ? (
              <p className="text-sm text-subtle leading-relaxed">
                Catálogo vazio, sem preços presumidos. Os valores oficiais serão configurados por um administrador a partir da tabela comercial aprovada pela Modus.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(catalog ?? []).map((c) => (
                  <li key={c.id} className="flex justify-between gap-2">
                    <span>{c.name} <span className="text-subtle">· {PRODUCT_INTEREST[c.category as keyof typeof PRODUCT_INTEREST]}</span></span>
                    <span className="tabular-nums text-muted">{c.unit_price != null ? formatBRL(Number(c.unit_price)) : "Sem preço"}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
