import { z } from "zod";
import { memberOrError } from "@/lib/auth";
import { scraperLimits } from "@/lib/env";
import { analyzeCompanyUrl } from "@/lib/scraper";
import type { ProgressEvent } from "@/lib/scraper/types";
import { BlockedUrlError, domainKey, normalizeInputUrl } from "@/lib/scraper/url-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({ url: z.string().min(1).max(2048) });

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  // Proteção básica contra CSRF: só aceita chamadas da própria origem.
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return json(403, { error: "Origem não permitida" });

  const s = await memberOrError();
  if ("error" in s) return json(401, { error: s.error });

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return json(400, { error: "Informe uma URL válida." });
  }

  let input: URL;
  try {
    input = normalizeInputUrl(body.url);
  } catch (e) {
    return json(400, { error: e instanceof BlockedUrlError ? e.message : "URL inválida.", code: e instanceof BlockedUrlError ? e.code : "invalid" });
  }

  // Limite por usuário (persistido em scrape_runs, vale entre instâncias).
  const limits = scraperLimits();
  const since10 = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const since24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ count: c10 }, { count: c24 }] = await Promise.all([
    s.supabase.from("scrape_runs").select("id", { count: "exact", head: true }).eq("user_id", s.user.id).gte("created_at", since10),
    s.supabase.from("scrape_runs").select("id", { count: "exact", head: true }).eq("user_id", s.user.id).gte("created_at", since24),
  ]);
  if ((c10 ?? 0) >= limits.per10min || (c24 ?? 0) >= limits.perDay) {
    return json(429, { error: "Limite de importações atingido. Aguarde alguns minutos e tente de novo.", code: "rate_limited" });
  }

  const { data: run, error: runErr } = await s.supabase
    .from("scrape_runs")
    .insert({ user_id: s.user.id, url: input.toString(), domain: domainKey(input) })
    .select("id")
    .single();
  if (runErr || !run) return json(500, { error: "Não foi possível registrar a importação." });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* cliente desconectou */
        }
      };
      try {
        const result = await analyzeCompanyUrl(input.toString(), { emit: send });
        await s.supabase.from("scrape_runs").update({ status: "done", pages_fetched: result.pages.length }).eq("id", run.id);
      } catch (err) {
        const blocked = err instanceof BlockedUrlError;
        const message = blocked ? err.message : "Falha inesperada ao analisar o site.";
        const code = blocked ? err.code : "internal";
        if (!blocked) console.error("[import] erro inesperado", err);
        send({ type: "error", message, code });
        await s.supabase
          .from("scrape_runs")
          .update({ status: blocked && /robots|forbidden|private|internal/.test(code) ? "blocked" : "error", error: `${code}: ${message}`.slice(0, 500) })
          .eq("id", run.id);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
