"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { cx, initials } from "@/lib/format";
import { Logo } from "./logo";
import { NAV_ITEMS } from "./nav-items";
import { signOut } from "@/lib/actions/auth";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function Sidebar({ name, email }: { name: string; email: string }) {
  const pathname = usePathname();
  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-30 w-[232px] flex-col border-r border-line bg-[#0d0e0d]">
      <div className="h-16 flex items-center px-5">
        <Link href="/" className="rounded-md">
          <Logo />
        </Link>
      </div>
      <nav className="flex-1 px-3 py-2 space-y-0.5" aria-label="Principal">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "group relative flex items-center gap-3 rounded-[10px] px-3 h-9 text-[13.5px] transition-colors",
                active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg hover:bg-surface",
              )}
            >
              {active && <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-lime" />}
              <Icon className={cx("size-[17px] shrink-0", active ? "text-lime" : "text-graphite group-hover:text-muted")} strokeWidth={1.8} />
              <span className="truncate">{item.label}</span>
              {"highlight" in item && item.highlight && !active && (
                <span className="ml-auto size-1.5 rounded-full bg-lime shadow-[0_0_8px_rgb(213_250_114/0.8)]" />
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-[10px] px-2 py-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 text-[11px] font-semibold text-soft">{initials(name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{name}</p>
            <p className="truncate text-[11px] text-subtle">{email}</p>
          </div>
          <form action={signOut}>
            <button type="submit" className="grid size-8 place-items-center rounded-lg text-graphite hover:text-fg hover:bg-surface-2" title="Sair" aria-label="Sair">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-[#0d0e0d]/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5">
        {NAV_ITEMS.filter((i) => ["/", "/leads", "/importar", "/pipeline", "/atividades"].includes(i.href)).map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cx("flex flex-col items-center gap-1 py-2.5 text-[10.5px]", active ? "text-lime" : "text-muted")}>
              <Icon className="size-5" strokeWidth={1.8} />
              <span className="truncate max-w-full px-1">{item.href === "/importar" ? "Importar" : item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
