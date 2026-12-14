import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="min-h-[60dvh] grid place-items-center p-6 text-center">
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-lime">404</p>
        <h1 className="mt-2 text-2xl font-semibold">Página não encontrada</h1>
        <p className="mt-2 text-sm text-muted">O lead pode ter sido excluído ou o endereço está incorreto.</p>
        <Link href="/" className={buttonClass("secondary", "md", "mt-6")}>Voltar ao início</Link>
      </div>
    </main>
  );
}
