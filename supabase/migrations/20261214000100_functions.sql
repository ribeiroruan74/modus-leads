-- Funções transacionais (security invoker: RLS continua valendo) e métricas do dashboard.

-- Cria empresa + contatos + fontes + evidências numa única transação.
create or replace function public.create_lead(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public, extensions
as $$
declare
  c jsonb := p -> 'company';
  new_id uuid;
begin
  if not public.is_team_member() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;

  insert into public.companies (
    name, legal_name, domain, website_url, description, segment, products_services, city, state, address,
    product_interest, priority, owner_id, estimated_value, source, notes, next_action, next_action_at
  ) values (
    c ->> 'name', nullif(c ->> 'legal_name', ''), nullif(c ->> 'domain', '')::extensions.citext, nullif(c ->> 'website_url', ''),
    nullif(c ->> 'description', ''), nullif(c ->> 'segment', ''),
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(c -> 'products_services', '[]')) x where trim(x) <> ''), '{}'),
    nullif(c ->> 'city', ''), nullif(c ->> 'state', ''), nullif(c ->> 'address', ''),
    nullif(c ->> 'product_interest', ''), coalesce(nullif(c ->> 'priority', ''), 'medium'),
    nullif(c ->> 'owner_id', '')::uuid, nullif(c ->> 'estimated_value', '')::numeric,
    coalesce(nullif(c ->> 'source', ''), 'manual'), nullif(c ->> 'notes', ''),
    nullif(c ->> 'next_action', ''), nullif(c ->> 'next_action_at', '')::timestamptz
  ) returning id into new_id;

  perform public._append_lead_details(new_id, p);
  return new_id;
end;
$$;

create or replace function public._append_lead_details(p_company_id uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.contacts (company_id, kind, label, value, normalized_value, is_business, source_url, evidence, confidence, collected_at)
  select p_company_id, x ->> 'kind', nullif(x ->> 'label', ''), x ->> 'value', x ->> 'normalized_value',
         coalesce((x ->> 'is_business')::boolean, true), nullif(x ->> 'source_url', ''), nullif(x ->> 'evidence', ''),
         nullif(x ->> 'confidence', ''), nullif(x ->> 'collected_at', '')::timestamptz
    from jsonb_array_elements(coalesce(p -> 'contacts', '[]')) x
  on conflict (company_id, kind, normalized_value) do nothing;

  insert into public.lead_sources (company_id, url, kind, http_status, fetched_at)
  select p_company_id, x ->> 'url', coalesce(nullif(x ->> 'kind', ''), 'page'), nullif(x ->> 'http_status', '')::smallint,
         nullif(x ->> 'fetched_at', '')::timestamptz
    from jsonb_array_elements(coalesce(p -> 'sources', '[]')) x;

  insert into public.field_evidence (company_id, field, value, source_url, evidence, confidence, collected_at)
  select p_company_id, x ->> 'field', x ->> 'value', nullif(x ->> 'source_url', ''), nullif(x ->> 'evidence', ''),
         nullif(x ->> 'confidence', ''), coalesce(nullif(x ->> 'collected_at', '')::timestamptz, now())
    from jsonb_array_elements(coalesce(p -> 'evidence', '[]')) x;
end;
$$;

-- Atualiza uma empresa existente. Só sobrescreve os campos presentes em p->'set'
-- (escolhidos explicitamente pelo usuário); contatos novos são adicionados sem apagar os antigos.
create or replace function public.merge_lead(p_company_id uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  s jsonb := coalesce(p -> 'set', '{}');
begin
  if not public.is_team_member() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  update public.companies set
    name = case when s ? 'name' and trim(s ->> 'name') <> '' then s ->> 'name' else name end,
    legal_name = case when s ? 'legal_name' then nullif(s ->> 'legal_name', '') else legal_name end,
    website_url = case when s ? 'website_url' then nullif(s ->> 'website_url', '') else website_url end,
    description = case when s ? 'description' then nullif(s ->> 'description', '') else description end,
    segment = case when s ? 'segment' then nullif(s ->> 'segment', '') else segment end,
    products_services = case when s ? 'products_services'
      then coalesce((select array_agg(x) from jsonb_array_elements_text(s -> 'products_services') x where trim(x) <> ''), '{}')
      else products_services end,
    city = case when s ? 'city' then nullif(s ->> 'city', '') else city end,
    state = case when s ? 'state' then nullif(s ->> 'state', '') else state end,
    address = case when s ? 'address' then nullif(s ->> 'address', '') else address end,
    product_interest = case when s ? 'product_interest' then nullif(s ->> 'product_interest', '') else product_interest end,
    priority = case when s ? 'priority' and s ->> 'priority' <> '' then s ->> 'priority' else priority end,
    owner_id = case when s ? 'owner_id' then nullif(s ->> 'owner_id', '')::uuid else owner_id end,
    notes = case when s ? 'notes' then nullif(s ->> 'notes', '') else notes end
  where id = p_company_id;
  if not found then
    raise exception 'Empresa não encontrada';
  end if;
  perform public._append_lead_details(p_company_id, p);
end;
$$;

-- Métricas do dashboard, calculadas sobre dados reais (RLS aplicada).
-- "Alcançou etapa X" considera a etapa atual e todo o histórico de movimentações,
-- para que um lead perdido depois de uma reunião continue contando como reunião realizada.
create or replace function public.dashboard_metrics(p_days int default 30)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with reached as (
    select c.id,
           greatest(
             case when c.stage_id = 9 then 1 else c.stage_id end,
             coalesce((select max((a.metadata ->> 'to')::int) from public.activities a
                        where a.company_id = c.id and a.type = 'stage_change' and (a.metadata ->> 'to')::int <> 9), 1)
           ) as max_stage,
           c.stage_id
      from public.companies c
  ),
  weeks as (
    select generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as wk
  )
  select jsonb_build_object(
    'total', (select count(*) from public.companies),
    'new', (select count(*) from public.companies where created_at >= now() - make_interval(days => p_days)),
    'researched', (select count(*) from reached where max_stage >= 2),
    'contacted', (select count(*) from reached where max_stage >= 3),
    'meetings', (select count(*) from reached where max_stage >= 5),
    'proposals', (select count(*) from reached where max_stage >= 6),
    'won', (select count(*) from public.companies where stage_id = 8),
    'pipeline_value', (select coalesce(sum(estimated_value), 0) from public.companies where stage_id not in (8, 9)),
    'won_value', (select coalesce(sum(estimated_value), 0) from public.companies where stage_id = 8),
    'without_value', (select count(*) from public.companies where stage_id not in (8, 9) and estimated_value is null),
    'weekly', (select coalesce(jsonb_agg(jsonb_build_object('week', to_char(w.wk, 'YYYY-MM-DD'),
                 'count', (select count(*) from public.companies c where date_trunc('week', c.created_at) = w.wk)) order by w.wk), '[]') from weeks w),
    'by_segment', (select coalesce(jsonb_agg(jsonb_build_object('label', label, 'count', n) order by n desc), '[]')
                     from (select coalesce(nullif(segment, ''), 'Sem segmento') label, count(*) n from public.companies group by 1 order by 2 desc limit 8) s),
    'by_interest', (select coalesce(jsonb_agg(jsonb_build_object('key', k, 'count', n) order by n desc), '[]')
                      from (select coalesce(product_interest, 'none') k, count(*) n from public.companies group by 1) s),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('key', source, 'count', n) order by n desc), '[]')
                    from (select source, count(*) n from public.companies group by 1) s),
    'funnel', (select coalesce(jsonb_agg(jsonb_build_object('stage_id', st.id, 'name', st.name,
                 'reached', case when st.id = 9 then (select count(*) from public.companies where stage_id = 9)
                                 when st.id = 8 then (select count(*) from public.companies where stage_id = 8)
                                 else (select count(*) from reached r where r.max_stage >= st.id) end,
                 'current', (select count(*) from public.companies c where c.stage_id = st.id)) order by st.position), '[]')
                 from public.pipeline_stages st)
  );
$$;
