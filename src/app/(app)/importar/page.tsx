import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { isAIConfigured } from "@/lib/env";
import type { Profile } from "@/lib/types";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Importar empresa" };

export default async function ImportPage() {
  const { supabase, user } = await requireMember();
  const { data: members } = await supabase.from("profiles").select("id, full_name, email").eq("active", true).order("full_name");
  return <ImportFlow members={(members ?? []) as Pick<Profile, "id" | "full_name" | "email">[]} currentUserId={user.id} aiConfigured={isAIConfigured()} />;
}
