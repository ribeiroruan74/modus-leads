import type { Metadata } from "next";
import { Logo } from "@/components/shell/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="min-h-dvh grid lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-line p-12 grid-bg">
        <div className="absolute -left-32 -top-32 size-[520px] rounded-full bg-lime/[0.07] blur-3xl" aria-hidden />
        <Logo />
        <div className="relative max-w-md">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-lime mb-4">Inteligência comercial</p>
          <h1 className="text-4xl font-semibold tracking-[-0.03em] leading-[1.1]">
            Da URL ao contrato,
            <br />
            em um só fluxo.
          </h1>
          <ol className="mt-8 flex flex-wrap gap-2 text-[12px] text-muted">
            {["Colar URL", "Extrair", "Analisar", "Revisar", "Cadastrar", "Acompanhar", "Vender"].map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className="rounded-full border border-line-strong px-2.5 py-1">{s}</span>
                {i < 6 && <span className="text-graphite">→</span>}
              </li>
            ))}
          </ol>
        </div>
        <p className="relative text-[12px] text-subtle">Uso interno · Modus Solutions</p>
      </section>
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm animate-rise">
          <div className="lg:hidden mb-10">
            <Logo />
          </div>
          <h2 className="text-2xl font-semibold tracking-[-0.02em]">Entrar</h2>
          <p className="mt-1.5 text-sm text-muted">Acesso restrito à equipe da Modus.</p>
          <LoginForm next={next ?? "/"} />
          <p className="mt-8 text-[12px] text-subtle leading-relaxed">
            Não tem acesso? Peça a um administrador para convidar seu e-mail no Supabase e ativar seu perfil.
          </p>
        </div>
      </section>
    </main>
  );
}
