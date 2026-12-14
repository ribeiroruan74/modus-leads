import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, CalendarDays, Inbox } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Select } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { ACTIVITY_TYPES } from "@/lib/constants";
import { cx, formatDateTime, relativeTime } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { CompleteTaskButton } from "./task-row";

export const metadata: Metadata = { title: "Atividades" };

type TaskRow = { id: string; title: string; due_at: string | null; assignee_id: string | null; company_id: string; companies: { name: string } | null };

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<{ mine?: string; type?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireMember();
  let tq = supabase.from("tasks").select("id, title, due_at, assignee_id, company_id, companies(name)").eq("status", "open").order("due_at", { ascending: true, nullsFirst: false }).limit(300);
  if (sp.mine === "1") tq = tq.eq("assignee_id", user.id);
  let aq = supabase.from("activities").select("id, type, description, occurred_at, user_id, company_id, companies(name)").order("occurred_at", { ascending: false }).limit(60);
  if (sp.type && sp.type in ACTIVITY_TYPES) aq = aq.eq("type", sp.type);
  const [{ data: tasks }, { data: acts }, { data: profiles }] = await Promise.all([tq, aq, supabase.from("profiles").select("id, full_name, email")]);
  const name = new Map(((profiles ?? []) as Profile[]).map((p) => [p.id, p.full_name || p.email]));
  const now = Date.now();
  const all = (tasks ?? []) as unknown as TaskRow[];
  const overdue = all.filter((t) => t.due_at && new Date(t.due_at).getTime() < now);
  const upcoming = all.filter((t) => !t.due_at || new Date(t.due_at).getTime() >= now);

  const TaskGroup = ({ title, list, tone, icon }: { title: string; list: TaskRow[]; tone: "danger" | "neutral"; icon: React.ReactNode }) => (
    <Card>
      <CardHeader title={title} icon={icon} action={<Badge tone={tone === "danger" && list.length ? "danger" : "neutral"}>{list.length}</Badge>} />
      <ul className="px-3 pb-3">
        {list.length === 0 && <li className="px-2 py-6 text-center text-sm text-subtle">Nada por aqui.</li>}
        {list.map((t) => (
          <li key={t.id} className="flex items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-2/60">
            <CompleteTaskButton id={t.id} title={t.title} />
            <div className="min-w-0 flex-1">
              <p className="text-sm">{t.title}</p>
              <p className="text-[12px] text-subtle">
                <Link href={`/leads/${t.company_id}`} className="text-muted hover:text-lime">{t.companies?.name}</Link>
                {t.assignee_id && ` · ${name.get(t.assignee_id) ?? ""}`}
              </p>
            </div>
            <span className={cx("text-[12px] whitespace-nowrap tabular-nums", tone === "danger" ? "text-danger" : "text-subtle")}>
              {t.due_at ? relativeTime(t.due_at) : "sem data"}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );

  return (
    <>
      <PageHeader
        eyebrow="Rotina comercial"
        title="Atividades"
        description="Tarefas pendentes, atrasadas e tudo o que foi registrado nos leads."
        actions={
          <div className="flex rounded-[10px] border border-line p-0.5 text-[13px]">
            <Link href="/atividades" className={cx("rounded-lg px-3 py-1.5", sp.mine !== "1" ? "bg-surface-3 text-fg" : "text-muted")}>Todas</Link>
            <Link href="/atividades?mine=1" className={cx("rounded-lg px-3 py-1.5", sp.mine === "1" ? "bg-surface-3 text-fg" : "text-muted")}>Minhas</Link>
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <TaskGroup title="Atrasadas" list={overdue} tone="danger" icon={<AlarmClock className="size-3.5 text-danger" />} />
        <TaskGroup title="Pendentes" list={upcoming} tone="neutral" icon={<CalendarDays className="size-3.5" />} />
      </div>
      <Card className="mt-5">
        <CardHeader
          title="Registro de atividades"
          action={
            <form className="flex gap-2">
              <Select name="type" defaultValue={sp.type ?? ""} className="h-8 text-[12.5px] w-auto" aria-label="Filtrar por tipo">
                <option value="">Todos os tipos</option>
                {Object.entries(ACTIVITY_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
              <button type="submit" className="h-8 rounded-lg border border-line px-3 text-[12.5px] text-muted hover:text-fg">Filtrar</button>
            </form>
          }
        />
        <div className="px-5 pb-4">
          {(acts ?? []).length === 0 ? (
            <EmptyState icon={<Inbox className="size-5" />} title="Nenhuma atividade registrada" />
          ) : (
            <ul className="divide-y divide-line">
              {(acts ?? []).map((a) => (
                <li key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-4">
                  <span className="text-[12px] text-subtle sm:w-36 shrink-0 tabular-nums">{formatDateTime(a.occurred_at)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <Link href={`/leads/${a.company_id}`} className="font-medium hover:text-lime">{(a.companies as unknown as { name: string } | null)?.name}</Link>
                      <span className="text-muted"> · {a.description}</span>
                    </p>
                    <p className="text-[11.5px] text-subtle">{ACTIVITY_TYPES[a.type as keyof typeof ACTIVITY_TYPES] ?? a.type}{a.user_id && ` · ${name.get(a.user_id) ?? ""}`}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}
