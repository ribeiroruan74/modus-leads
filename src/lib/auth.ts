import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

/** Usuário logado + perfil. Redireciona para /login sem sessão. Cacheado por requisição. */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle<Profile>();
  return { supabase, user: data.user, profile };
});

/** Exige membro ativo da equipe. Usuário sem ativação vê a tela de aguardando acesso. */
export async function requireMember() {
  const s = await getSession();
  if (!s.profile?.active) redirect("/aguardando-acesso");
  return s as typeof s & { profile: Profile };
}

/** Para Server Actions: retorna erro em vez de redirecionar. */
export async function memberOrError() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { error: "Sessão expirada. Entre novamente." as const };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle<Profile>();
  if (!profile?.active) return { error: "Seu acesso ainda não foi liberado por um administrador." as const };
  return { supabase, user: data.user, profile };
}
