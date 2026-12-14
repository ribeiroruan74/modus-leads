-- Testes de RLS, triggers e duplicidade. Rodar após auth_stub.sql + migrations.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@modus.test'),
  ('00000000-0000-0000-0000-00000000000b', 'membro@modus.test'),
  ('00000000-0000-0000-0000-00000000000c', 'intruso@modus.test');
update public.profiles set active = true, role = 'admin' where email = 'admin@modus.test';
update public.profiles set active = true where email = 'membro@modus.test';

-- 1. Membro ativo cria empresa e o histórico é gerado
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into public.companies (name, domain, source) values ('Padaria Teste', 'padariateste.com.br', 'url_import');
insert into public.contacts (company_id, kind, value, normalized_value)
  select id, 'email', 'contato@padariateste.com.br', 'contato@padariateste.com.br' from public.companies;
insert into public.contacts (company_id, kind, value, normalized_value)
  select id, 'phone', '(81) 3333-4444', '558133334444' from public.companies;
do $$ begin
  assert (select count(*) from public.activities where type = 'imported') = 1, 'histórico de importação não criado';
end $$;

-- 2. Mudança de etapa gera histórico com autor
update public.companies set stage_id = 3;
do $$ begin
  assert (select count(*) from public.activities where type = 'stage_change'
          and user_id = '00000000-0000-0000-0000-00000000000b') = 1, 'mudança de etapa não registrada';
  assert (select description from public.activities where type = 'stage_change') = 'Etapa alterada: Novo lead → Primeiro contato', 'descrição errada';
end $$;

-- 3. Duplicidade por domínio, telefone e e-mail
do $$ begin
  assert (select count(*) from public.find_duplicate_companies('PadariaTeste.com.br', null, null)) = 1, 'dup domínio';
  assert (select count(*) from public.find_duplicate_companies(null, array['558133334444'], null)) = 1, 'dup telefone';
  assert (select count(*) from public.find_duplicate_companies(null, null, array['contato@padariateste.com.br'])) = 1, 'dup email';
  assert (select count(*) from public.find_duplicate_companies('outra.com', array['5511999999999'], array['x@y.com'])) = 0, 'falso positivo';
end $$;

-- 4. Índice único impede duplicar domínio silenciosamente
do $$ begin
  begin
    insert into public.companies (name, domain) values ('Clone', 'PADARIATESTE.com.br');
    raise exception 'duplicou domínio';
  exception when unique_violation then null;
  end;
end $$;

-- 5. Membro não pode se promover nem excluir empresa
do $$ begin
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'membro se promoveu';
  exception when raise_exception then
    if sqlerrm = 'membro se promoveu' then raise; end if;
  end;
end $$;
delete from public.companies;
do $$ begin
  assert (select count(*) from public.companies) = 1, 'membro excluiu empresa';
end $$;

-- 6. Membro não pode forjar autor de atividade nem apagar histórico
insert into public.activities (company_id, type, description, user_id)
  select id, 'note', 'teste', '00000000-0000-0000-0000-00000000000a' from public.companies;
delete from public.activities;
do $$ begin
  assert (select user_id from public.activities where type = 'note') = '00000000-0000-0000-0000-00000000000b', 'autor forjado';
  assert (select count(*) from public.activities) >= 3, 'membro apagou histórico';
end $$;

-- 7. Usuário inativo não vê nem escreve nada
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  assert (select count(*) from public.companies) = 0, 'inativo vê empresas';
  assert (select count(*) from public.contacts) = 0, 'inativo vê contatos';
  assert (select count(*) from public.pipeline_stages) = 0, 'inativo vê etapas';
end $$;
do $$ begin
  begin
    insert into public.companies (name) values ('Invasão');
    raise exception 'inativo inseriu';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 8. Anônimo (sem login) não vê nada
reset role;
set role anon;
do $$ begin
  begin
    perform count(*) from public.companies;
    raise exception 'anon leu';
  exception when insufficient_privilege then null;
  end;
end $$;

\ir functions_test.sql

-- 8a. Nenhum papel da API pode usar TRUNCATE (ignoraria o RLS)
do $$ begin
  assert not has_table_privilege('authenticated', 'public.companies', 'TRUNCATE'), 'authenticated tem TRUNCATE';
  assert not has_table_privilege('anon', 'public.companies', 'SELECT'), 'anon tem SELECT';
end $$;

-- 8b. Anônimo não executa funções internas nem de negócio
reset role;
set role anon;
do $$ begin
  begin
    perform public.create_lead('{"company": {"name": "Anon"}}'::jsonb);
    raise exception 'anon executou create_lead';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.is_admin();
    raise exception 'anon executou is_admin';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 9. Admin pode excluir (LGPD) e a exclusão cascateia
reset role;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
delete from public.companies;
do $$ begin
  assert (select count(*) from public.companies) = 0, 'admin não excluiu';
  assert (select count(*) from public.contacts) = 0, 'contatos não cascatearam';
end $$;
reset role;
select 'RLS: todos os testes passaram' as resultado;
