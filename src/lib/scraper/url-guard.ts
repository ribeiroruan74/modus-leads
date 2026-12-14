import ipaddr from "ipaddr.js";

export class BlockedUrlError extends Error {
  code: string;
  constructor(message: string, code = "blocked_url") {
    super(message);
    this.name = "BlockedUrlError";
    this.code = code;
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "instance-data.ec2.internal",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home.arpa", ".corp"];

const ALLOWED_PORTS = new Set(["", "80", "443"]);

/**
 * Verdadeiro quando o IP NÃO é um endereço público roteável.
 * Cobre loopback, redes privadas, link-local (inclui 169.254.169.254 de metadados de nuvem),
 * CGNAT, multicast, reservados, IPv6 ULA e IPv4 mapeado em IPv6.
 */
export function isBlockedIp(address: string): boolean {
  if (!ipaddr.isValid(address)) return true;
  let parsed = ipaddr.parse(address);
  if (parsed.kind() === "ipv6") {
    const v6 = parsed as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) parsed = v6.toIPv4Address();
  }
  const range = parsed.range();
  if (parsed.kind() === "ipv4") return range !== "unicast";
  // IPv6: só unicast global. 'unicast' no ipaddr.js para v6 é o espaço global.
  if (range !== "unicast") return true;
  // Bloqueia também NAT64/6to4/Teredo que podem embutir endereços internos.
  const s = parsed.toNormalizedString();
  if (s.startsWith("64:ff9b:") || s.startsWith("2002:") || s.startsWith("2001:0:")) return true;
  return false;
}

/** Normaliza e valida a URL digitada. Não faz rede. */
export function normalizeInputUrl(raw: string, test?: GuardTestOverrides): URL {
  const trimmed = raw.trim();
  if (!trimmed) throw new BlockedUrlError("Informe uma URL.", "empty");
  if (trimmed.length > 2048) throw new BlockedUrlError("URL muito longa.", "too_long");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new BlockedUrlError("URL inválida.", "invalid");
  }
  assertUrlAllowed(url, test);
  url.hash = "";
  return url;
}

/** Regras estáticas da URL (protocolo, credenciais, porta, host). Chamada em cada redirecionamento. */
export interface GuardTestOverrides {
  /** Hosts liberados SOMENTE em testes (ex.: "127.0.0.1" do servidor de fixture). */
  allowHosts: string[];
  allowAnyPort?: boolean;
}

export function assertUrlAllowed(url: URL, test?: GuardTestOverrides): void {
  if (test && test.allowHosts.includes(url.hostname) && (url.protocol === "http:" || url.protocol === "https:")) return;
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError("Somente endereços http e https são aceitos.", "protocol");
  }
  if (url.username || url.password) {
    throw new BlockedUrlError("URLs com credenciais não são aceitas.", "credentials");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new BlockedUrlError("Somente as portas padrão 80 e 443 são aceitas.", "port");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) throw new BlockedUrlError("URL sem domínio.", "invalid");
  const bare = host.startsWith("[") ? host.slice(1, -1) : host;
  if (ipaddr.isValid(bare)) {
    if (isBlockedIp(bare)) throw new BlockedUrlError("Endereço de rede interna bloqueado.", "private_ip");
    return;
  }
  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new BlockedUrlError("Domínio interno bloqueado.", "internal_host");
  }
  if (!host.includes(".")) {
    throw new BlockedUrlError("Informe um domínio completo, como empresa.com.br.", "no_tld");
  }
}

/** Domínio sem "www." usado como chave de duplicidade. */
export function domainKey(url: URL | string): string {
  const host = (typeof url === "string" ? new URL(url) : url).hostname.toLowerCase().replace(/\.$/, "");
  return host.startsWith("www.") ? host.slice(4) : host;
}

export function sameSite(a: URL, b: URL): boolean {
  return domainKey(a) === domainKey(b);
}
