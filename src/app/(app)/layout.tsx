import { Header } from "@/components/shell/header";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { requireMember } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, user } = await requireMember();
  return (
    <div className="min-h-dvh">
      <Sidebar name={profile.full_name || user.email || "Usuário"} email={user.email ?? ""} />
      <div className="lg:pl-[232px] flex min-h-dvh flex-col">
        <Header />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 pb-24 lg:pb-10 w-full max-w-[1440px] mx-auto">{children}</main>
      </div>
      <MobileNav />
    </div>
  );
}
