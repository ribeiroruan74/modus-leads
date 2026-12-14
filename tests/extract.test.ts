import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractPage } from "@/lib/scraper/extract";
import { rankInternalLinks } from "@/lib/scraper/discover";
import { mergeContacts } from "@/lib/scraper/merge";

const fx = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");
const AT = "2026-12-14T12:00:00.000Z";

describe("extractPage: página inicial", () => {
  const ex = extractPage(fx("home.html"), "https://www.clinicasorriso.com.br/", "home", AT);
  const kinds = (k: string) => ex.contacts.filter((c) => c.kind === k);

  it("nome a partir de JSON-LD, og:site_name e título, com evidência", () => {
    expect(ex.fields.name[0]).toMatchObject({ value: "Clínica Sorriso Recife", confidence: "high", sourceUrl: "https://www.clinicasorriso.com.br/", collectedAt: AT });
    expect(ex.fields.name.some((n) => n.confidence === "medium")).toBe(true);
  });

  it("descrição e segmento (segmento sempre como sinal fraco)", () => {
    expect(ex.fields.description[0].value).toContain("Clínica odontológica");
    expect(ex.fields.segment[0]).toMatchObject({ value: "Dentist", confidence: "low" });
  });

  it("endereço, cidade e UF", () => {
    expect(ex.fields.address[0].value).toContain("Av. Conselheiro Aguiar, 1000");
    expect(ex.fields.city.map((c) => c.value)).toContain("Recife");
    expect(ex.fields.state.map((c) => c.value)).toContain("PE");
  });

  it("telefone e WhatsApp a partir de links, com confiança alta", () => {
    expect(kinds("phone").find((c) => c.normalized === "558133334444")).toMatchObject({ confidence: "high", isBusiness: true });
    expect(kinds("whatsapp").find((c) => c.normalized === "5581999887766")).toMatchObject({ confidence: "high", isBusiness: true });
  });

  it("não confunde CNPJ, data ou protocolo com telefone", () => {
    const all = ex.contacts.map((c) => c.normalized);
    expect(all.some((n) => n.includes("12345678"))).toBe(false);
    expect(all.some((n) => n.includes("2024123"))).toBe(false);
  });

  it("celular de pessoa sem contexto de atendimento não é marcado como canal empresarial", () => {
    const personal = ex.contacts.find((c) => c.normalized === "5581987654321");
    expect(personal).toBeDefined();
    expect(personal!.isBusiness).toBe(false);
  });

  it("redes: aceita empresa, ignora LinkedIn pessoal e links de compartilhamento", () => {
    expect(kinds("instagram")[0].value).toBe("https://www.instagram.com/clinicasorrisorecife/");
    expect(kinds("linkedin").map((c) => c.value)).toEqual([
      "https://www.linkedin.com/company/clinica-sorriso-recife/",
    ]);
    expect(kinds("facebook").map((c) => c.value)).toEqual(["https://www.facebook.com/clinicasorrisorecife"]);
  });

  it("ignora e-mail falso em nome de arquivo e formulário de busca", () => {
    expect(kinds("email").length).toBe(0);
    expect(kinds("form").length).toBe(0);
  });

  it("não executa nem segue scripts da página", () => {
    expect(ex.internalLinks.some((l) => l.url.includes("evil.example"))).toBe(false);
  });

  it("descobre só links internos reais, sem arquivos nem domínios externos", () => {
    const urls = ex.internalLinks.map((l) => l.url);
    expect(urls).toContain("https://www.clinicasorriso.com.br/fale-conosco");
    expect(urls.some((u) => u.includes("outrosite"))).toBe(false);
    expect(urls.some((u) => u.endsWith(".pdf"))).toBe(false);
  });

  it("ranqueia contato, sobre e serviços; descarta privacidade, conta e blog", () => {
    const ranked = rankInternalLinks(ex.internalLinks, "https://www.clinicasorriso.com.br/", 4);
    expect(ranked.map((r) => r.role)).toEqual(["contact", "about", "services"]);
    expect(ranked.map((r) => new URL(r.url).pathname)).toEqual(["/fale-conosco", "/sobre-nos", "/tratamentos"]);
  });
});

describe("extractPage: contato e serviços", () => {
  const ex = extractPage(fx("contato.html"), "https://www.clinicasorriso.com.br/fale-conosco", "contact", AT);

  it("classifica e-mails e decodifica e-mail protegido", () => {
    const emails = Object.fromEntries(mergeContacts(ex.contacts).filter((c) => c.kind === "email").map((c) => [c.value, c]));
    expect(emails["contato@clinicasorriso.com.br"]).toMatchObject({ label: "Atendimento", confidence: "high" });
    expect(emails["comercial@clinicasorriso.com.br"]).toMatchObject({ label: "Comercial", isBusiness: true });
    expect(emails["ouvidoria@clinicasorriso.com.br"]).toBeDefined();
    expect(emails["carlos.mendes@clinicasorriso.com.br"]).toMatchObject({ isBusiness: false, confidence: "low" });
  });

  it("detecta WhatsApp citado no texto e formulário de contato", () => {
    expect(ex.contacts.find((c) => c.kind === "whatsapp" && c.normalized === "5581999887766")).toMatchObject({ confidence: "medium", isBusiness: true });
    expect(ex.contacts.find((c) => c.kind === "form")).toMatchObject({ confidence: "high", value: "https://www.clinicasorriso.com.br/fale-conosco" });
  });

  it("evidência traz o trecho de texto ao redor", () => {
    const tel = ex.contacts.find((c) => c.kind === "phone" && c.normalized === "558133334444");
    expect(tel?.snippet).toContain("Telefone: (81) 3333-4444");
  });

  it("serviços a partir de títulos da página de serviços, como sinal fraco", () => {
    const svc = extractPage(fx("tratamentos.html"), "https://www.clinicasorriso.com.br/tratamentos", "services", AT);
    expect(svc.fields.productsServices.map((s) => s.value)).toEqual(["Implantes dentários", "Ortodontia", "Clareamento"]);
    expect(svc.fields.productsServices.every((s) => s.confidence === "low")).toBe(true);
  });

  it("mescla contatos repetidos mantendo a maior confiança", () => {
    const home = extractPage(fx("home.html"), "https://www.clinicasorriso.com.br/", "home", AT);
    const merged = mergeContacts([...home.contacts, ...ex.contacts]);
    const phones = merged.filter((c) => c.kind === "phone" && c.normalized === "558133334444");
    expect(phones).toHaveLength(1);
    expect(phones[0].confidence).toBe("high");
  });
});
