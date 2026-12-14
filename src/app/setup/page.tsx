import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { Logo } from "@/components/shell/logo";
import { isAIConfigured, isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Configuração necessária" };
export const dynamic = "force-dynamic";

export default function SetupPage() {
  const supabase = isSupabaseConfigured();
  if (supabase) redirect("/");
  const items = [
    { ok: supabase, title: "Supabase", body: "Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY em .env.local e aplique as migrations em supabase/migrations.", required: true },
    { ok: isAIConfigured(), title: "Claude API (Fase 2)", body: "ANTHROPIC_API_KEY habilita a análise de oportunidades. Sem ela, essa função fica indisponível.", required: false },
  ];
  return (
    <main className="min-h-dvh grid place-items-center p-6 grid-bg">
      <div className="w-full max-w-xl animate-rise">
        <Logo />
        <h1 className="mt-10 text-2xl font-semibold tracking-[-0.02em]">Configuração necessária</h1>
        <p className="mt-2 text-sm text-muted">
          O MODUS.LEADS não simula dados nem persistência. Para começar, conecte o banco de dados real.
        </p>
        <ul className="mt-8 space-y-3">
          {items.map((i) => (
            <li key={i.title} className="flex gap-3 rounded-xl border border-line bg-surface p-4">
              {i.ok ? <CheckCircle2 className="size-5 text-lime shrink-0" /> : <CircleDashed className="size-5 text-graphite shrink-0" />}
              <div>
                <p className="text-sm font-medium">
                  {i.title} {i.required && <span className="ml-1 text-[11px] text-warn">obrigatório</span>}
                </p>
                <p className="mt-1 text-[13px] text-muted leading-relaxed">{i.body}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[13px] text-subtle">O passo a passo completo está no README do projeto.</p>
      </div>
    </main>
  );
}
