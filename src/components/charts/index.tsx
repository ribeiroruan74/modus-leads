"use client";
import { useState } from "react";
import { cx, formatNumber } from "@/lib/format";

/** Tabela acessível equivalente ao gráfico (leitores de tela e consulta sem hover). */
function DataTable({ caption, rows, cols }: { caption: string; rows: (string | number)[][]; cols: string[] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** Barras horizontais de uma série: magnitude por categoria, valor rotulado na ponta. */
export function BarList({ data, caption, emptyText = "Sem dados ainda", format = formatNumber }: { data: { label: string; value: number; hint?: string }[]; caption: string; emptyText?: string; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length || data.every((d) => d.value === 0)) return <p className="py-8 text-center text-sm text-subtle">{emptyText}</p>;
  return (
    <div>
      <ul className="space-y-2.5" aria-hidden>
        {data.map((d, i) => (
          <li key={d.label} className="group" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <div className="flex items-baseline justify-between gap-3 text-[12.5px] mb-1">
              <span className="truncate text-muted group-hover:text-fg">{d.label}</span>
              <span className="tabular-nums text-fg">{format(d.value)}{d.hint && <span className="ml-1.5 text-subtle">{d.hint}</span>}</span>
            </div>
            <div className="h-2 rounded-full bg-surface-3/70">
              <div
                className={cx("h-full rounded-full transition-[width,background-color] duration-500", hover === i ? "bg-lime" : "bg-chart")}
                style={{ width: `${Math.max(d.value > 0 ? 2 : 0, (d.value / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <DataTable caption={caption} cols={["Categoria", "Quantidade"]} rows={data.map((d) => [d.label, d.value])} />
    </div>
  );
}

/** Colunas por período com tooltip por coluna (alvo de hover = faixa inteira). */
export function ColumnChart({ data, caption }: { data: { label: string; full: string; value: number }[]; caption: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const [hover, setHover] = useState<number | null>(null);
  const ticks = [max, Math.round(max / 2), 0].filter((v, i, a) => a.indexOf(v) === i);
  const allZero = data.every((d) => d.value === 0);
  return (
    <div>
      <div className="relative h-48 pl-7" aria-hidden>
        {ticks.map((t) => (
          <div key={t} className="absolute left-7 right-0 border-t border-line" style={{ bottom: `${(t / max) * 100}%` }}>
            <span className="absolute -left-7 -translate-y-1/2 w-5 text-right text-[10.5px] text-subtle tabular-nums">{t}</span>
          </div>
        ))}
        <div className="absolute inset-0 left-7 flex items-end">
          {data.map((d, i) => (
            <div
              key={d.full}
              className="relative flex-1 h-full flex items-end justify-center px-[1px] cursor-default"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
            >
              {hover === i && <div className="absolute inset-y-0 inset-x-0.5 rounded-md bg-surface-3/40" />}
              <div
                className={cx("relative w-full max-w-[22px] rounded-t-[4px] transition-colors", hover === i ? "bg-lime" : "bg-chart")}
                style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value > 0 ? 3 : 0 }}
              />
              {hover === i && (
                <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-lg border border-line-strong bg-surface-2 px-2.5 py-1.5 shadow-xl">
                  <p className="text-sm font-semibold tabular-nums">{d.value} lead{d.value === 1 ? "" : "s"}</p>
                  <p className="text-[11px] text-subtle">Semana de {d.full}</p>
                </div>
              )}
            </div>
          ))}
        </div>
        {allZero && <p className="absolute inset-0 grid place-items-center text-sm text-subtle">Nenhum lead nas últimas 12 semanas</p>}
      </div>
      <div className="flex pl-7 mt-1.5" aria-hidden>
        {data.map((d, i) => (
          <span key={d.full} className={cx("flex-1 text-center text-[10px] text-subtle tabular-nums", i % 2 === 1 && "invisible sm:visible")}>{d.label}</span>
        ))}
      </div>
      <DataTable caption={caption} cols={["Semana", "Leads"]} rows={data.map((d) => [d.full, d.value])} />
    </div>
  );
}

/** Funil: quantos leads alcançaram cada etapa e a conversão em relação à etapa anterior. */
export function Funnel({ data, caption }: { data: { name: string; reached: number }[]; caption: string }) {
  const top = Math.max(1, data[0]?.reached ?? 1);
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length || top === 0 || data.every((d) => d.reached === 0)) return <p className="py-8 text-center text-sm text-subtle">Sem dados ainda</p>;
  return (
    <div>
      <ol className="space-y-1.5" aria-hidden>
        {data.map((d, i) => {
          const prev = i > 0 ? data[i - 1].reached : null;
          const conv = prev ? Math.round((d.reached / prev) * 100) : null;
          return (
            <li key={d.name} className="grid grid-cols-[110px_1fr_88px] sm:grid-cols-[140px_1fr_96px] items-center gap-3" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <span className={cx("truncate text-[12.5px]", hover === i ? "text-fg" : "text-muted")}>{d.name}</span>
              <div className="h-6 rounded-[6px] bg-surface-3/50 overflow-hidden">
                <div className={cx("h-full rounded-[6px] transition-[width,background-color] duration-500", hover === i ? "bg-lime" : "bg-chart")} style={{ width: `${(d.reached / top) * 100}%`, minWidth: d.reached ? 4 : 0 }} />
              </div>
              <span className="text-right text-[12.5px] tabular-nums">
                {d.reached}
                {conv != null && <span className="ml-1.5 text-subtle">{prev ? `${conv}%` : "-"}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[11.5px] text-subtle">Percentual = conversão a partir da etapa anterior. Considera o histórico, não só a etapa atual.</p>
      <DataTable caption={caption} cols={["Etapa", "Leads que alcançaram"]} rows={data.map((d) => [d.name, d.reached])} />
    </div>
  );
}
