-- Permissões de tabela explícitas. Projetos Supabase novos podem não expor tabelas
-- automaticamente; aqui cada tabela recebe só o necessário. O RLS continua decidindo as linhas.

-- TRUNCATE ignora o RLS: ninguém da API pode ter. TRIGGER/REFERENCES também não são necessários.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
-- Visitantes anônimos não acessam nenhuma tabela.
revoke all on all tables in schema public from anon;

grant select, update on public.profiles to authenticated;
grant select on public.pipeline_stages to authenticated;

grant select, insert, update, delete on
  public.companies, public.contacts, public.lead_sources, public.field_evidence, public.lead_analyses,
  public.activities, public.tasks, public.proposals, public.proposal_items, public.service_catalog
  to authenticated;

grant select, insert, update on public.scrape_runs to authenticated;

-- Tabelas criadas no futuro não herdam acesso da API sem uma migration explícita.
alter default privileges in schema public revoke all on tables from anon;
