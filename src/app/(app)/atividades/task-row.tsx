"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Circle } from "lucide-react";
import { Spinner } from "@/components/ui";
import { setTaskStatus } from "@/lib/actions/leads";

export function CompleteTaskButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { const r = await setTaskStatus(id, true); if (r.ok) router.refresh(); })}
      className="mt-0.5 text-graphite hover:text-lime"
      aria-label={`Concluir: ${title}`}
    >
      {pending ? <Spinner className="size-4" /> : <Circle className="size-4" />}
    </button>
  );
}
