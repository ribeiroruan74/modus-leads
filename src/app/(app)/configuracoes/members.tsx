"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Badge, Button, Spinner } from "@/components/ui";
import { extendRetention, setMemberAccess } from "@/lib/actions/leads";
import { initials } from "@/lib/format";
import type { Profile } from "@/lib/types";

export function MembersTable({ members, currentUserId, isAdmin }: { members: Profile[]; currentUserId: string; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = (id: string, patch: Parameters<typeof setMemberAccess>[1]) => {
    setBusy(id);
    setError(null);
    start(async () => {
      const r = await setMemberAccess(id, patch);
      if (!r.ok) setError(r.error);
      router.refresh();
      setBusy(null);
    });
  };
  return (
    <div>
      <ul className="divide-y divide-line">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
            <span className="grid size-8 place-items-center rounded-full bg-surface-3 text-[11px] font-semibold">{initials(m.full_name || m.email)}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{m.full_name || m.email} {m.id === currentUserId && <span className="text-subtle font-normal">(você)</span>}</p>
              <p className="text-[12px] text-subtle truncate">{m.email}</p>
            </div>
            <Badge tone={m.role === "admin" ? "lime" : "neutral"}>{m.role === "admin" ? "Admin" : "Membro"}</Badge>
            <Badge tone={m.active ? "neutral" : "warn"}>{m.active ? "Ativo" : "Aguardando"}</Badge>
            {isAdmin && m.id !== currentUserId && (
              <div className="flex gap-1.5">
                {busy === m.id && pending ? <Spinner className="text-graphite" /> : (
                  <>
                    <Button size="sm" variant={m.active ? "ghost" : "primary"} onClick={() => act(m.id, { active: !m.active })}>{m.active ? "Desativar" : "Ativar"}</Button>
                    <Button size="sm" variant="ghost" onClick={() => act(m.id, { role: m.role === "admin" ? "member" : "admin" })}>{m.role === "admin" ? "Tornar membro" : "Tornar admin"}</Button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

export function ExtendRetentionButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await extendRetention(id); router.refresh(); })}>
      {pending ? <Spinner /> : "Manter por +12 meses"}
    </Button>
  );
}
