"use client";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { Ban, Check, CheckCircle2, Circle, Pencil, Plus, ShieldAlert, Trash2, X } from "lucide-react";
import { Alert, Badge, Button, ConfidenceBadge, Field, Input, Select, Spinner, Textarea } from "@/components/ui";
import { CompanyFields } from "@/components/leads/lead-form";
import {
  addActivity, addContact, addTask, deleteCompany, deleteContact, moveStage, setCompanyDoNotContact, setContactDoNotContact,
  setTaskStatus, updateCompany, updateCompanyFields,
} from "@/lib/actions/leads";
import { ACTIVITY_TYPES, CONTACT_KIND_LABEL, MANUAL_ACTIVITY_TYPES } from "@/lib/constants";
import { cx, formatDateTime, isoToLocalInput, localInputToIso, relativeTime } from "@/lib/format";
import type { Company, Contact, Profile, Stage, Task } from "@/lib/types";
import type { ReviewForm } from "../../importar/review-state";

type Member = Pick<Profile, "id" | "full_name" | "email">;

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(
    (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
      setError(null);
      start(async () => {
        const r = await fn();
        if (!r.ok) setError(r.error ?? "Erro");
        else {
          after?.();
          router.refresh();
        }
      });
    },
    [router],
  );
  return { pending, error, run, setError };
}

export function StageSelect({ company, stages }: { company: Company; stages: Stage[] }) {
  const { pending, error, run } = useAction();
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Etapa do pipeline">
        {stages.map((s) => {
          const active = s.id === company.stage_id;
          return (
            <button
              key={s.id}
              role="radio"
              aria-checked={active}
              disabled={pending}
              onClick={() => !active && run(() => moveStage(company.id, s.id))}
              className={cx(
                "h-8 rounded-full border px-3 text-[12px] transition-colors",
                active ? (s.is_lost ? "border-danger/40 bg-danger/10 text-danger" : "border-lime/50 bg-lime text-carbon font-semibold") : "border-line text-muted hover:text-fg hover:border-line-strong",
              )}
            >
              {s.name}
            </button>
          );
        })}
        {pending && <Spinner className="ml-1 self-center text-graphite" />}
      </div>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

export function DealFields({ company, members }: { company: Company; members: Member[] }) {
  const { pending, error, run } = useAction();
  const [value, setValue] = useState(company.estimated_value != null ? String(company.estimated_value).replace(".", ",") : "");
  const [nextAction, setNextAction] = useState(company.next_action ?? "");
  const [nextAt, setNextAt] = useState(isoToLocalInput(company.next_action_at));
  const dirty = value !== (company.estimated_value != null ? String(company.estimated_value).replace(".", ",") : "") || nextAction !== (company.next_action ?? "") || nextAt !== isoToLocalInput(company.next_action_at);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prioridade" htmlFor="d-pri">
          <Select id="d-pri" defaultValue={company.priority} onChange={(e) => run(() => updateCompanyFields(company.id, { priority: e.target.value as Company["priority"] }))} disabled={pending}>
            <option value="high">Alta</option>
            <option value="medium">Média</option>
            <option value="low">Baixa</option>
          </Select>
        </Field>
        <Field label="Responsável" htmlFor="d-owner">
          <Select id="d-owner" defaultValue={company.owner_id ?? ""} onChange={(e) => run(() => updateCompanyFields(company.id, { owner_id: e.target.value }))} disabled={pending}>
            <option value="">Ninguém</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.email}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Valor estimado (R$)" htmlFor="d-val">
        <Input id="d-val" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Não informado" />
      </Field>
      <Field label="Próxima ação" htmlFor="d-next">
        <Input id="d-next" value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="Ex.: ligar para apresentar Modus.Web" />
      </Field>
      <Field label="Data de retorno" htmlFor="d-next-at">
        <Input id="d-next-at" type="datetime-local" value={nextAt} onChange={(e) => setNextAt(e.target.value)} />
      </Field>
      {error && <p className="text-[12px] text-danger">{error}</p>}
      {dirty && (
        <Button
          variant="primary"
          size="sm"
          disabled={pending}
          onClick={() => run(() => updateCompanyFields(company.id, { estimated_value: value, next_action: nextAction, next_action_at: localInputToIso(nextAt) ?? "" }))}
        >
          {pending ? <Spinner /> : <><Check className="size-3.5" /> Salvar</>}
        </Button>
      )}
    </div>
  );
}

function companyToForm(c: Company): ReviewForm {
  return {
    name: c.name, legal_name: c.legal_name ?? "", website_url: c.website_url ?? "", domain: c.domain ?? "", description: c.description ?? "",
    segment: c.segment ?? "", products_services: c.products_services.join("\n"), city: c.city ?? "", state: c.state ?? "", address: c.address ?? "",
    product_interest: c.product_interest ?? "", priority: c.priority, owner_id: c.owner_id ?? "",
    estimated_value: c.estimated_value != null ? String(c.estimated_value).replace(".", ",") : "", notes: c.notes ?? "", contacts: [],
  };
}

export function EditCompany({ company, members, children }: { company: Company; members: Member[]; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [form, setFormState] = useState<ReviewForm>(() => companyToForm(company));
  const setForm = useCallback((u: (f: ReviewForm) => ReviewForm) => setFormState((f) => u(f)), []);
  const { pending, error, run } = useAction();
  const [fieldErrors] = useState<Record<string, string>>({});

  if (!editing) {
    return (
      <div className="relative">
        <Button size="sm" variant="ghost" className="absolute right-0 -top-12" onClick={() => (setFormState(companyToForm(company)), setEditing(true))}>
          <Pencil className="size-3.5" /> Editar
        </Button>
        {children}
      </div>
    );
  }
  return (
    <div className="animate-fade-in">
      <CompanyFields form={form} setForm={setForm} members={members} errors={fieldErrors} />
      {error && <div className="mt-4"><Alert tone="danger">{error}</Alert></div>}
      <div className="mt-5 flex gap-2">
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                updateCompany(company.id, {
                  ...form,
                  products_services: form.products_services.split(/\n|;/).map((s) => s.trim()).filter(Boolean),
                  product_interest: form.product_interest || null,
                  owner_id: form.owner_id || null,
                  estimated_value: form.estimated_value || null,
                  next_action: company.next_action,
                  next_action_at: company.next_action_at,
                }),
              () => setEditing(false),
            )
          }
        >
          {pending ? <Spinner /> : "Salvar alterações"}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
      </div>
    </div>
  );
}

const KIND_OPTIONS = ["phone", "whatsapp", "email", "instagram", "linkedin", "facebook", "youtube", "tiktok", "x", "form", "contact_page"] as const;

export function ContactsPanel({ companyId, contacts }: { companyId: string; contacts: Contact[] }) {
  const { pending, error, run } = useAction();
  const [kind, setKind] = useState<(typeof KIND_OPTIONS)[number]>("phone");
  const [value, setValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div>
      {contacts.length === 0 && <p className="text-sm text-subtle">Nenhum contato registrado.</p>}
      <ul className="space-y-2">
        {contacts.map((c) => (
          <li key={c.id} className={cx("group rounded-xl border p-3", c.do_not_contact ? "border-danger/25 bg-danger/[0.04]" : "border-line bg-surface-2/50")}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11.5px] font-medium text-muted">{CONTACT_KIND_LABEL[c.kind] ?? c.kind}</span>
                  {c.label && c.label !== CONTACT_KIND_LABEL[c.kind] && <Badge>{c.label}</Badge>}
                  {c.do_not_contact && <Badge tone="danger"><Ban className="size-3" /> Não contatar</Badge>}
                </div>
                <p className={cx("mt-1 text-sm break-all", c.do_not_contact && "line-through text-subtle")}>{c.value}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <ConfidenceBadge level={c.confidence} />
                  {c.collected_at && <span className="text-[11px] text-graphite">coletado {relativeTime(c.collected_at)}</span>}
                </div>
                {c.evidence && <p className="mt-1 text-[11.5px] text-subtle line-clamp-2">“{c.evidence}”</p>}
                {c.source_url && <a href={c.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-[11px] text-graphite hover:text-muted break-all">{c.source_url}</a>}
              </div>
              <div className="flex flex-col gap-1 opacity-70 group-hover:opacity-100">
                <button
                  onClick={() => run(() => setContactDoNotContact(c.id, !c.do_not_contact))}
                  className="grid size-7 place-items-center rounded-md text-graphite hover:text-warn hover:bg-warn/10"
                  title={c.do_not_contact ? "Liberar para contato" : "Marcar como não contatar"}
                  aria-label={c.do_not_contact ? "Liberar para contato" : "Marcar como não contatar"}
                >
                  <Ban className="size-3.5" />
                </button>
                {confirmDelete === c.id ? (
                  <button onClick={() => run(() => deleteContact(c.id), () => setConfirmDelete(null))} className="grid size-7 place-items-center rounded-md bg-danger/15 text-danger" aria-label="Confirmar exclusão" title="Confirmar exclusão">
                    <Check className="size-3.5" />
                  </button>
                ) : (
                  <button onClick={() => setConfirmDelete(c.id)} className="grid size-7 place-items-center rounded-md text-graphite hover:text-danger hover:bg-danger/10" aria-label="Excluir contato" title="Excluir contato">
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) run(() => addContact(companyId, { kind, value, is_business: true }), () => setValue(""));
        }}
      >
        <Select value={kind} onChange={(e) => setKind(e.target.value as (typeof KIND_OPTIONS)[number])} className="w-32 shrink-0" aria-label="Tipo">
          {KIND_OPTIONS.map((k) => <option key={k} value={k}>{CONTACT_KIND_LABEL[k]}</option>)}
        </Select>
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Novo contato empresarial" aria-label="Valor do contato" />
        <Button type="submit" disabled={pending || !value.trim()} aria-label="Adicionar contato">{pending ? <Spinner /> : <Plus className="size-4" />}</Button>
      </form>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

export function ActivityComposer({ companyId, members, currentUserId }: { companyId: string; members: Member[]; currentUserId: string }) {
  const { pending, error, run } = useAction();
  const [type, setType] = useState<(typeof MANUAL_ACTIVITY_TYPES)[number]>("call");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [responsible, setResponsible] = useState(currentUserId);
  const [nextAction, setNextAction] = useState("");
  const [nextAt, setNextAt] = useState("");
  const [expanded, setExpanded] = useState(false);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addActivity(companyId, {
              type,
              description,
              occurred_at: localInputToIso(occurredAt),
              responsible_id: responsible,
              next_action: nextAction || null,
              next_action_at: localInputToIso(nextAt) ?? "",
            }),
          () => {
            setDescription("");
            setNextAction("");
            setNextAt("");
            setOccurredAt("");
            setExpanded(false);
          },
        );
      }}
      className="rounded-xl border border-line bg-surface-2/50 p-3"
    >
      <div className="flex flex-wrap gap-1.5 mb-2.5">
        {MANUAL_ACTIVITY_TYPES.map((t) => (
          <button type="button" key={t} onClick={() => setType(t)} className={cx("h-7 rounded-full px-2.5 text-[12px] border", type === t ? "border-lime/50 bg-lime/10 text-lime" : "border-line text-muted hover:text-fg")}>
            {ACTIVITY_TYPES[t]}
          </button>
        ))}
      </div>
      <Textarea value={description} onChange={(e) => setDescription(e.target.value)} onFocus={() => setExpanded(true)} placeholder="O que aconteceu?" rows={expanded ? 3 : 1} className="min-h-0" aria-label="Descrição da atividade" />
      {expanded && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 animate-fade-in">
          <Field label="Quando" htmlFor="a-when" hint="vazio = agora"><Input id="a-when" type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} /></Field>
          <Field label="Responsável" htmlFor="a-resp">
            <Select id="a-resp" value={responsible} onChange={(e) => setResponsible(e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.email}</option>)}
            </Select>
          </Field>
          <Field label="Próxima ação" htmlFor="a-next" hint="cria uma tarefa"><Input id="a-next" value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="Opcional" /></Field>
          <Field label="Data de retorno" htmlFor="a-next-at"><Input id="a-next-at" type="datetime-local" value={nextAt} onChange={(e) => setNextAt(e.target.value)} /></Field>
        </div>
      )}
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
      {(expanded || description) && (
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setExpanded(false)}>Recolher</Button>
          <Button size="sm" type="submit" variant="primary" disabled={pending || !description.trim()}>{pending ? <Spinner /> : "Registrar"}</Button>
        </div>
      )}
    </form>
  );
}

export function TaskList({ companyId, tasks, members }: { companyId: string; tasks: Task[]; members: Member[] }) {
  const { pending, error, run } = useAction();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const name = (id: string | null) => members.find((m) => m.id === id)?.full_name ?? "";
  const open = tasks.filter((t) => t.status === "open");
  const done = tasks.filter((t) => t.status === "done").slice(0, 5);
  const now = Date.now();
  return (
    <div>
      <ul className="space-y-1">
        {open.map((t) => {
          const late = t.due_at && new Date(t.due_at).getTime() < now;
          return (
            <li key={t.id} className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-2/60">
              <button onClick={() => run(() => setTaskStatus(t.id, true))} disabled={pending} className="mt-0.5 text-graphite hover:text-lime" aria-label={`Concluir: ${t.title}`}>
                <Circle className="size-4" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm">{t.title}</p>
                <p className={cx("text-[11.5px]", late ? "text-danger" : "text-subtle")}>
                  {t.due_at ? `${late ? "Atrasada · " : ""}${formatDateTime(t.due_at)}` : "Sem data"}
                  {t.assignee_id && ` · ${name(t.assignee_id)}`}
                </p>
              </div>
            </li>
          );
        })}
        {done.map((t) => (
          <li key={t.id} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 opacity-60">
            <button onClick={() => run(() => setTaskStatus(t.id, false))} disabled={pending} className="mt-0.5 text-lime" aria-label={`Reabrir: ${t.title}`}>
              <CheckCircle2 className="size-4" />
            </button>
            <p className="text-sm line-through text-subtle">{t.title}</p>
          </li>
        ))}
      </ul>
      {open.length === 0 && done.length === 0 && <p className="text-sm text-subtle px-2">Nenhuma tarefa.</p>}
      <form
        className="mt-3 flex flex-col sm:flex-row gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) run(() => addTask(companyId, { title, due_at: localInputToIso(due) ?? "" }), () => (setTitle(""), setDue("")));
        }}
      >
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nova tarefa" aria-label="Nova tarefa" />
        <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className="sm:w-52" aria-label="Prazo" />
        <Button type="submit" disabled={pending || !title.trim()} aria-label="Adicionar tarefa"><Plus className="size-4" /></Button>
      </form>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

export function GovernancePanel({ company, isAdmin }: { company: Company; isAdmin: boolean }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [reason, setReason] = useState(company.do_not_contact_reason ?? "");
  const [confirmName, setConfirmName] = useState("");
  const [showDelete, setShowDelete] = useState(false);

  return (
    <div className="space-y-4">
      {company.do_not_contact ? (
        <div className="rounded-xl border border-danger/30 bg-danger/[0.06] p-3">
          <p className="flex items-center gap-2 text-sm font-medium text-danger"><Ban className="size-4" /> Empresa marcada como “não contatar”</p>
          {company.do_not_contact_reason && <p className="mt-1 text-[12.5px] text-muted">{company.do_not_contact_reason}</p>}
          <Button size="sm" variant="ghost" className="mt-2" disabled={pending} onClick={() => run(() => setCompanyDoNotContact(company.id, false, null))}>Remover bloqueio</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (ex.: pediu para não ser contatada)" aria-label="Motivo" />
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setCompanyDoNotContact(company.id, true, reason))}>
            <Ban className="size-3.5" /> Marcar como não contatar
          </Button>
        </div>
      )}
      <p className="text-[12px] text-subtle">
        Revisão de retenção prevista para {new Date(company.retention_review_at + "T12:00:00").toLocaleDateString("pt-BR")}.
      </p>
      {isAdmin && (
        <div className="border-t border-line pt-4">
          {!showDelete ? (
            <Button size="sm" variant="danger" onClick={() => setShowDelete(true)}><Trash2 className="size-3.5" /> Excluir dados da empresa</Button>
          ) : (
            <div className="space-y-2 animate-fade-in">
              <p className="flex items-start gap-2 text-[12.5px] text-danger"><ShieldAlert className="size-4 shrink-0" /> Exclusão definitiva da empresa, contatos, fontes, histórico e tarefas. Não pode ser desfeita. Digite o nome para confirmar.</p>
              <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={company.name} aria-label="Confirme o nome" />
              <div className="flex gap-2">
                <Button size="sm" variant="danger" disabled={pending || confirmName.trim() !== company.name.trim()} onClick={() => run(() => deleteCompany(company.id), () => router.push("/leads"))}>Excluir definitivamente</Button>
                <Button size="sm" variant="ghost" onClick={() => setShowDelete(false)}><X className="size-3.5" /> Cancelar</Button>
              </div>
            </div>
          )}
        </div>
      )}
      {error && <p className="text-[12px] text-danger">{error}</p>}
    </div>
  );
}
