# MODUS.LEADS

Plataforma interna de inteligência comercial e gestão de leads da **Modus Solutions**.

```
COLAR URL → EXTRAIR DADOS → ANALISAR EMPRESA → REVISAR → CADASTRAR → ACOMPANHAR → VENDER
```

Aplicação independente do site institucional. Uso interno, com autenticação obrigatória.

---

## Status das fases

| Fase | Item | Status |
|---|---|---|
| **1. MVP operacional** | Autenticação (Supabase Auth + ativação por admin) | ✅ |
| | Dashboard com indicadores e gráficos sobre dados reais | ✅ |
| | Importação por URL (Smart Scraper com streaming das etapas) | ✅ |
| | Extração de dados públicos com evidência, fonte, data e confiança | ✅ |
| | Revisão, cadastro e tratamento de duplicidade (atualizar ou cancelar) | ✅ |
| | Cadastro manual | ✅ |
| | CRM Kanban (arrastar e soltar, filtros, busca, ordenação) | ✅ |
| | Ficha completa do lead | ✅ |
| | Histórico automático e atividades/tarefas (pendentes e atrasadas) | ✅ |
| | Busca global e filtros | ✅ |
| | Exportação CSV (com proteção contra fórmulas) | ✅ |
| **2. Inteligência** | Claude API, análise, oportunidades, mensagens, score | ⏳ Estrutura pronta (tabela `lead_analyses`, variável `ANTHROPIC_API_KEY`). Sem chave, a função aparece como indisponível. Nenhuma resposta simulada. |
| **3. Comercial** | Propostas, PDF, catálogo de serviços | ⏳ Tabelas prontas (`proposals`, `proposal_items`, `service_catalog`). Catálogo começa vazio, sem preços presumidos. |
| 12. | Importação de CSV | ⏳ Próxima entrega (exportação já pronta) |

---

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, RLS) · Lucide · dnd-kit · Cheerio · Undici · Zod · Vitest.

## Arquitetura

```
src/
  app/
    (app)/                 Rotas autenticadas (layout exige membro ativo)
      page.tsx             Overview / dashboard
      importar/            Smart Scraper: entrada, etapas, revisão, duplicidade
      leads/               Lista, cadastro manual (novo/) e ficha ([id]/)
      pipeline/            Kanban
      atividades/          Tarefas pendentes/atrasadas e registro
      propostas/           Estrutura da Fase 3
      configuracoes/       Equipe, integrações, política do scraper, retenção LGPD
    api/import/analyze/    POST, streaming NDJSON das 5 etapas (somente servidor)
    api/leads/export/      GET, CSV
    login/ setup/ aguardando-acesso/
  lib/
    scraper/               Serviços de extração (sem dependência de UI)
      url-guard.ts         Validação de URL e bloqueio de redes internas (SSRF)
      safe-fetch.ts        GET seguro: DNS validado na conexão, redirects revalidados, limites
      robots.ts            robots.txt (RFC 9309)
      discover.ts          Escolha das páginas a partir dos links reais do site
      extract.ts           Extração pura (HTML → campos com evidência)
      merge.ts             Consolidação e deduplicação das evidências
      index.ts             Orquestração do fluxo
    leads/                 Regras comerciais: normalização, validação (Zod), duplicidade, filtros
    actions/               Server Actions (todas via usuário logado + RLS)
    supabase/              Clientes SSR
  components/              UI (design system Modus), gráficos, formulários de lead
supabase/
  migrations/              Schema, RLS, triggers, funções
  tests/                   Testes SQL de RLS e funções
tests/                     Vitest: scraper, SSRF, normalização, integração
```

**Princípios**

- Nenhuma chave de API no frontend. A aplicação **não usa a service role key**: todo acesso ao banco passa pelo usuário logado e pelas políticas RLS.
- Cadastro e atualização de lead são transacionais (`create_lead`, `merge_lead`), então nunca fica empresa sem contatos ou fontes por falha no meio do caminho.
- Histórico gerado por triggers no banco: criação, importação, mudança de etapa e alteração de campos ficam registradas com autor, mesmo que a alteração venha de outra tela.

---

## Instalação

Requisitos: Node 20+ e um projeto Supabase.

```bash
npm install
cp .env.example .env.local   # preencha as variáveis
```

### 1. Banco de dados

Aplique as migrations em ordem, por um destes caminhos:

- **Supabase CLI:** `supabase link --project-ref <ref>` e depois `supabase db push`
- **SQL Editor:** rode, em ordem, os três arquivos de `supabase/migrations/` (`..._init.sql`, `..._functions.sql`, `..._harden_function_grants.sql`)

### 2. Autenticação

No painel do Supabase:

1. **Authentication > Providers > Email:** mantenha e-mail/senha habilitado.
2. **Authentication > Sign In / Providers:** desative **Allow new users to sign up**. Usuários entram só por convite.
3. **Authentication > Users > Invite user:** convide os e-mails da equipe.

Todo novo usuário nasce **inativo**. Ative o primeiro administrador pelo SQL Editor:

```sql
update public.profiles set active = true, role = 'admin' where email = 'seu.email@modussolutions.com.br';
```

Os demais são ativados pelo admin em **Configurações > Equipe**.

### 3. Variáveis de ambiente

Veja `.env.example`. Resumo:

| Variável | Obrigatória | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | sim | URL do projeto |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sim | Chave publicável (a proteção vem da RLS) |
| `ANTHROPIC_API_KEY` | Fase 2 | Análise de oportunidades. Somente servidor |
| `ANTHROPIC_MODEL` | não | Modelo da análise |
| `SCRAPER_USER_AGENT` | não | Identificação honesta do robô |
| `SCRAPER_LIMIT_PER_10MIN` / `SCRAPER_LIMIT_PER_DAY` | não | Limite de importações por usuário (padrão 10 e 100) |

> As variáveis `NEXT_PUBLIC_*` são incorporadas no **build**. Configure-as no provedor de deploy antes de gerar o build.

Sem Supabase configurado, a aplicação mostra a tela `/setup` em vez de simular dados.

### 4. Rodar

```bash
npm run dev       # http://localhost:3000
```

---

## Smart Scraper: como funciona

1. **Valida a URL:** só `http`/`https`, portas 80/443, sem credenciais na URL.
2. **Redes sociais** (Instagram, LinkedIn, Facebook, TikTok, X, YouTube): não são acessadas. A URL é registrada como fonte (se for perfil empresarial) e o resto é complementado manualmente. Perfis pessoais do LinkedIn (`/in/`) são ignorados.
3. **robots.txt:** respeitado para o bot `ModusLeadsBot` e para `*`. Se estiver indisponível (5xx ou falha), a análise para por precaução.
4. **Página inicial**, depois **até 4 páginas internas** escolhidas entre os links realmente encontrados (contato, sobre, serviços). Nenhum caminho é presumido. Total máximo: 5 páginas.
5. **Extração** por página: JSON-LD (schema.org), metadados, links `tel:`, `mailto:`, WhatsApp, redes, formulários, texto visível e CEP.
6. Cada valor guarda **valor, página de origem, trecho de evidência, data e confiança** (alta/média/baixa).

**Regras de qualidade**

- Nada é inventado: campo não encontrado fica vazio.
- Telefone precisa de DDD válido; CNPJ, datas e protocolos não viram telefone.
- Celular sem contexto de atendimento, ou perto de nome de pessoa ("Dra.", "responsável"), vem como **possivelmente pessoal**, desmarcado, e só pode ser salvo se o usuário confirmar que é canal da empresa.
- E-mails do tipo `nome.sobrenome@` vêm desmarcados pelo mesmo motivo.
- Segmento extraído do site é só uma sugestão: o usuário escolhe.

**Segurança (SSRF e abuso)**

- Bloqueio de localhost, redes privadas, link-local, CGNAT, multicast, IPv6 ULA, IPv4 mapeado em IPv6, NAT64/6to4 e endpoints de metadados de nuvem (`169.254.169.254`, `metadata.google.internal`).
- **DNS validado dentro da conexão** (lookup customizado do Undici): fecha a janela de DNS rebinding entre validar e conectar.
- Redirecionamentos seguidos manualmente e **revalidados um a um** (máximo 5).
- Timeout total, limite de 2 MB por resposta, só conteúdo textual.
- HTML é analisado como texto (Cheerio); nenhum script da página é executado. Tudo é sanitizado e o React escapa a saída.
- Limite por usuário persistido no banco (`scrape_runs`), com auditoria de cada execução.
- Rota de análise só aceita requisições da própria origem e de membros ativos.

---

## LGPD e governança

- **Finalidade:** prospecção comercial B2B da Modus. Coleta mínima: dados empresariais publicados.
- **Fonte e data** de cada informação ficam registradas (`lead_sources`, `field_evidence`, colunas em `contacts`).
- **Correção:** qualquer campo e contato é editável; alterações entram no histórico.
- **Exclusão:** membros excluem contatos individuais; administradores excluem a empresa inteira (em cascata).
- **Não contatar:** por contato ou por empresa. Botões de WhatsApp/e-mail/ligar somem e o CSV omite esses contatos.
- **Retenção:** cada lead tem data de revisão (12 meses). Os vencidos aparecem em Configurações para manter ou excluir.
- **Acesso:** RLS em todas as tabelas; usuários inativos e anônimos não leem nada. Histórico de atividades não pode ser apagado nem forjado por membros.
- Disponibilidade pública não é tratada como autorização irrestrita: só se salva o que o usuário revisou e confirmou.

---

## Testes e validação

```bash
npm run typecheck
npm run lint
npm run test          # Vitest
npm run test:db       # migrations + RLS em Postgres local (PGHOST/PGPORT/PGUSER)
npm run build
npm run check         # typecheck + lint + test + build
```

Cobertura atual:

- **111 testes Vitest:** bloqueio SSRF (mais de 40 casos de URL e IP, incluindo formatos decimal/hex/octal e IPv6), redirecionamento para metadados/localhost/`file://`, DNS rebinding, limites de tamanho/tempo/redirect, robots.txt (geral e específico do bot), limite de 5 páginas, redes sociais, extração sobre fixtures realistas (JSON-LD, WhatsApp, e-mail protegido, CNPJ não confundido com telefone, contato pessoal identificado), normalização e duplicidade.
- **Testes SQL** (`supabase/tests`): histórico automático, autoria, duplicidade por domínio/telefone/e-mail, índice único, membro não se promove nem exclui empresa, inativo e anônimo sem acesso, exclusão em cascata pelo admin, `create_lead` atômico, `merge_lead` sem sobrescrita silenciosa, métricas do dashboard.

**Pendente de validação com projeto Supabase real:** fluxo autenticado ponta a ponta no navegador (login, importação real, Kanban persistindo). A lógica de banco foi testada em Postgres 16 com um stub do esquema `auth`, e as telas foram conferidas visualmente; o teste integrado com o Supabase Auth acontece no preview.

---

## Git e publicação

- Desenvolvimento na branch `feat/fase-1-mvp`. Nada vai para produção sem aprovação.
- **Preview (Vercel):** importe o repositório, defina as variáveis de ambiente para o ambiente *Preview* e use os deploys de branch. Mantenha a proteção de deploy (Vercel Authentication) ligada para que o preview não fique público.
- Nunca faça commit de `.env.local` nem de dados de leads.
