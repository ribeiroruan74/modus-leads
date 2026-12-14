import http from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeCompanyUrl } from "@/lib/scraper";
import { safeFetch } from "@/lib/scraper/safe-fetch";
import type { ProgressEvent } from "@/lib/scraper/types";
import { BlockedUrlError } from "@/lib/scraper/url-guard";

const fx = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");
let robotsTxt = "User-agent: *\nAllow: /\n";
const hits: string[] = [];

const server = http.createServer((req, res) => {
  const url = req.url || "/";
  hits.push(url);
  const html = (body: string, status = 200) => {
    res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
    res.end(body);
  };
  if (url === "/robots.txt") return void (res.writeHead(200, { "content-type": "text/plain" }), res.end(robotsTxt));
  if (url === "/") return html(fx("home.html"));
  if (url === "/fale-conosco") return html(fx("contato.html"));
  if (url === "/sobre-nos") return html(fx("sobre.html"));
  if (url === "/tratamentos") return html(fx("tratamentos.html"));
  if (url === "/redir-metadata") return void (res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }), res.end());
  if (url === "/redir-localhost") return void (res.writeHead(301, { location: "http://localhost/admin" }), res.end());
  if (url === "/redir-file") return void (res.writeHead(302, { location: "file:///etc/passwd" }), res.end());
  if (url === "/loop") return void (res.writeHead(302, { location: "/loop" }), res.end());
  if (url === "/grande") return html("<p>" + "a".repeat(3_000_000) + "</p>");
  if (url === "/lento") return void setTimeout(() => html("ok"), 3000);
  if (url === "/imagem") return void (res.writeHead(200, { "content-type": "image/png" }), res.end(Buffer.alloc(10)));
  if (url === "/muitos-links") {
    const links = Array.from({ length: 30 }, (_, i) => `<a href="/contato-${i}">Contato ${i}</a>`).join("");
    return html(`<html><head><title>Muitos</title></head><body>${links}</body></html>`);
  }
  if (url.startsWith("/contato-")) return html("<html><body><p>Telefone: (81) 3333-4444</p></body></html>");
  html("not found", 404);
});

let base = "";
const test = () => ({ testOverrides: { allowHosts: ["127.0.0.1"] } });
const noSleep = async () => {};

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe("analyzeCompanyUrl (servidor local)", () => {
  it("fluxo completo: etapas, páginas descobertas, dados com evidência", async () => {
    robotsTxt = "User-agent: *\nAllow: /\n";
    const events: ProgressEvent[] = [];
    const result = await analyzeCompanyUrl(base + "/", { emit: (e) => events.push(e), fetchOptions: test(), sleep: noSleep });

    const steps = events.filter((e) => e.type === "step" && e.status === "done").map((e) => (e as { step: number }).step);
    expect(steps).toEqual([1, 2, 3, 4, 5]);
    expect(events.at(-1)?.type).toBe("result");

    expect(result.mode).toBe("site");
    expect(result.pages.map((p) => p.role)).toEqual(["home", "contact", "about", "services"]);
    expect(result.pages.length).toBeLessThanOrEqual(5);
    expect(result.fields.name[0].value).toBe("Clínica Sorriso Recife");
    expect(result.fields.productsServices.map((s) => s.value)).toContain("Ortodontia");

    const byKind = (k: string) => result.contacts.filter((c) => c.kind === k);
    expect(byKind("phone").find((c) => c.normalized === "558133334444")?.confidence).toBe("high");
    expect(byKind("whatsapp").find((c) => c.normalized === "5581999887766")?.confidence).toBe("high");
    expect(byKind("email").map((c) => c.value)).toEqual(
      expect.arrayContaining(["contato@clinicasorriso.com.br", "comercial@clinicasorriso.com.br"]),
    );
    expect(byKind("form")).toHaveLength(1);
    expect(byKind("contact_page")[0].value).toBe(base + "/fale-conosco");
    for (const c of result.contacts) {
      expect(c.sourceUrl.startsWith(base)).toBe(true);
      expect(c.collectedAt).toBe(result.fetchedAt);
    }
    // Não visitou páginas de privacidade, conta, blog ou links externos
    expect(hits).not.toContain("/politica-de-privacidade");
    expect(hits).not.toContain("/minha-conta");
    expect(hits).not.toContain("/blog/dicas-de-higiene");
    expect(result.warnings.some((w) => w.includes("pessoais"))).toBe(true);
  });

  it("respeita robots.txt da página inicial", async () => {
    robotsTxt = "User-agent: *\nDisallow: /\n";
    await expect(analyzeCompanyUrl(base + "/", { emit: () => {}, fetchOptions: test(), sleep: noSleep })).rejects.toMatchObject({
      code: "robots_disallow",
    });
  });

  it("respeita robots.txt específico do bot nas páginas internas", async () => {
    robotsTxt = "User-agent: ModusLeadsBot\nDisallow: /fale-conosco\n\nUser-agent: *\nAllow: /\n";
    hits.length = 0;
    const result = await analyzeCompanyUrl(base + "/", { emit: () => {}, fetchOptions: test(), sleep: noSleep });
    expect(hits).not.toContain("/fale-conosco");
    expect(result.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ reason: "Bloqueada pelo robots.txt" })]));
  });

  it("limita a 5 páginas por importação", async () => {
    robotsTxt = "User-agent: *\nAllow: /\n";
    hits.length = 0;
    const result = await analyzeCompanyUrl(base + "/muitos-links", { emit: () => {}, fetchOptions: test(), sleep: noSleep });
    expect(result.pages.length).toBe(5);
    expect(hits.filter((h) => h.startsWith("/contato-")).length).toBe(4);
  });

  it("URL de rede social: não acessa, só registra a fonte", async () => {
    const result = await analyzeCompanyUrl("https://www.instagram.com/clinicasorrisorecife/", { emit: () => {} });
    expect(result.mode).toBe("social");
    expect(result.pages).toHaveLength(0);
    expect(result.contacts[0]).toMatchObject({ kind: "instagram", value: "https://www.instagram.com/clinicasorrisorecife/" });
  });

  it("perfil pessoal do LinkedIn não é registrado", async () => {
    const result = await analyzeCompanyUrl("https://www.linkedin.com/in/fulano/", { emit: () => {} });
    expect(result.contacts).toHaveLength(0);
    expect(result.warnings[0]).toContain("perfil pessoal");
  });
});

describe("safeFetch: proteção SSRF e limites", () => {
  it("revalida redirecionamento para metadados de nuvem", async () => {
    await expect(safeFetch(base + "/redir-metadata", test())).rejects.toMatchObject({ code: "private_ip" });
  });
  it("revalida redirecionamento para localhost", async () => {
    await expect(safeFetch(base + "/redir-localhost", test())).rejects.toMatchObject({ code: "internal_host" });
  });
  it("bloqueia redirecionamento para file://", async () => {
    await expect(safeFetch(base + "/redir-file", test())).rejects.toMatchObject({ code: "protocol" });
  });
  it("limita redirecionamentos em loop", async () => {
    await expect(safeFetch(base + "/loop", test())).rejects.toMatchObject({ code: "too_many_redirects" });
  });
  it("limita o tamanho da resposta", async () => {
    await expect(safeFetch(base + "/grande", { ...test(), maxBytes: 1_000_000 })).rejects.toMatchObject({ code: "too_large" });
  });
  it("aplica timeout", async () => {
    await expect(safeFetch(base + "/lento", { ...test(), timeoutMs: 500 })).rejects.toMatchObject({ code: "timeout" });
  });
  it("não lê conteúdo binário", async () => {
    const r = await safeFetch(base + "/imagem", test());
    expect(r.body).toBe("");
  });
  it("sem liberação de teste, o mesmo servidor local é bloqueado", async () => {
    await expect(safeFetch(base + "/")).rejects.toBeInstanceOf(BlockedUrlError);
  });
});
