\set ON_ERROR_STOP on
reset role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';

-- create_lead atômico
select public.create_lead('{
  "company": {"name": "Café Boa Vista", "domain": "cafeboavista.com.br", "source": "url_import", "segment": "Alimentação",
              "products_services": ["Café", " ", "Brunch"], "product_interest": "web", "estimated_value": "4500"},
  "contacts": [
    {"kind": "phone", "value": "(81) 3222-1111", "normalized_value": "558132221111", "confidence": "high", "source_url": "https://cafeboavista.com.br/"},
    {"kind": "phone", "value": "(81) 3222-1111", "normalized_value": "558132221111", "confidence": "high"},
    {"kind": "email", "value": "contato@cafeboavista.com.br", "normalized_value": "contato@cafeboavista.com.br", "confidence": "high"}
  ],
  "sources": [{"url": "https://cafeboavista.com.br/", "http_status": 200, "fetched_at": "2026-12-14T12:00:00Z"}],
  "evidence": [{"field": "name", "value": "Café Boa Vista", "confidence": "high", "source_url": "https://cafeboavista.com.br/"}]
}'::jsonb) as id \gset
select set_config('test.id', :'id', false);
do $$ begin
  assert (select count(*) from public.contacts where company_id = current_setting('test.id')::uuid) = 2, 'contatos duplicados ou ausentes';
  assert (select products_services from public.companies where id = current_setting('test.id')::uuid) = array['Café', 'Brunch'], 'serviços vazios mantidos';
  assert (select count(*) from public.field_evidence where company_id = current_setting('test.id')::uuid) = 1, 'evidência';
  assert (select count(*) from public.lead_sources where company_id = current_setting('test.id')::uuid) = 1, 'fonte';
end $$;

-- create_lead é atômico: falha no contato desfaz a empresa
do $$ begin
  begin
    perform public.create_lead('{"company": {"name": "Atomica"}, "contacts": [{"kind": "invalido", "value": "x", "normalized_value": "x"}]}'::jsonb);
    raise exception 'deveria falhar';
  exception when check_violation then null;
  end;
  assert (select count(*) from public.companies where name = 'Atomica') = 0, 'não foi atômico';
end $$;

-- merge_lead só altera campos escolhidos e preserva o resto
select public.merge_lead(:'id', '{"set": {"description": "Nova descrição"},
  "contacts": [{"kind": "whatsapp", "value": "(81) 99999-1111", "normalized_value": "5581999991111"},
               {"kind": "email", "value": "contato@cafeboavista.com.br", "normalized_value": "contato@cafeboavista.com.br"}]}'::jsonb);
do $$ begin
  assert (select description from public.companies where id = current_setting('test.id')::uuid) = 'Nova descrição', 'merge não aplicou';
  assert (select segment from public.companies where id = current_setting('test.id')::uuid) = 'Alimentação', 'merge sobrescreveu campo não escolhido';
  assert (select count(*) from public.contacts where company_id = current_setting('test.id')::uuid) = 3, 'merge contatos';
  assert exists (select 1 from public.activities where company_id = current_setting('test.id')::uuid and type = 'updated' and description like '%descrição%'), 'histórico do merge';
end $$;

-- dashboard: funil considera histórico (lead perdido após reunião conta como reunião)
update public.companies set stage_id = 5 where id = :'id';
update public.companies set stage_id = 9 where id = :'id';
select public.create_lead('{"company": {"name": "Loja Nova", "source": "manual", "estimated_value": "1000"}}'::jsonb) as id2 \gset
do $$
declare m jsonb := public.dashboard_metrics(30);
begin
  assert (m ->> 'total')::int = 3, 'total ' || (m ->> 'total');
  assert (m ->> 'new')::int = 3, 'novos';
  assert (m ->> 'meetings')::int = 1, 'reuniões via histórico: ' || (m ->> 'meetings');
  assert (m ->> 'proposals')::int = 0, 'propostas';
  assert (m ->> 'pipeline_value')::numeric = 1000, 'valor pipeline (perdido não conta): ' || (m ->> 'pipeline_value');
  assert jsonb_array_length(m -> 'weekly') = 12, 'semanas';
  assert jsonb_array_length(m -> 'funnel') = 9, 'funil';
end $$;

-- inativo não consegue usar as funções
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  begin
    perform public.create_lead('{"company": {"name": "X"}}'::jsonb);
    raise exception 'inativo criou';
  exception when insufficient_privilege then null;
  end;
  assert ((public.dashboard_metrics(30)) ->> 'total')::int = 0, 'inativo vê métricas';
end $$;
reset role;
select 'Funções: todos os testes passaram' as resultado;
