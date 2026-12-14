-- Fecha a exposição de funções internas na API (advisor 0028/0029 do Supabase).
-- Funções de trigger: o Postgres só checa EXECUTE ao criar o trigger, então podem ficar sem grant nenhum.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.guard_profile_update() from public, anon, authenticated;
revoke execute on function public.log_company_changes() from public, anon, authenticated;
revoke execute on function public.force_activity_author() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;

-- Checagens usadas pelas políticas RLS: precisam de EXECUTE para usuários logados
-- (só respondem true/false sobre o próprio usuário). Visitantes anônimos não.
revoke execute on function public.is_team_member() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_team_member() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Funções de negócio: somente usuários logados (e ainda assim filtradas pela RLS).
revoke execute on function public.create_lead(jsonb) from public, anon;
revoke execute on function public._append_lead_details(uuid, jsonb) from public, anon;
revoke execute on function public.merge_lead(uuid, jsonb) from public, anon;
revoke execute on function public.dashboard_metrics(int) from public, anon;
revoke execute on function public.find_duplicate_companies(text, text[], text[]) from public, anon;
grant execute on function public.create_lead(jsonb) to authenticated;
-- Chamada internamente por create_lead/merge_lead (security invoker), então o usuário logado precisa de EXECUTE.
grant execute on function public._append_lead_details(uuid, jsonb) to authenticated;
grant execute on function public.merge_lead(uuid, jsonb) to authenticated;
grant execute on function public.dashboard_metrics(int) to authenticated;
grant execute on function public.find_duplicate_companies(text, text[], text[]) to authenticated;
