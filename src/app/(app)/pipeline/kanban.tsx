"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners, useDraggable, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { Ban, CalendarClock, GripVertical } from "lucide-react";
import { Badge, PriorityBadge } from "@/components/ui";
import { moveStage } from "@/lib/actions/leads";
import { PRODUCT_INTEREST } from "@/lib/constants";
import { cx, formatBRL, initials, relativeTime } from "@/lib/format";
import type { Company, Stage } from "@/lib/types";

type CardData = Pick<Company, "id" | "name" | "domain" | "segment" | "product_interest" | "priority" | "estimated_value" | "next_action" | "next_action_at" | "owner_id" | "stage_id" | "do_not_contact">;

function LeadCard({ c, ownerName, stages, onMove, overlay = false, dragging = false }: { c: CardData; ownerName?: string; stages: Stage[]; onMove: (id: string, stage: number) => void; overlay?: boolean; dragging?: boolean }) {
  const { attributes, listeners, setNodeRef } = useDraggable({ id: c.id, data: { stage: c.stage_id }, disabled: overlay });
  const overdue = c.next_action_at && new Date(c.next_action_at).getTime() < Date.now();
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      className={cx(
        "group rounded-xl border bg-surface-2 p-3 transition-[box-shadow,opacity,border-color]",
        overlay ? "border-lime/50 shadow-2xl shadow-black/60 rotate-[1.5deg] cursor-grabbing" : "border-line hover:border-line-strong",
        dragging && "opacity-30",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          {...(overlay ? {} : listeners)}
          {...(overlay ? {} : attributes)}
          className="mt-0.5 -ml-1 grid h-6 w-5 shrink-0 place-items-center rounded text-graphite hover:text-muted cursor-grab active:cursor-grabbing touch-none"
          aria-label={`Mover ${c.name}`}
        >
          <GripVertical className="size-3.5" />
        </button>
        <div className="min-w-0 flex-1">
          <Link href={`/leads/${c.id}`} className="block text-[13.5px] font-medium leading-snug hover:text-lime truncate">
            {c.name}
          </Link>
          <p className="text-[11.5px] text-subtle truncate">{c.domain ?? c.segment ?? " "}</p>
        </div>
        {c.do_not_contact && <Ban className="size-3.5 text-danger shrink-0" aria-label="Não contatar" />}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <PriorityBadge priority={c.priority} />
        {c.product_interest && <Badge tone="lime">{PRODUCT_INTEREST[c.product_interest]}</Badge>}
      </div>
      {c.next_action && (
        <p className={cx("mt-2 flex items-start gap-1.5 text-[11.5px]", overdue ? "text-danger" : "text-muted")}>
          <CalendarClock className="mt-px size-3 shrink-0" />
          <span className="line-clamp-2">
            {c.next_action}
            {c.next_action_at && ` · ${relativeTime(c.next_action_at)}`}
          </span>
        </p>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-[12px] tabular-nums text-fg/80">{c.estimated_value != null ? formatBRL(c.estimated_value) : <span className="text-graphite">Sem valor</span>}</span>
        <div className="flex items-center gap-1.5">
          {!overlay && (
            <select
              value={c.stage_id}
              onChange={(e) => onMove(c.id, Number(e.target.value))}
              className="h-6 max-w-[22px] opacity-0 group-hover:opacity-100 focus:opacity-100 focus:max-w-[130px] rounded bg-surface-3 border border-line text-[11px] text-muted transition-all"
              aria-label="Alterar etapa"
              title="Alterar etapa"
            >
              {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {ownerName && (
            <span className="grid size-6 place-items-center rounded-full bg-surface-3 text-[9.5px] font-semibold text-muted" title={ownerName}>
              {initials(ownerName)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function Column({ stage, children, count, total }: { stage: Stage; children: React.ReactNode; count: number; total: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `stage-${stage.id}`, data: { stage: stage.id } });
  return (
    <section
      ref={setNodeRef}
      aria-label={stage.name}
      className={cx("flex w-[284px] shrink-0 flex-col rounded-2xl border transition-colors", isOver ? "border-lime/40 bg-lime/[0.03]" : "border-line bg-surface/60")}
    >
      <header className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={cx("size-2 rounded-full", stage.is_won ? "bg-lime" : stage.is_lost ? "bg-danger" : "bg-graphite")} />
          <h2 className="text-[13px] font-semibold truncate">{stage.name}</h2>
          <span className="text-[12px] text-subtle tabular-nums">{count}</span>
        </div>
        {total > 0 && <span className="text-[11px] text-subtle tabular-nums">{formatBRL(total)}</span>}
      </header>
      <div className="flex-1 space-y-2 px-2 pb-2 min-h-[120px] overflow-y-auto max-h-[calc(100dvh-280px)]">{children}</div>
    </section>
  );
}

export function Kanban({ initial, stages, owners }: { initial: CardData[]; stages: Stage[]; owners: Record<string, string> }) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setCards(initial), [initial]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const byStage = useMemo(() => {
    const m = new Map<number, CardData[]>();
    for (const s of stages) m.set(s.id, []);
    for (const c of cards) m.get(c.stage_id)?.push(c);
    return m;
  }, [cards, stages]);

  async function move(id: string, stageId: number) {
    const prev = cards.find((c) => c.id === id);
    if (!prev || prev.stage_id === stageId) return;
    setError(null);
    setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage_id: stageId } : c)));
    const res = await moveStage(id, stageId);
    if (!res.ok) {
      setCards((cs) => cs.map((c) => (c.id === id ? { ...c, stage_id: prev.stage_id } : c)));
      setError(`Não foi possível mover ${prev.name}: ${res.error}`);
    } else router.refresh();
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const target = e.over?.data.current?.stage as number | undefined;
    if (target) move(String(e.active.id), target);
  }

  const active = cards.find((c) => c.id === activeId);

  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
      <DndContext
        id="pipeline-board"
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
        accessibility={{
          announcements: {
            onDragStart: ({ active }) => `Movendo ${cards.find((c) => c.id === active.id)?.name}`,
            onDragOver: ({ over }) => (over ? `Sobre a etapa ${stages.find((s) => s.id === over.data.current?.stage)?.name}` : ""),
            onDragEnd: ({ over }) => (over ? `Solto em ${stages.find((s) => s.id === over.data.current?.stage)?.name}` : "Cancelado"),
            onDragCancel: () => "Movimentação cancelada",
          },
          screenReaderInstructions: { draggable: "Pressione espaço para pegar o card, use as setas para mudar de etapa e espaço para soltar." },
        }}
      >
        <div className="-mx-4 sm:-mx-6 lg:-mx-8 overflow-x-auto pb-4">
          <div className="flex gap-3 px-4 sm:px-6 lg:px-8 w-max">
            {stages.map((s) => {
              const list = byStage.get(s.id) ?? [];
              return (
                <Column key={s.id} stage={s} count={list.length} total={list.reduce((a, c) => a + (c.estimated_value ?? 0), 0)}>
                  {list.map((c) => (
                    <LeadCard key={c.id} c={c} ownerName={c.owner_id ? owners[c.owner_id] : undefined} stages={stages} onMove={move} dragging={c.id === activeId} />
                  ))}
                  {list.length === 0 && <p className="px-2 py-6 text-center text-[12px] text-graphite">Arraste cards para cá</p>}
                </Column>
              );
            })}
          </div>
        </div>
        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }}>
          {active ? <LeadCard c={active} stages={stages} onMove={() => {}} overlay ownerName={active.owner_id ? owners[active.owner_id] : undefined} /> : null}
        </DragOverlay>
      </DndContext>
    </>
  );
}
