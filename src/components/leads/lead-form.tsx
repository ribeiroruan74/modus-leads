"use client";
import { useState } from "react";
import { ExternalLink, Plus, Quote, Trash2 } from "lucide-react";
import { Badge, Button, ConfidenceBadge, Field, Input, Select, Textarea } from "@/components/ui";
import { CONTACT_KIND_LABEL, PRIORITY, PRODUCT_INTEREST, SEGMENT_SUGGESTIONS } from "@/lib/constants";
import { BR_STATES } from "@/lib/leads/normalize";
import { cx } from "@/lib/format";
import type { Evidence, ExtractionFields } from "@/lib/scraper/types";
import type { Profile } from "@/lib/types";
import type { ReviewContact, ReviewForm } from "@/app/(app)/importar/review-state";

type SetForm = (updater: (f: ReviewForm) => ReviewForm) => void;

/** Mostra os valores encontrados para um campo, com confiança, fonte e trecho. Clique aplica o valor. */
function Found({ list, current, onPick }: { list: Evidence[] | undefined; current: string; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!list?.length) return null;
  return (
    <div className="mt-1.5">
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-[11.5px] text-subtle hover:text-muted inline-flex items-center gap-1">
        <Quote className="size-3" />
        {list.length === 1 ? "1 valor encontrado" : `${list.length} valores encontrados`} · {open ? "ocultar" : "ver evidências"}
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 animate-fade-in">
          {list.map((e, i) => (
            <li key={i} className={cx("rounded-lg border px-3 py-2", e.value === current ? "border-lime/30 bg-lime/[0.04]" : "border-line bg-surface-2/60")}>
              <div className="flex items-start justify-between gap-3">
                <button type="button" onClick={() => onPick(e.value)} className="text-left text-[13px] text-fg hover:text-lime line-clamp-2" title="Usar este valor">
                  {e.value}
                </button>
                <ConfidenceBadge level={e.confidence} />
              </div>
              {e.snippet && <p className="mt-1 text-[11.5px] text-subtle line-clamp-2">“{e.snippet}”</p>}
              <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-[11px] text-graphite hover:text-muted break-all">
                {e.sourceUrl} <ExternalLink className="size-3 shrink-0" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CompanyFields({
  form,
  setForm,
  fields,
  members,
  errors,
}: {
  form: ReviewForm;
  setForm: SetForm;
  fields?: ExtractionFields;
  members: Pick<Profile, "id" | "full_name" | "email">[];
  errors?: Record<string, string>;
}) {
  const set = (k: keyof ReviewForm) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const pick = (k: keyof ReviewForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const err = (k: string) => errors?.[`company.${k}`] || errors?.[k];
  const segmentHint = fields?.segment?.[0]?.value;

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Nome da empresa" htmlFor="f-name" className="sm:col-span-2" hint={err("name") && <span className="text-danger">{err("name")}</span>}>
        <Input id="f-name" value={form.name} onChange={set("name")} placeholder="Nome comercial" required aria-invalid={!!err("name")} />
        <Found list={fields?.name} current={form.name} onPick={pick("name")} />
      </Field>
      <Field label="Razão social" htmlFor="f-legal" hint="opcional">
        <Input id="f-legal" value={form.legal_name} onChange={set("legal_name")} />
      </Field>
      <Field label="Site" htmlFor="f-site" hint={err("website_url") && <span className="text-danger">{err("website_url")}</span>}>
        <Input id="f-site" value={form.website_url} onChange={set("website_url")} placeholder="https://empresa.com.br" />
      </Field>
      <Field label="Descrição" htmlFor="f-desc" className="sm:col-span-2">
        <Textarea id="f-desc" value={form.description} onChange={set("description")} rows={3} />
        <Found list={fields?.description} current={form.description} onPick={pick("description")} />
      </Field>
      <Field label="Segmento" htmlFor="f-seg" hint={segmentHint ? `site declara: ${segmentHint}` : undefined}>
        <Input id="f-seg" list="segment-options" value={form.segment} onChange={set("segment")} placeholder="Escolha ou digite" />
        <datalist id="segment-options">
          {SEGMENT_SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label="Produto de interesse" htmlFor="f-int">
        <Select id="f-int" value={form.product_interest} onChange={set("product_interest")}>
          <option value="">Ainda não definido</option>
          {Object.entries(PRODUCT_INTEREST).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Produtos e serviços" htmlFor="f-svc" className="sm:col-span-2" hint="um por linha">
        <Textarea id="f-svc" value={form.products_services} onChange={set("products_services")} rows={3} />
        {!!fields?.productsServices.length && (
          <p className="mt-1.5 text-[11.5px] text-subtle">Extraídos de títulos de seção das páginas de serviços. Revise antes de salvar.</p>
        )}
      </Field>
      <Field label="Endereço comercial" htmlFor="f-addr" className="sm:col-span-2">
        <Input id="f-addr" value={form.address} onChange={set("address")} />
        <Found list={fields?.address} current={form.address} onPick={pick("address")} />
      </Field>
      <Field label="Cidade" htmlFor="f-city">
        <Input id="f-city" value={form.city} onChange={set("city")} />
        <Found list={fields?.city} current={form.city} onPick={pick("city")} />
      </Field>
      <Field label="UF" htmlFor="f-uf">
        <Select id="f-uf" value={form.state} onChange={set("state")}>
          <option value="">-</option>
          {BR_STATES.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Prioridade" htmlFor="f-pri">
        <Select id="f-pri" value={form.priority} onChange={set("priority")}>
          {Object.entries(PRIORITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Responsável" htmlFor="f-owner">
        <Select id="f-owner" value={form.owner_id} onChange={set("owner_id")}>
          <option value="">Sem responsável</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name || m.email}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Valor estimado (R$)" htmlFor="f-val" hint={err("estimated_value") ? <span className="text-danger">{err("estimated_value")}</span> : "opcional"}>
        <Input id="f-val" inputMode="decimal" value={form.estimated_value} onChange={set("estimated_value")} placeholder="0,00" />
      </Field>
      <Field label="Observações" htmlFor="f-notes" className="sm:col-span-2">
        <Textarea id="f-notes" value={form.notes} onChange={set("notes")} rows={2} />
      </Field>
    </div>
  );
}

const ADDABLE_KINDS = ["phone", "whatsapp", "email", "instagram", "linkedin", "facebook", "form", "contact_page"] as const;

export function ContactsEditor({ contacts, setForm }: { contacts: ReviewContact[]; setForm: SetForm }) {
  const [newKind, setNewKind] = useState<(typeof ADDABLE_KINDS)[number]>("phone");
  const [newValue, setNewValue] = useState("");
  const update = (key: string, patch: Partial<ReviewContact>) =>
    setForm((f) => ({ ...f, contacts: f.contacts.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const remove = (key: string) => setForm((f) => ({ ...f, contacts: f.contacts.filter((c) => c.key !== key) }));
  const add = () => {
    const v = newValue.trim();
    if (!v) return;
    setForm((f) => ({
      ...f,
      contacts: [
        ...f.contacts,
        { key: `manual-${Date.now()}`, kind: newKind, value: v, label: null, isBusiness: true, selected: true, confidence: null, sourceUrl: null, snippet: "Adicionado manualmente", collectedAt: null },
      ],
    }));
    setNewValue("");
  };

  return (
    <div>
      {contacts.length === 0 && <p className="text-sm text-subtle py-2">Nenhum contato. Adicione abaixo.</p>}
      <ul className="space-y-2">
        {contacts.map((c) => (
          <li key={c.key} className={cx("rounded-xl border p-3 transition-colors", c.selected ? "border-line-strong bg-surface-2" : "border-line bg-transparent opacity-70")}>
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={c.selected}
                onChange={(e) => update(c.key, { selected: e.target.checked })}
                className="mt-2.5 size-4 accent-[#d5fa72]"
                aria-label={`Salvar ${CONTACT_KIND_LABEL[c.kind]}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                  <span className="text-[12px] font-medium text-muted">{CONTACT_KIND_LABEL[c.kind]}</span>
                  {c.label && c.label !== CONTACT_KIND_LABEL[c.kind] && <Badge>{c.label}</Badge>}
                  <ConfidenceBadge level={c.confidence} />
                  {!c.isBusiness && <Badge tone="warn">Pode ser pessoal</Badge>}
                </div>
                <Input value={c.value} onChange={(e) => update(c.key, { value: e.target.value })} className="h-9" aria-label={`Valor de ${CONTACT_KIND_LABEL[c.kind]}`} />
                {c.snippet && <p className="mt-1.5 text-[11.5px] text-subtle line-clamp-2">“{c.snippet}”</p>}
                {c.sourceUrl && (
                  <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-[11px] text-graphite hover:text-muted break-all">
                    {c.sourceUrl}
                  </a>
                )}
                {!c.isBusiness && c.selected && (
                  <label className="mt-2 flex items-center gap-2 text-[12px] text-warn">
                    <input type="checkbox" className="accent-[#f4c55c]" checked={false} onChange={() => update(c.key, { isBusiness: true })} />
                    Confirmo que este é um canal da empresa
                  </label>
                )}
              </div>
              <button type="button" onClick={() => remove(c.key)} className="grid size-8 place-items-center rounded-lg text-graphite hover:text-danger hover:bg-danger/10" aria-label="Remover contato">
                <Trash2 className="size-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <Select value={newKind} onChange={(e) => setNewKind(e.target.value as (typeof ADDABLE_KINDS)[number])} className="w-40 shrink-0" aria-label="Tipo de contato">
          {ADDABLE_KINDS.map((k) => (
            <option key={k} value={k}>
              {CONTACT_KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        <Input value={newValue} onChange={(e) => setNewValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} placeholder="Valor" aria-label="Novo contato" />
        <Button onClick={add} aria-label="Adicionar contato">
          <Plus className="size-4" />
        </Button>
      </div>
    </div>
  );
}

/** Contatos pessoais só podem ser salvos se o usuário confirmar que são canais da empresa. */
export function blockingPersonalContacts(contacts: ReviewContact[]): ReviewContact[] {
  return contacts.filter((c) => c.selected && !c.isBusiness);
}
