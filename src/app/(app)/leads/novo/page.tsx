import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { ManualLeadForm } from "./manual-form";

export const metadata: Metadata = { title: "Cadastro manual" };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  const { supabase, user } = await requireMember();
  const { site } = await searchParams;
  const { data: members } = await supabase.from("profiles").select("id, full_name, email").eq("active", true).order("full_name");
  return (
    <>
      <PageHeader eyebrow="Leads" title="Cadastro manual" description="Para empresas sem site, redes sociais ou indicações. A duplicidade é verificada antes de salvar." />
      <ManualLeadForm members={(members ?? []) as Pick<Profile, "id" | "full_name" | "email">[]} currentUserId={user.id} site={site?.slice(0, 500)} />
    </>
  );
}
