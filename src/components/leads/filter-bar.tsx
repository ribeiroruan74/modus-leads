"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Button, Input, Select, Spinner } from "@/components/ui";
import { PRIORITY, PRODUCT_INTEREST } from "@/lib/constants";

export function FilterBar({
  segments,
  stages,
  owners,
  sorts,
  show = ["q", "segment", "interest", "stage", "priority", "owner", "sort"],
}: {
  segments: string[];
  stages?: { id: number; name: string }[];
  owners?: { id: string; name: string }[];
  sorts?: Record<string, { label: string }>;
  show?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`));
  };
  const active = ["q", "segment", "interest", "stage", "priority", "owner"].some((k) => params.get(k));

  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      {show.includes("q") && (
        <form className="relative w-full sm:w-64" onSubmit={(e) => (e.preventDefault(), update("q", q.trim()))}>
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-graphite" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== (params.get("q") ?? "") && update("q", q.trim())} placeholder="Buscar empresa" className="pl-9" aria-label="Buscar empresas" />
        </form>
      )}
      {show.includes("segment") && (
        <Select value={params.get("segment") ?? ""} onChange={(e) => update("segment", e.target.value)} className="w-auto min-w-[150px]" aria-label="Filtrar por segmento">
          <option value="">Todos os segmentos</option>
          <option value="__none">Sem segmento</option>
          {segments.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      )}
      {show.includes("interest") && (
        <Select value={params.get("interest") ?? ""} onChange={(e) => update("interest", e.target.value)} className="w-auto min-w-[160px]" aria-label="Filtrar por produto">
          <option value="">Todos os produtos</option>
          {Object.entries(PRODUCT_INTEREST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="__none">Sem produto definido</option>
        </Select>
      )}
      {show.includes("stage") && stages && (
        <Select value={params.get("stage") ?? ""} onChange={(e) => update("stage", e.target.value)} className="w-auto min-w-[140px]" aria-label="Filtrar por etapa">
          <option value="">Todas as etapas</option>
          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      )}
      {show.includes("priority") && (
        <Select value={params.get("priority") ?? ""} onChange={(e) => update("priority", e.target.value)} className="w-auto" aria-label="Filtrar por prioridade">
          <option value="">Prioridade</option>
          {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      )}
      {show.includes("owner") && owners && (
        <Select value={params.get("owner") ?? ""} onChange={(e) => update("owner", e.target.value)} className="w-auto min-w-[150px]" aria-label="Filtrar por responsável">
          <option value="">Todos os responsáveis</option>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      )}
      {show.includes("sort") && sorts && (
        <Select value={params.get("sort") ?? "recent"} onChange={(e) => update("sort", e.target.value === "recent" ? "" : e.target.value)} className="w-auto sm:ml-auto" aria-label="Ordenar">
          {Object.entries(sorts).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
      )}
      {active && (
        <Button variant="ghost" size="sm" onClick={() => start(() => router.replace(pathname))}>
          <X className="size-3.5" /> Limpar
        </Button>
      )}
      {pending && <Spinner className="text-graphite" />}
    </div>
  );
}
