import { describe, expect, it, vi } from "vitest";

// Simula um domínio público cujo DNS aponta para rede interna (DNS rebinding / SSRF).
vi.mock("node:dns", async (orig) => {
  const real = await orig<typeof import("node:dns")>();
  const lookup = (host: string, opts: unknown, cb: (e: Error | null, a: unknown) => void) => {
    const map: Record<string, { address: string; family: number }[]> = {
      "empresa-maliciosa.com.br": [{ address: "10.0.0.7", family: 4 }],
      "metade-interna.com.br": [{ address: "93.184.216.34", family: 4 }, { address: "169.254.169.254", family: 4 }],
      "v6-interno.com.br": [{ address: "::ffff:127.0.0.1", family: 6 }],
    };
    if (map[host]) return cb(null, map[host]);
    return real.lookup(host, opts as never, cb as never);
  };
  return { ...real, default: { ...real, lookup }, lookup };
});

const { safeFetch } = await import("@/lib/scraper/safe-fetch");

describe("DNS validado no momento da conexão", () => {
  it.each(["empresa-maliciosa.com.br", "metade-interna.com.br", "v6-interno.com.br"])("bloqueia %s", async (host) => {
    await expect(safeFetch(`http://${host}/`, { timeoutMs: 3000 })).rejects.toMatchObject({ code: "private_dns" });
  });
});
