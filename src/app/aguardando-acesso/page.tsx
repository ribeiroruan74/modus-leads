import { Clock } from "lucide-react";
import { redirect } from "next/navigation";
import { Logo } from "@/components/shell/logo";
import { getSession } from "@/lib/auth";
import { signOut } from "@/lib/actions/auth";
import { Button } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function WaitingPage() {
  const { user, profile } = await getSession();
  if (profile?.active) redirect("/");
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <div className="w-full max-w-md text-center animate-rise">
        <div className="flex justify-center"><Logo /></div>
        <div className="mx-auto mt-10 grid size-12 place-items-center rounded-2xl border border-line bg-surface text-warn">
          <Clock className="size-5" />
        </div>
        <h1 className="mt-5 text-xl font-semibold">Acesso aguardando liberação</h1>
        <p className="mt-2 text-sm text-muted">
          Sua conta <strong className="text-fg">{user.email}</strong> foi criada, mas um administrador ainda precisa ativar o acesso em Configurações.
        </p>
        <form action={signOut} className="mt-8">
          <Button type="submit" variant="secondary">Sair</Button>
        </form>
      </div>
    </main>
  );
}
