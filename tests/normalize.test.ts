import { describe, expect, it } from "vitest";
import { classifyEmail, normalizeDomainInput, normalizeEmail, normalizePhone, parseSocialUrl, whatsappNumberFromUrl } from "@/lib/leads/normalize";

describe("normalizePhone", () => {
  it.each([
    ["(81) 3333-4444", "558133334444", "landline"],
    ["+55 81 99988-7766", "5581999887766", "mobile"],
    ["081 3333 4444", "558133334444", "landline"],
    ["5581999887766", "5581999887766", "mobile"],
    ["0 21 81 99988 7766", "5581999887766", "mobile"],
    ["0800 123 4567", "08001234567", "tollfree"],
  ])("%s → %s", (raw, normalized, type) => {
    const p = normalizePhone(raw);
    expect(p?.normalized).toBe(normalized);
    expect(p?.type).toBe(type);
  });

  it.each(["12.345.678/0001-90", "(20) 3333-4444", "(81) 1333-4444", "(81) 89988-7766", "123", "(81) 0000-0000", "(81) 99999-9999"])(
    "rejeita %s",
    (raw) => expect(normalizePhone(raw)).toBeNull(),
  );

  it("formata para exibição", () => {
    expect(normalizePhone("81999887766")?.display).toBe("(81) 99988-7766");
  });
});

describe("normalizeEmail / classifyEmail", () => {
  it("normaliza mailto e caixa", () => expect(normalizeEmail("mailto:Contato@Empresa.com.BR?subject=oi")).toBe("contato@empresa.com.br"));
  it.each(["logo@2x.png", "nome@exemplo.com.br", "seuemail@dominio.com", "a@b", "sem-arroba.com"])("rejeita %s", (e) =>
    expect(normalizeEmail(e)).toBeNull(),
  );
  it("classifica papéis", () => {
    expect(classifyEmail("comercial@x.com.br")).toMatchObject({ label: "Comercial", isBusiness: true });
    expect(classifyEmail("contato@x.com.br")).toMatchObject({ label: "Atendimento", isBusiness: true });
    expect(classifyEmail("joao.silva@x.com.br")).toMatchObject({ isBusiness: false });
    expect(classifyEmail("clinicax@gmail.com")).toMatchObject({ freeProvider: true });
  });
});

describe("parseSocialUrl", () => {
  it("aceita perfis empresariais", () => {
    expect(parseSocialUrl("https://instagram.com/empresa?igsh=1")?.url).toBe("https://www.instagram.com/empresa/");
    expect(parseSocialUrl("https://br.linkedin.com/company/empresa-x/about")?.url).toBe("https://www.linkedin.com/company/empresa-x/");
    expect(parseSocialUrl("https://m.facebook.com/empresax")?.kind).toBe("facebook");
    expect(parseSocialUrl("https://twitter.com/empresa")?.url).toBe("https://x.com/empresa");
  });
  it("ignora perfis pessoais e links de compartilhamento", () => {
    expect(parseSocialUrl("https://www.linkedin.com/in/fulano/")).toBeNull();
    expect(parseSocialUrl("https://www.facebook.com/sharer/sharer.php?u=x")).toBeNull();
    expect(parseSocialUrl("https://www.instagram.com/p/ABC123/")).toBeNull();
    expect(parseSocialUrl("https://twitter.com/intent/tweet?text=x")).toBeNull();
  });
});

describe("outros", () => {
  it("whatsapp", () => {
    expect(whatsappNumberFromUrl("https://wa.me/5581999887766?text=oi")).toBe("5581999887766");
    expect(whatsappNumberFromUrl("https://api.whatsapp.com/send?phone=5581999887766")).toBe("5581999887766");
  });
  it("domínio", () => {
    expect(normalizeDomainInput("https://www.Empresa.com.br/x")).toBe("empresa.com.br");
    expect(normalizeDomainInput("intranet")).toBeNull();
  });
});
