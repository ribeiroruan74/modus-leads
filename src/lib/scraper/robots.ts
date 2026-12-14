import "server-only";
import robotsParser from "robots-parser";
import { safeFetch, SCRAPER_USER_AGENT, type SafeFetchOptions } from "./safe-fetch";
import { BlockedUrlError } from "./url-guard";

export interface RobotsPolicy {
  isAllowed(url: string): boolean;
  crawlDelayMs: number;
  note: string | null;
}

const BOT_TOKEN = "ModusLeadsBot";
const FATAL_CODES = new Set(["dns", "private_dns", "private_ip", "internal_host", "protocol", "port", "credentials"]);

/**
 * RFC 9309: 4xx = sem restrições; 5xx ou falha de rede = tratar como tudo bloqueado.
 */
export async function loadRobots(origin: URL, fetchOpts: SafeFetchOptions = {}): Promise<RobotsPolicy> {
  const robotsUrl = new URL("/robots.txt", origin).toString();
  try {
    const res = await safeFetch(robotsUrl, { ...fetchOpts, accept: "text", maxBytes: 500_000, timeoutMs: 8000 });
    if (res.status >= 400 && res.status < 500) {
      return { isAllowed: () => true, crawlDelayMs: 0, note: null };
    }
    if (res.status >= 500) {
      return { isAllowed: () => false, crawlDelayMs: 0, note: "robots.txt indisponível (erro do servidor); análise interrompida por precaução." };
    }
    const robots = robotsParser(robotsUrl, res.body);
    const delay = Number(robots.getCrawlDelay(BOT_TOKEN) ?? robots.getCrawlDelay("*") ?? 0);
    return {
      isAllowed: (url) => robots.isAllowed(url, BOT_TOKEN) !== false && robots.isAllowed(url, SCRAPER_USER_AGENT) !== false,
      crawlDelayMs: Math.min(Math.max(delay, 0), 5) * 1000,
      note: null,
    };
  } catch (err) {
    if (err instanceof BlockedUrlError && FATAL_CODES.has(err.code)) throw err;
    return { isAllowed: () => false, crawlDelayMs: 0, note: "Não foi possível ler o robots.txt; análise interrompida por precaução." };
  }
}
