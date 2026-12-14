import "server-only";
import { isSocialHost, parseSocialUrl } from "@/lib/leads/normalize";
import { extractPage, type PageExtraction } from "./extract";
import { rankInternalLinks } from "./discover";
import { mergeContacts, mergeFields } from "./merge";
import { loadRobots } from "./robots";
import { safeFetch, type SafeFetchOptions } from "./safe-fetch";
import type { ExtractionResult, PageVisit, ProgressEvent, SkippedPage } from "./types";
import { emptyFields } from "./types";
import { BlockedUrlError, domainKey, normalizeInputUrl, sameSite } from "./url-guard";

export const MAX_PAGES_PER_IMPORT = 5;

export interface RunOptions {
  emit: (e: ProgressEvent) => void;
  fetchOptions?: SafeFetchOptions;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Fluxo completo de importação de uma URL pública.
 * Lança BlockedUrlError com mensagem amigável quando a análise não pode seguir.
 */
export async function analyzeCompanyUrl(rawUrl: string, opts: RunOptions): Promise<ExtractionResult> {
  const { emit } = opts;
  const now = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? defaultSleep;
  const fetchOpts = opts.fetchOptions ?? {};
  const fetchedAt = now().toISOString();
  const input = normalizeInputUrl(rawUrl, fetchOpts.testOverrides);

  emit({ type: "step", step: 1, status: "running" });

  // Redes sociais: só registra a fonte e pede complementação manual. Nada é coletado.
  if (isSocialHost(input.hostname)) {
    const social = parseSocialUrl(input.toString());
    emit({ type: "step", step: 1, status: "done", detail: "URL de rede social" });
    const result: ExtractionResult = {
      mode: "social",
      inputUrl: input.toString(),
      finalUrl: input.toString(),
      domain: domainKey(input),
      fetchedAt,
      pages: [],
      skipped: [{ url: input.toString(), reason: "Redes sociais não são analisadas automaticamente. Complete os dados manualmente." }],
      fields: emptyFields(),
      contacts: social
        ? [{ kind: social.kind, value: social.url, normalized: social.url.toLowerCase(), label: social.handle, isBusiness: true, confidence: "high", sourceUrl: input.toString(), snippet: "URL informada pelo usuário", collectedAt: fetchedAt }]
        : [],
      warnings: social ? [] : ["Esta URL de rede social não parece ser um perfil empresarial (ex.: perfil pessoal do LinkedIn). Nenhum dado foi registrado automaticamente."],
    };
    for (const s of [2, 3, 4, 5] as const) emit({ type: "step", step: s, status: "done", detail: "Não aplicável" });
    emit({ type: "result", result });
    return result;
  }

  let robots = await loadRobots(new URL(input.origin), fetchOpts);
  if (robots.note) throw new BlockedUrlError(robots.note, "robots_unavailable");
  if (!robots.isAllowed(input.toString())) {
    throw new BlockedUrlError("O robots.txt deste site não permite a análise automática desta página. Cadastre a empresa manualmente.", "robots_disallow");
  }

  const pages: PageVisit[] = [];
  const skipped: SkippedPage[] = [];
  const extractions: PageExtraction[] = [];
  const warnings: string[] = [];

  const home = await safeFetch(input, fetchOpts);
  const finalUrl = new URL(home.url);
  if (!sameSite(finalUrl, input)) {
    warnings.push(`O endereço redirecionou para outro domínio (${finalUrl.hostname}). Os dados abaixo são desse domínio.`);
    robots = await loadRobots(new URL(finalUrl.origin), fetchOpts);
    if (robots.note) throw new BlockedUrlError(robots.note, "robots_unavailable");
    if (!robots.isAllowed(finalUrl.toString())) {
      throw new BlockedUrlError("O site de destino do redirecionamento não permite análise automática.", "robots_disallow");
    }
  }
  if (home.status === 401 || home.status === 403) {
    throw new BlockedUrlError("O site exige autenticação ou bloqueia acessos automatizados. Cadastre a empresa manualmente.", "forbidden");
  }
  if (home.status >= 400) {
    throw new BlockedUrlError(`O site respondeu com erro ${home.status}.`, "http_error");
  }
  if (!home.body) {
    throw new BlockedUrlError("A página não retornou conteúdo HTML para análise.", "not_html");
  }
  emit({ type: "step", step: 1, status: "done", detail: finalUrl.hostname });

  emit({ type: "step", step: 2, status: "running" });
  const homeEx = extractPage(home.body, home.url, "home", fetchedAt);
  extractions.push(homeEx);
  pages.push({ url: home.url, status: home.status, title: homeEx.title, role: "home" });
  const candidates = rankInternalLinks(homeEx.internalLinks, home.url, MAX_PAGES_PER_IMPORT - 1);
  emit({ type: "step", step: 2, status: "done", detail: `${candidates.length} página(s) relevante(s) encontrada(s) nos links do site` });

  emit({ type: "step", step: 3, status: "running" });
  for (const link of candidates) {
    if (pages.length >= MAX_PAGES_PER_IMPORT) break;
    if (!robots.isAllowed(link.url)) {
      skipped.push({ url: link.url, reason: "Bloqueada pelo robots.txt" });
      continue;
    }
    await sleep(Math.max(robots.crawlDelayMs, 400));
    try {
      const res = await safeFetch(link.url, fetchOpts);
      if (!sameSite(new URL(res.url), finalUrl)) {
        skipped.push({ url: link.url, reason: "Redirecionou para fora do domínio" });
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        skipped.push({ url: link.url, reason: "Exige autenticação" });
        continue;
      }
      if (res.status >= 400 || !res.body) {
        skipped.push({ url: link.url, reason: `Resposta ${res.status}` });
        continue;
      }
      const ex = extractPage(res.body, res.url, link.role, fetchedAt);
      extractions.push(ex);
      pages.push({ url: res.url, status: res.status, title: ex.title, role: link.role });
    } catch (err) {
      skipped.push({ url: link.url, reason: err instanceof BlockedUrlError ? err.message : "Falha ao acessar" });
    }
  }
  emit({ type: "step", step: 3, status: "done", detail: `${pages.length} de até ${MAX_PAGES_PER_IMPORT} páginas analisadas` });

  emit({ type: "step", step: 4, status: "running" });
  const fields = mergeFields(extractions.map((e) => e.fields));
  const contactPage = pages.find((p) => p.role === "contact");
  const rawContacts = extractions.flatMap((e) => e.contacts);
  if (contactPage) {
    rawContacts.push({
      kind: "contact_page", value: contactPage.url, normalized: contactPage.url.toLowerCase(), label: "Página de contato",
      isBusiness: true, confidence: "high", sourceUrl: contactPage.url, snippet: contactPage.title, collectedAt: fetchedAt,
    });
  }
  const contacts = mergeContacts(rawContacts);
  emit({ type: "step", step: 4, status: "done", detail: `${contacts.length} canal(is) de contato encontrado(s)` });

  emit({ type: "step", step: 5, status: "running" });
  if (!fields.name.length) warnings.push("Nome da empresa não identificado com segurança. Preencha manualmente.");
  if (!contacts.some((c) => c.kind === "phone" || c.kind === "whatsapp" || c.kind === "email")) {
    warnings.push("Nenhum telefone ou e-mail publicado foi encontrado nas páginas analisadas.");
  }
  if (contacts.some((c) => !c.isBusiness)) {
    warnings.push("Alguns contatos podem ser pessoais. Eles vêm desmarcados e só devem ser salvos se forem canais da empresa.");
  }
  const result: ExtractionResult = {
    mode: "site",
    inputUrl: input.toString(),
    finalUrl: finalUrl.toString(),
    domain: domainKey(finalUrl),
    fetchedAt,
    pages,
    skipped,
    fields,
    contacts,
    warnings,
  };
  emit({ type: "step", step: 5, status: "done" });
  emit({ type: "result", result });
  return result;
}
