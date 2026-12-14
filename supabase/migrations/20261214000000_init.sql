-- MODUS.LEADS: schema inicial (Fase 1, com estruturas das Fases 2 e 3 preparadas)
-- Uso interno da Modus Solutions. Autenticação obrigatória; acesso restrito a membros ativos.

-- No Supabase, extensões ficam no schema "extensions" (fora do public, como recomenda o advisor).
create schema if not exists extensions;
create extension if not exists citext with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Usuários (perfil da equipe interna, ligado ao auth.users do Supabase)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext not null unique,
  full_name text,
  role text not null default 'member' check (role in ('admin', 'member')),
  -- Novos usuários entram inativos. Um admin precisa ativar (ver README).
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.active
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Impede que um membro comum altere o próprio papel ou se ative.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() nulo = SQL Editor / service role (setup inicial do primeiro admin).
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.active is distinct from old.active then
      raise exception 'Somente administradores podem alterar papel ou status de acesso';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Pipeline
-- ---------------------------------------------------------------------------
create table public.pipeline_stages (
  id smallint primary key,
  slug text not null unique,
  name text not null,
  position smallint not null unique,
  is_won boolean not null default false,
  is_lost boolean not null default false
);

insert into public.pipeline_stages (id, slug, name, position, is_won, is_lost) values
  (1, 'novo', 'Novo lead', 1, false, false),
  (2, 'pesquisado', 'Pesquisado', 2, false, false),
  (3, 'primeiro_contato', 'Primeiro contato', 3, false, false),
  (4, 'respondeu', 'Respondeu', 4, false, false),
  (5, 'reuniao', 'Reunião agendada', 5, false, false),
  (6, 'proposta', 'Proposta enviada', 6, false, false),
  (7, 'negociacao', 'Negociação', 7, false, false),
  (8, 'fechado', 'Fechado', 8, true, false),
  (9, 'perdido', 'Perdido', 9, false, true);

-- ---------------------------------------------------------------------------
-- Empresas / leads
-- ---------------------------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  legal_name text,
  domain extensions.citext,
  website_url text,
  description text,
  segment text,
  products_services text[] not null default '{}',
  city text,
  state text,
  address text,
  product_interest text check (product_interest in ('web', 'ai', 'flow', 'integrated')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  owner_id uuid references public.profiles (id) on delete set null,
  stage_id smallint not null default 1 references public.pipeline_stages (id),
  estimated_value numeric(14, 2) check (estimated_value is null or estimated_value >= 0),
  source text not null default 'manual' check (source in ('url_import', 'manual', 'csv')),
  notes text,
  next_action text,
  next_action_at timestamptz,
  -- LGPD / governança
  do_not_contact boolean not null default false,
  do_not_contact_reason text,
  retention_review_at date not null default (now() + interval '12 months')::date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stage_changed_at timestamptz not null default now()
);

create unique index companies_domain_key on public.companies (domain) where domain is not null;
create index companies_stage_idx on public.companies (stage_id);
create index companies_owner_idx on public.companies (owner_id);
create index companies_segment_idx on public.companies (segment);
create index companies_interest_idx on public.companies (product_interest);
create index companies_created_idx on public.companies (created_at desc);
create index companies_name_search_idx on public.companies using gin (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(domain::text, '') || ' ' || coalesce(segment, '')));

-- ---------------------------------------------------------------------------
-- Contatos empresariais publicados
-- ---------------------------------------------------------------------------
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('phone', 'whatsapp', 'email', 'form', 'instagram', 'linkedin', 'facebook', 'youtube', 'tiktok', 'x', 'other_social', 'contact_page')),
  label text,
  value text not null,
  normalized_value text not null,
  is_business boolean not null default true,
  do_not_contact boolean not null default false,
  source_url text,
  evidence text,
  confidence text check (confidence in ('high', 'medium', 'low')),
  collected_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, kind, normalized_value)
);

create index contacts_company_idx on public.contacts (company_id);
create index contacts_normalized_idx on public.contacts (kind, normalized_value);

-- ---------------------------------------------------------------------------
-- Fontes e evidências de coleta
-- ---------------------------------------------------------------------------
create table public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  url text not null,
  kind text not null default 'page' check (kind in ('page', 'social', 'manual', 'csv')),
  http_status smallint,
  fetched_at timestamptz,
  created_at timestamptz not null default now()
);
create index lead_sources_company_idx on public.lead_sources (company_id);

create table public.field_evidence (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  field text not null,
  value text not null,
  source_url text,
  evidence text,
  confidence text check (confidence in ('high', 'medium', 'low')),
  collected_at timestamptz not null default now()
);
create index field_evidence_company_idx on public.field_evidence (company_id);

-- ---------------------------------------------------------------------------
-- Análises de IA (Fase 2)
-- ---------------------------------------------------------------------------
create table public.lead_analyses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  model text not null,
  input_snapshot jsonb not null,
  output jsonb not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index lead_analyses_company_idx on public.lead_analyses (company_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Atividades e histórico
-- ---------------------------------------------------------------------------
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  type text not null check (type in ('call', 'message', 'email', 'meeting', 'follow_up', 'note', 'stage_change', 'created', 'updated', 'imported')),
  description text not null,
  occurred_at timestamptz not null default now(),
  user_id uuid references public.profiles (id) on delete set null default auth.uid(),
  responsible_id uuid references public.profiles (id) on delete set null default auth.uid(),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activities_company_idx on public.activities (company_id, occurred_at desc);
create index activities_recent_idx on public.activities (created_at desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  due_at timestamptz,
  assignee_id uuid references public.profiles (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'done')),
  completed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index tasks_open_idx on public.tasks (status, due_at);
create index tasks_company_idx on public.tasks (company_id);

-- ---------------------------------------------------------------------------
-- Propostas e catálogo (Fase 3, estrutura pronta)
-- ---------------------------------------------------------------------------
create table public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('web', 'ai', 'flow', 'integrated')),
  name text not null,
  description text,
  -- Sem valores presumidos: preço só existe quando configurado pela tabela comercial aprovada.
  unit_price numeric(14, 2) check (unit_price is null or unit_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  category text not null check (category in ('web', 'ai', 'flow', 'integrated')),
  client_name text,
  diagnosis text,
  solution text,
  scope text,
  deliverables text,
  timeline text,
  commercial_terms text,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected')),
  sent_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index proposals_company_idx on public.proposals (company_id);

create table public.proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  catalog_item_id uuid references public.service_catalog (id) on delete set null,
  description text not null,
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price numeric(14, 2) check (unit_price is null or unit_price >= 0),
  position smallint not null default 0
);

-- ---------------------------------------------------------------------------
-- Registro de execuções do scraper (auditoria + limite por usuário)
-- ---------------------------------------------------------------------------
create table public.scrape_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  url text not null,
  domain text,
  status text not null default 'running' check (status in ('running', 'done', 'error', 'blocked')),
  error text,
  pages_fetched smallint not null default 0,
  created_at timestamptz not null default now()
);
create index scrape_runs_user_idx on public.scrape_runs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at e histórico automático
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();
create trigger proposals_touch before update on public.proposals
  for each row execute function public.touch_updated_at();

create or replace function public.log_company_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_stage text;
  new_stage text;
  changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.activities (company_id, type, description, user_id, metadata)
    values (new.id,
            case when new.source = 'url_import' then 'imported' else 'created' end,
            case when new.source = 'url_import' then 'Empresa importada por URL'
                 when new.source = 'csv' then 'Empresa importada por CSV'
                 else 'Empresa cadastrada manualmente' end,
            auth.uid(),
            jsonb_build_object('source', new.source));
    return new;
  end if;

  if new.stage_id is distinct from old.stage_id then
    select name into old_stage from public.pipeline_stages where id = old.stage_id;
    select name into new_stage from public.pipeline_stages where id = new.stage_id;
    new.stage_changed_at := now();
    insert into public.activities (company_id, type, description, user_id, metadata)
    values (new.id, 'stage_change', format('Etapa alterada: %s → %s', old_stage, new_stage), auth.uid(),
            jsonb_build_object('from', old.stage_id, 'to', new.stage_id));
  end if;

  if new.name is distinct from old.name then changed := array_append(changed, 'nome'); end if;
  if new.segment is distinct from old.segment then changed := array_append(changed, 'segmento'); end if;
  if new.priority is distinct from old.priority then changed := array_append(changed, 'prioridade'); end if;
  if new.product_interest is distinct from old.product_interest then changed := array_append(changed, 'produto de interesse'); end if;
  if new.estimated_value is distinct from old.estimated_value then changed := array_append(changed, 'valor estimado'); end if;
  if new.owner_id is distinct from old.owner_id then changed := array_append(changed, 'responsável'); end if;
  if new.description is distinct from old.description then changed := array_append(changed, 'descrição'); end if;
  if new.address is distinct from old.address or new.city is distinct from old.city or new.state is distinct from old.state then changed := array_append(changed, 'localização'); end if;
  if new.next_action is distinct from old.next_action or new.next_action_at is distinct from old.next_action_at then changed := array_append(changed, 'próxima ação'); end if;
  if new.do_not_contact is distinct from old.do_not_contact then changed := array_append(changed, 'não contatar'); end if;
  if new.notes is distinct from old.notes then changed := array_append(changed, 'observações'); end if;

  if array_length(changed, 1) > 0 then
    insert into public.activities (company_id, type, description, user_id, metadata)
    values (new.id, 'updated', 'Dados atualizados: ' || array_to_string(changed, ', '), auth.uid(),
            jsonb_build_object('fields', changed));
  end if;
  return new;
end;
$$;

create trigger companies_log_insert after insert on public.companies
  for each row execute function public.log_company_changes();
create trigger companies_log_update before update on public.companies
  for each row execute function public.log_company_changes();

-- ---------------------------------------------------------------------------
-- Duplicidade: busca por domínio, telefone ou e-mail normalizados
-- ---------------------------------------------------------------------------
create or replace function public.find_duplicate_companies(
  p_domain text,
  p_phones text[],
  p_emails text[]
)
returns table (company_id uuid, company_name text, reason text, matched_value text)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select c.id, c.name, 'domínio', c.domain::text
    from public.companies c
   where p_domain is not null and c.domain = p_domain::extensions.citext
  union
  select c.id, c.name, case when ct.kind = 'email' then 'e-mail' else 'telefone' end, ct.value
    from public.contacts ct
    join public.companies c on c.id = ct.company_id
   where (ct.kind in ('phone', 'whatsapp') and ct.normalized_value = any (coalesce(p_phones, '{}')))
      or (ct.kind = 'email' and ct.normalized_value = any (coalesce(p_emails, '{}')));
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.companies enable row level security;
alter table public.contacts enable row level security;
alter table public.lead_sources enable row level security;
alter table public.field_evidence enable row level security;
alter table public.lead_analyses enable row level security;
alter table public.activities enable row level security;
alter table public.tasks enable row level security;
alter table public.service_catalog enable row level security;
alter table public.proposals enable row level security;
alter table public.proposal_items enable row level security;
alter table public.scrape_runs enable row level security;

-- Perfis: o próprio usuário vê o seu; membros ativos veem a equipe; só admin altera papéis.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_team_member());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

create policy stages_select on public.pipeline_stages for select to authenticated
  using (public.is_team_member());

-- Dados comerciais: equipe ativa lê e escreve; exclusão definitiva só por admin.
do $$
declare t text;
begin
  foreach t in array array['companies', 'contacts', 'lead_sources', 'field_evidence', 'lead_analyses', 'activities', 'tasks', 'proposals', 'proposal_items'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (public.is_team_member())', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (public.is_team_member())', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (public.is_team_member()) with check (public.is_team_member())', t);
  end loop;
end $$;

-- Exclusão (direito de eliminação LGPD): membros podem excluir contatos/fontes/tarefas;
-- empresas inteiras só por admin.
create policy companies_delete on public.companies for delete to authenticated using (public.is_admin());
create policy contacts_delete on public.contacts for delete to authenticated using (public.is_team_member());
create policy lead_sources_delete on public.lead_sources for delete to authenticated using (public.is_team_member());
create policy field_evidence_delete on public.field_evidence for delete to authenticated using (public.is_team_member());
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_team_member());
create policy proposals_delete on public.proposals for delete to authenticated using (public.is_team_member());
create policy proposal_items_delete on public.proposal_items for delete to authenticated using (public.is_team_member());
-- Atividades são registro de auditoria: sem update/delete por membros comuns.
drop policy activities_update on public.activities;
create policy activities_update on public.activities for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy activities_delete on public.activities for delete to authenticated using (public.is_admin());

create policy catalog_select on public.service_catalog for select to authenticated using (public.is_team_member());
create policy catalog_write on public.service_catalog for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy scrape_runs_select on public.scrape_runs for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy scrape_runs_insert on public.scrape_runs for insert to authenticated
  with check (user_id = auth.uid() and public.is_team_member());
create policy scrape_runs_update on public.scrape_runs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Atividade: o autor registrado é sempre quem insere (não pode forjar outro usuário).
create or replace function public.force_activity_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.user_id := auth.uid();
  end if;
  return new;
end;
$$;
create trigger activities_author before insert on public.activities
  for each row execute function public.force_activity_author();
