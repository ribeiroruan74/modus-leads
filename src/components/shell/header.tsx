"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Plus, ScanSearch, Search, Settings } from "lucide-react";
import { buttonClass } from "@/components/ui";
import { Logo } from "./logo";

export function Header() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-20 h-16 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="h-full flex items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="lg:hidden">
          <Logo compact />
        </Link>
        <form
          role="search"
          className="relative flex-1 max-w-xl"
          onSubmit={(e) => {
            e.preventDefault();
            const term = q.trim();
            router.push(term ? `/leads?q=${encodeURIComponent(term)}` : "/leads");
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-graphite" />
          <input
            ref={ref}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar empresas, domínios, segmentos..."
            aria-label="Busca global"
            className="w-full h-10 rounded-[10px] border border-line bg-surface pl-9 pr-14 text-sm placeholder:text-subtle focus:outline-none focus:border-lime/50"
          />
          <kbd className="hidden sm:block absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-subtle">⌘K</kbd>
        </form>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/leads/novo" className={buttonClass("ghost", "md", "hidden sm:inline-flex")}>
            <Plus className="size-4" /> Cadastro manual
          </Link>
          <Link href="/importar" className={buttonClass("primary", "md")}>
            <ScanSearch className="size-4" /> <span className="hidden sm:inline">Importar empresa</span>
          </Link>
          <Link href="/configuracoes" className="lg:hidden grid size-10 place-items-center rounded-[10px] text-muted hover:bg-surface-2" aria-label="Configurações">
            <Settings className="size-5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
