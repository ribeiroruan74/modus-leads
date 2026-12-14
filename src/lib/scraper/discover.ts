import type { PageVisit } from "./types";
import type { InternalLink } from "./extract";

const RULES: { role: PageVisit["role"]; weight: number; re: RegExp }[] = [
  { role: "contact", weight: 100, re: /(contato|contact|fale-?conosco|faleconosco|atendimento|onde-?estamos|localiza(c|ç)(a|ã)o|endereco|endereço)/i },
  { role: "about", weight: 80, re: /(sobre|about|quem-?somos|a-?empresa|empresa|institucional|nossa-?historia|historia)/i },
  { role: "services", weight: 70, re: /(servi(c|ç)os|services|solu(c|ç)(o|õ)es|solutions|produtos|products|o-?que-?fazemos|especialidades|cardapio|cardápio|tratamentos|areas-?de-?atuacao)/i },
];

const NOISE = /(login|entrar|signin|sign-in|cadastro|register|carrinho|cart|checkout|minha-?conta|account|wp-admin|admin|politica|privacidade|privacy|termos|terms|cookies|feed|tag\/|categoria\/|category\/|author\/|page\/\d|\?s=|blog\/.+)/i;

export interface RankedLink {
  url: string;
  role: PageVisit["role"];
  score: number;
}

/**
 * Escolhe as páginas internas mais relevantes ENTRE OS LINKS REALMENTE ENCONTRADOS.
 * Nenhum caminho é presumido.
 */
export function rankInternalLinks(links: InternalLink[], homeUrl: string, limit: number): RankedLink[] {
  const home = new URL(homeUrl);
  const homeKey = home.origin + home.pathname.replace(/\/$/, "");
  const best = new Map<string, RankedLink>();

  for (const link of links) {
    let u: URL;
    try {
      u = new URL(link.url);
    } catch {
      continue;
    }
    const key = u.origin + u.pathname.replace(/\/$/, "");
    if (key === homeKey || u.pathname === "/" || NOISE.test(u.pathname + u.search)) continue;
    const haystackPath = decodeURIComponent(u.pathname).toLowerCase();
    const haystackText = link.text.toLowerCase();
    let pick: RankedLink | null = null;
    for (const rule of RULES) {
      const inPath = rule.re.test(haystackPath);
      const inText = rule.re.test(haystackText);
      if (!inPath && !inText) continue;
      const depth = u.pathname.split("/").filter(Boolean).length;
      const score = rule.weight + (inPath ? 15 : 0) + (inText ? 10 : 0) - depth * 5 - (u.search ? 10 : 0);
      if (!pick || score > pick.score) pick = { url: u.origin + u.pathname + u.search, role: rule.role, score };
    }
    if (!pick) continue;
    const prev = best.get(key);
    if (!prev || pick.score > prev.score) best.set(key, pick);
  }

  const sorted = [...best.values()].sort((a, b) => b.score - a.score);
  // Garante diversidade: primeiro o melhor de cada papel, depois o restante por pontuação.
  const out: RankedLink[] = [];
  for (const role of ["contact", "about", "services"] as const) {
    const top = sorted.find((l) => l.role === role);
    if (top) out.push(top);
  }
  for (const l of sorted) {
    if (out.length >= limit) break;
    if (!out.includes(l)) out.push(l);
  }
  return out.slice(0, limit);
}
