/** Normalização compartilhada entre scraper, formulários, CSV e checagem de duplicidade. */

const VALID_DDD = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48,
  49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69, 71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export interface NormalizedPhone {
  /** Somente dígitos, com DDI 55 para números brasileiros (ex.: 5581999998888) ou 0800xxxxxxx. */
  normalized: string;
  display: string;
  type: "mobile" | "landline" | "tollfree" | "international";
}

export function normalizePhone(raw: string): NormalizedPhone | null {
  if (!raw) return null;
  const hasPlus = raw.trim().startsWith("+");
  let d = raw.replace(/\D/g, "");
  if (!d) return null;

  if (/^0?[38]00\d{7}$/.test(d)) {
    const n = d.startsWith("0") ? d : `0${d}`;
    return { normalized: n, display: `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`, type: "tollfree" };
  }

  if (hasPlus && !d.startsWith("55")) {
    if (d.length < 8 || d.length > 15) return null;
    return { normalized: d, display: `+${d}`, type: "international" };
  }

  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  else if (d.startsWith("0") && (d.length === 11 || d.length === 12)) d = d.slice(1);
  // Prefixo de operadora (0 + 2 dígitos + DDD): 0 21 81 99999 8888
  else if (d.startsWith("0") && (d.length === 13 || d.length === 14)) d = d.slice(3);

  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (!VALID_DDD.has(ddd)) return null;
  const local = d.slice(2);
  if (local.length === 9 && local[0] !== "9") return null;
  if (local.length === 8 && !/^[2-5]/.test(local)) return null;
  if (/^(\d)\1+$/.test(local)) return null;

  const type = local.length === 9 ? "mobile" : "landline";
  const display =
    local.length === 9
      ? `(${d.slice(0, 2)}) ${local.slice(0, 5)}-${local.slice(5)}`
      : `(${d.slice(0, 2)}) ${local.slice(0, 4)}-${local.slice(4)}`;
  return { normalized: `55${d}`, display, type };
}

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/i;
const ASSET_EXT = /\.(png|jpe?g|gif|webp|svg|avif|css|js|ico)$/i;

export function normalizeEmail(raw: string): string | null {
  if (!raw) return null;
  const e = raw.trim().replace(/^mailto:/i, "").split("?")[0].trim().toLowerCase();
  if (e.length > 254 || !EMAIL_RE.test(e) || ASSET_EXT.test(e)) return null;
  if (/@(example|exemplo|seudominio|seusite|suaempresa|dominio|domain|email|teste|test)\.(com|com\.br|org|net)$/.test(e)) return null;
  if (/^(nome|seu|seunome|seuemail|your|youremail|email|user|usuario|fulano)@/.test(e)) return null;
  return e;
}

const FREE_PROVIDERS = new Set([
  "gmail.com", "hotmail.com", "outlook.com", "live.com", "yahoo.com", "yahoo.com.br", "icloud.com",
  "bol.com.br", "uol.com.br", "terra.com.br", "ig.com.br", "msn.com", "protonmail.com", "proton.me",
]);

const ROLE_LOCALS =
  /^(contato|contact|comercial|vendas|venda|sales|negocios|orcamento|orcamentos|atendimento|sac|faleconosco|fale|suporte|support|info|informacoes|ola|oi|hello|hi|adm|administrativo|admin|financeiro|marketing|rh|recepcao|reservas|agendamento|pedidos|loja|ouvidoria|parcerias|imprensa|geral|secretaria|clinica|escritorio|juridico|compras|cobranca|diretoria|eventos|delivery)\d*$/;

export interface EmailClass {
  label: string;
  /** false para e-mails que parecem de uma pessoa específica (ex.: joao.silva@). */
  isBusiness: boolean;
  freeProvider: boolean;
}

export function classifyEmail(email: string): EmailClass {
  const [local, domain] = email.split("@");
  const freeProvider = FREE_PROVIDERS.has(domain);
  if (/^(comercial|vendas|venda|sales|negocios|orcamentos?|parcerias)\d*$/.test(local)) {
    return { label: "Comercial", isBusiness: true, freeProvider };
  }
  if (ROLE_LOCALS.test(local)) return { label: "Atendimento", isBusiness: true, freeProvider };
  // Em provedor gratuito, um e-mail publicado no site da empresa costuma ser o canal dela.
  if (freeProvider) return { label: "Provedor gratuito", isBusiness: true, freeProvider };
  return { label: "Possivelmente pessoal", isBusiness: false, freeProvider };
}

export type SocialKind = "instagram" | "linkedin" | "facebook" | "youtube" | "tiktok" | "x";

export interface SocialProfile {
  kind: SocialKind;
  url: string;
  handle: string;
}

/**
 * Reconhece links de perfis empresariais. Perfis pessoais do LinkedIn (/in/) e links de compartilhamento
 * são ignorados de propósito.
 */
export function parseSocialUrl(raw: string): SocialProfile | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|br\.|pt-br\.|web\.)/, "");
  const parts = u.pathname.split("/").filter(Boolean);
  const first = (parts[0] || "").toLowerCase();

  if (host === "instagram.com") {
    if (!first || ["p", "reel", "reels", "explore", "stories", "accounts", "tv", "share"].includes(first)) return null;
    if (!/^[a-z0-9._]{1,30}$/i.test(parts[0])) return null;
    return { kind: "instagram", url: `https://www.instagram.com/${parts[0]}/`, handle: `@${parts[0]}` };
  }
  if (host === "linkedin.com") {
    if ((first === "company" || first === "school" || first === "showcase") && parts[1]) {
      return { kind: "linkedin", url: `https://www.linkedin.com/${first}/${parts[1]}/`, handle: parts[1] };
    }
    return null;
  }
  if (host === "facebook.com" || host === "fb.com") {
    if (!first || ["sharer", "sharer.php", "share", "dialog", "plugins", "tr", "login", "watch", "groups", "events"].includes(first)) return null;
    if (first === "profile.php") {
      const id = u.searchParams.get("id");
      return id ? { kind: "facebook", url: `https://www.facebook.com/profile.php?id=${id}`, handle: id } : null;
    }
    if (first === "pages" && parts[1]) {
      const path = parts.slice(0, 3).join("/");
      return { kind: "facebook", url: `https://www.facebook.com/${path}`, handle: parts[1] };
    }
    return { kind: "facebook", url: `https://www.facebook.com/${parts[0]}`, handle: parts[0] };
  }
  if (host === "youtube.com") {
    if (first.startsWith("@")) return { kind: "youtube", url: `https://www.youtube.com/${parts[0]}`, handle: parts[0] };
    if ((first === "channel" || first === "c" || first === "user") && parts[1]) {
      return { kind: "youtube", url: `https://www.youtube.com/${first}/${parts[1]}`, handle: parts[1] };
    }
    return null;
  }
  if (host === "tiktok.com") {
    if (first.startsWith("@")) return { kind: "tiktok", url: `https://www.tiktok.com/${parts[0]}`, handle: parts[0] };
    return null;
  }
  if (host === "x.com" || host === "twitter.com") {
    if (!first || ["intent", "share", "home", "i", "search", "hashtag"].includes(first)) return null;
    if (!/^[a-z0-9_]{1,15}$/i.test(parts[0])) return null;
    return { kind: "x", url: `https://x.com/${parts[0]}`, handle: `@${parts[0]}` };
  }
  return null;
}

const SOCIAL_HOSTS = /(^|\.)(instagram\.com|linkedin\.com|facebook\.com|fb\.com|tiktok\.com|x\.com|twitter\.com|youtube\.com|threads\.net)$/i;

export function isSocialHost(hostname: string): boolean {
  return SOCIAL_HOSTS.test(hostname);
}

/** Extrai o telefone de links wa.me / api.whatsapp.com. */
export function whatsappNumberFromUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host === "wa.me") return u.pathname.replace(/\D/g, "") || null;
    if (/(^|\.)whatsapp\.com$/.test(host)) return (u.searchParams.get("phone") || "").replace(/\D/g, "") || null;
  } catch {
    if (/^whatsapp:/i.test(raw)) {
      const m = /phone=(\+?\d+)/.exec(raw);
      return m ? m[1].replace(/\D/g, "") : null;
    }
  }
  return null;
}

/** Remove caracteres de controle e limita o tamanho. Saída sempre texto puro. */
export function cleanText(raw: string | null | undefined, max = 500): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function normalizeDomainInput(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//.test(t) ? t : `https://${t}`);
    const h = u.hostname.replace(/\.$/, "");
    if (!h.includes(".")) return null;
    return h.startsWith("www.") ? h.slice(4) : h;
  } catch {
    return null;
  }
}

export const BR_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ",
  "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;
