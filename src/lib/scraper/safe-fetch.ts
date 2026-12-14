import "server-only";
import dns from "node:dns";
import type { LookupAddress } from "node:dns";
import { Agent, fetch as undiciFetch } from "undici";
import { assertUrlAllowed, BlockedUrlError, isBlockedIp, type GuardTestOverrides } from "./url-guard";

export const SCRAPER_USER_AGENT =
  process.env.SCRAPER_USER_AGENT?.trim() || "ModusLeadsBot/1.0 (+uso comercial interno; respeita robots.txt)";

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  accept?: "html" | "text";
  /**
   * SOMENTE para testes automatizados: libera hosts específicos do servidor de fixture.
   * Todo o resto continua bloqueado. Nunca é lido de variável de ambiente.
   */
  testOverrides?: GuardTestOverrides;
}

export interface SafeResponse {
  url: string;
  status: number;
  contentType: string;
  body: string;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * Resolve DNS e valida CADA endereço retornado no momento da conexão.
 * Como a validação acontece dentro do connect, não há janela para DNS rebinding
 * entre "validar" e "conectar".
 */
function guardedLookup(allowHosts: Set<string>) {
  return (hostname: string, options: dns.LookupOptions, cb: LookupCb) => {
    dns.lookup(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
      if (err) return cb(err, "", 4);
      const list = addresses as LookupAddress[];
      if (!list.length) return cb(new Error("DNS sem resposta") as NodeJS.ErrnoException, "", 4);
      if (!allowHosts.has(hostname)) {
        const bad = list.find((a) => isBlockedIp(a.address));
        if (bad) {
          const e = new BlockedUrlError(`O domínio ${hostname} aponta para uma rede interna.`, "private_dns");
          return cb(e as unknown as NodeJS.ErrnoException, "", 4);
        }
      }
      if (options.all) return cb(null, list);
      cb(null, list[0].address, list[0].family);
    });
  };
}

const agents = new Map<string, Agent>();
function agentFor(test?: GuardTestOverrides): Agent {
  const key = test ? test.allowHosts.join(",") : "";
  let a = agents.get(key);
  if (!a) {
    a = new Agent({
      connect: { lookup: guardedLookup(new Set(test?.allowHosts ?? [])) as never, timeout: 8000 },
      maxRedirections: 0,
      bodyTimeout: 10000,
      headersTimeout: 10000,
    } as ConstructorParameters<typeof Agent>[0]);
    agents.set(key, a);
  }
  return a;
}

function charsetFrom(contentType: string, head: Uint8Array): string {
  const fromHeader = /charset=([\w-]+)/i.exec(contentType)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const sniff = new TextDecoder("latin1").decode(head.slice(0, 2048));
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1];
  return (fromMeta || "utf-8").toLowerCase();
}

function decode(bytes: Uint8Array, contentType: string): string {
  const cs = charsetFrom(contentType, bytes);
  try {
    return new TextDecoder(cs).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/**
 * GET seguro: só http/https, portas padrão, sem rede interna, redirecionamentos revalidados um a um,
 * timeout total, limite de bytes e apenas conteúdo textual. Nada é executado: o corpo volta como texto.
 */
export async function safeFetch(rawUrl: string | URL, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const timeoutMs = opts.timeoutMs ?? 12000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 5;
  const test = opts.testOverrides;
  const accept =
    opts.accept === "text" ? "text/plain,*/*;q=0.5" : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let current = new URL(rawUrl.toString());

  try {
    for (let hop = 0; hop <= maxRedirects; hop++) {
      assertUrlAllowed(current, test);

      const res = await undiciFetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        dispatcher: agentFor(test),
        headers: {
          "user-agent": SCRAPER_USER_AGENT,
          accept,
          "accept-language": "pt-BR,pt;q=0.9,en;q=0.5",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel().catch(() => {});
        if (!loc) throw new BlockedUrlError("Redirecionamento sem destino.", "bad_redirect");
        current = new URL(loc, current);
        continue;
      }

      const contentType = res.headers.get("content-type") || "";
      const textual = /text\/html|application\/xhtml|text\/plain/i.test(contentType) || contentType === "";
      if (!textual) {
        await res.body?.cancel().catch(() => {});
        return { url: current.toString(), status: res.status, contentType, body: "" };
      }

      const declared = Number(res.headers.get("content-length") || 0);
      if (declared > maxBytes) {
        await res.body?.cancel().catch(() => {});
        throw new BlockedUrlError("A página é grande demais para análise.", "too_large");
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      if (res.body) {
        for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
          total += chunk.byteLength;
          if (total > maxBytes) {
            controller.abort();
            throw new BlockedUrlError("A página é grande demais para análise.", "too_large");
          }
          chunks.push(chunk);
        }
      }
      const bytes = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) {
        bytes.set(c, off);
        off += c.byteLength;
      }
      return { url: current.toString(), status: res.status, contentType, body: decode(bytes, contentType) };
    }
    throw new BlockedUrlError("Redirecionamentos demais.", "too_many_redirects");
  } catch (err) {
    if (err instanceof BlockedUrlError) throw err;
    const cause = (err as { cause?: unknown })?.cause;
    if (cause instanceof BlockedUrlError) throw cause;
    if (controller.signal.aborted) throw new BlockedUrlError("O site demorou demais para responder.", "timeout");
    const code = (cause as { code?: string })?.code || (err as { code?: string })?.code;
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
      throw new BlockedUrlError("Domínio não encontrado. Confira o endereço.", "dns");
    }
    throw new BlockedUrlError("Não foi possível acessar o site.", "network");
  } finally {
    clearTimeout(timer);
  }
}
