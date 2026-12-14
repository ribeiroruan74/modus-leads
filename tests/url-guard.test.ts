import { describe, expect, it } from "vitest";
import { assertUrlAllowed, BlockedUrlError, domainKey, isBlockedIp, normalizeInputUrl } from "@/lib/scraper/url-guard";

describe("isBlockedIp", () => {
  it.each([
    "127.0.0.1", "127.1.2.3", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1",
    "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
    "::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
    "::ffff:169.254.169.254", "64:ff9b::a00:1", "2002:a00:1::", "fd00:ec2::254", "nao-e-ip",
  ])("bloqueia %s", (ip) => expect(isBlockedIp(ip)).toBe(true));

  it.each(["8.8.8.8", "200.147.67.142", "2606:4700:4700::1111", "2804:14c:1::1"])("permite IP público %s", (ip) =>
    expect(isBlockedIp(ip)).toBe(false),
  );
});

describe("normalizeInputUrl / assertUrlAllowed", () => {
  const blocked = [
    "file:///etc/passwd",
    "ftp://empresa.com.br",
    "gopher://empresa.com.br",
    "javascript:alert(1)",
    "http://localhost/",
    "http://LOCALHOST./admin",
    "http://app.localhost",
    "http://127.0.0.1/",
    "http://2130706433/", // 127.0.0.1 em decimal
    "http://0x7f000001/", // 127.0.0.1 em hexadecimal
    "http://0177.0.0.1/", // octal
    "http://[::1]/",
    "http://[::ffff:7f00:1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://10.1.2.3/",
    "http://192.168.0.10:8080/",
    "https://empresa.com.br:8443/",
    "https://user:senha@empresa.com.br/",
    "http://intranet/",
    "http://servidor.local/",
    "",
  ];
  it.each(blocked)("bloqueia %s", (u) => {
    expect(() => normalizeInputUrl(u)).toThrow(BlockedUrlError);
  });

  it("aceita domínio público e adiciona https", () => {
    const u = normalizeInputUrl("  empresa.com.br/contato#form ");
    expect(u.toString()).toBe("https://empresa.com.br/contato");
  });

  it("aceita http e https explícitos", () => {
    expect(normalizeInputUrl("http://www.empresa.com.br").hostname).toBe("www.empresa.com.br");
    expect(() => assertUrlAllowed(new URL("https://empresa.com.br:443/"))).not.toThrow();
  });

  it("domainKey remove www", () => {
    expect(domainKey("https://WWW.Empresa.com.br/x")).toBe("empresa.com.br");
  });
});
