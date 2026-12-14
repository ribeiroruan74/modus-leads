"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Copy, ExternalLink } from "lucide-react";
import { Alert, Badge, Button, Card, Spinner } from "@/components/ui";
import { getCompanyForMerge, mergeLead, type DuplicateMatch } from "@/lib/actions/leads";
import { CONTACT_KIND_LABEL, PRIORITY, PRODUCT_INTEREST } from "@/lib/constants";
import { normalizeEmail, normalizePhone, parseSocialUrl } from "@/lib/leads/normalize";
import type { LeadPayload } from "@/lib/leads/schema";
import type { Company, Contact } from "@/lib/types";
import { cx } from "@/lib/format";

const FIELD_LABELS: Record<string, string> = {
  name: "Nome", legal_name: "Razão social", website_url: "Site", description: "Descrição", segment: "Segmento",
  products_services: "Produtos e serviços", city: "Cidade", state: "UF", address: "Endereço",
  product_interest: "Produto de interesse", priority: "Prioridade", owner_id: "Responsável", notes: "Observações",
};

function display(key: string, v: unknown): string {
  if (v == null || v === "") return "";
  if (Array.isArray(v)) return v.join(", ");
  if (key === "product_interest") return PRODUCT_INTEREST[v as keyof typeof PRODUCT_INTEREST] ?? String(v);
  if (key === "priority") return PRIORITY[v as keyof typeof PRIORITY] ?? String(v);
  return String(v);
}

function normKey(kind: string, value: string): string {
  if (kind === "phone" || kind === "whatsapp") return `${kind}:${normalizePhone(value)?.normalized ?? value}`;
  if (kind === "email") return `email:${normalizeEmail(value) ?? value.toLowerCase()}`;
  const s = parseSocialUrl(value);
  return `${kind}:${(s?.url ?? value).toLowerCase()}`;
}

type Row = { key: string; current: string; incoming: string; mode: "fill" | "conflict" };

export function DuplicateResolver({
  duplicates,
  payload,
  memberName,
  onCancel,
  onMerged,
}: {
  duplicates: DuplicateMatch[];
  payload: LeadPayload;
  memberName: (id: string | null) => string;
  onCancel: () => void;
  onMerged: (id: string) => void;
}) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const [existing, setExisting] = useState<{ company: Company; contacts: Contact[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useNew, setUseNew] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!targetId) return;
    let alive = true;
    setLoading(true);
    getCompanyForMerge(targetId).then((r) => {
      if (!alive) return;
      setLoading(false);
      if (r.ok) setExisting(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [targetId]);

  const rows = useMemo<Row[]>(() => {
    if (!existing) return [];
    const incoming = payload.company as Record<string, unknown>;
    const out: Row[] = [];
    for (const key of Object.keys(FIELD_LABELS)) {
      const cur = key === "owner_id" ? (existing.company.owner_id ? memberName(existing.company.owner_id) : "") : display(key, (existing.company as unknown as Record<string, unknown>)[key]);
      const nv = key === "owner_id" ? (incoming.owner_id ? memberName(incoming.owner_id as string) : "") : display(key, incoming[key]);
      if (!nv || nv.trim() === cur.trim()) continue;
      if (key === "priority" && existing.company.priority) {
        out.push({ key, current: cur, incoming: nv, mode: "conflict" });
        continue;
      }
      out.push({ key, current: cur, incoming: nv, mode: cur ? "conflict" : "fill" });
    }
    return out;
  }, [existing, payload, memberName]);

  const newContacts = useMemo(() => {
    if (!existing) return [];
    const have = new Set(existing.contacts.map((c) => normKey(c.kind, c.value)));
    return (payload.contacts ?? []).filter((c) => !have.has(normKey(c.kind, c.value)));
  }, [existing, payload]);

  async function confirm() {
    if (!existing) return;
    setSaving(true);
    setError(null);
    const set: Record<string, unknown> = {};
    const incoming = payload.company as Record<string, unknown>;
    for (const r of rows) if (r.mode === "fill" || useNew[r.key]) set[r.key] = incoming[r.key];
    const res = await mergeLead(existing.company.id, { ...payload, contacts: newContacts, set });
    setSaving(false);
    if (res.ok) onMerged(res.data.id);
    else setError(res.error);
  }

  if (!targetId) {
    return (
      <Card className="p-6 animate-rise border-warn/30">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-warn/10 text-warn">
            <Copy className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Esta empresa parece já estar cadastrada</h2>
            <p className="mt-1 text-sm text-muted">Nada foi salvo. Escolha se quer atualizar o cadastro existente ou cancelar a importação.</p>
            <ul className="mt-5 space-y-2.5">
              {duplicates.map((d) => (
                <li key={d.company_id} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-line bg-surface-2 p-4">
                  <div className="min-w-0 flex-1">
                    <Link href={`/leads/${d.company_id}`} target="_blank" className="font-medium hover:text-lime inline-flex items-center gap-1.5">
                      {d.company_name} <ExternalLink className="size-3.5 text-graphite" />
                    </Link>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {d.reasons.map((r, i) => (
                        <Badge key={i} tone="warn">
                          Mesmo {r.reason}: {r.value}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <Button variant="primary" onClick={() => setTargetId(d.company_id)}>
                    Atualizar esta empresa <ArrowRight className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <Button variant="ghost" onClick={onCancel}>
                Cancelar importação
              </Button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6 animate-rise">
      <h2 className="text-lg font-semibold">Atualizar {existing?.company.name ?? "empresa"}</h2>
      <p className="mt-1 text-sm text-muted">
        Campos vazios no cadastro atual serão preenchidos. Onde há divergência, o valor atual é mantido, a menos que você escolha o novo.
      </p>
      {loading && (
        <div className="py-10 grid place-items-center text-muted">
          <Spinner />
        </div>
      )}
      {existing && (
        <>
          {rows.length === 0 && newContacts.length === 0 && (
            <div className="mt-5">
              <Alert tone="info">Os dados importados não trazem nenhuma informação nova para esta empresa.</Alert>
            </div>
          )}
          {rows.length > 0 && (
            <div className="mt-5 overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead className="bg-surface-2 text-[11px] uppercase tracking-[0.06em] text-subtle">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5 w-36">Campo</th>
                    <th className="text-left font-medium px-4 py-2.5">Atual</th>
                    <th className="text-left font-medium px-4 py-2.5">Importado</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className="border-t border-line align-top">
                      <td className="px-4 py-3 text-muted">{FIELD_LABELS[r.key]}</td>
                      {r.mode === "fill" ? (
                        <>
                          <td className="px-4 py-3 text-subtle italic">vazio</td>
                          <td className="px-4 py-3">
                            <span className="line-clamp-3">{r.incoming}</span>
                            <Badge tone="lime" className="mt-1.5">Será preenchido</Badge>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3">
                            <label className={cx("flex gap-2 cursor-pointer rounded-lg p-1.5 -m-1.5", !useNew[r.key] && "bg-surface-3")}>
                              <input type="radio" name={`m-${r.key}`} checked={!useNew[r.key]} onChange={() => setUseNew((u) => ({ ...u, [r.key]: false }))} className="mt-1 accent-[#d5fa72]" />
                              <span className="line-clamp-3">{r.current}</span>
                            </label>
                          </td>
                          <td className="px-4 py-3">
                            <label className={cx("flex gap-2 cursor-pointer rounded-lg p-1.5 -m-1.5", useNew[r.key] && "bg-lime/[0.06]")}>
                              <input type="radio" name={`m-${r.key}`} checked={!!useNew[r.key]} onChange={() => setUseNew((u) => ({ ...u, [r.key]: true }))} className="mt-1 accent-[#d5fa72]" />
                              <span className="line-clamp-3">{r.incoming}</span>
                            </label>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {newContacts.length > 0 && (
            <div className="mt-5">
              <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted mb-2">Contatos novos que serão adicionados</p>
              <div className="flex flex-wrap gap-2">
                {newContacts.map((c, i) => (
                  <Badge key={i} tone="lime">
                    {CONTACT_KIND_LABEL[c.kind]}: {c.value}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <p className="mt-5 flex items-center gap-2 text-[12px] text-subtle">
            <AlertTriangle className="size-3.5" /> Contatos existentes nunca são apagados por uma importação.
          </p>
          {error && (
            <div className="mt-4">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <Button variant="primary" onClick={confirm} disabled={saving || (rows.length === 0 && newContacts.length === 0)}>
              {saving ? <Spinner /> : "Confirmar atualização"}
            </Button>
            <Button variant="ghost" onClick={() => (setTargetId(null), setExisting(null))}>
              Voltar
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              Cancelar importação
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
