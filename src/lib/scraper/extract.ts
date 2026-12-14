import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import {
  BR_STATES,
  classifyEmail,
  cleanText,
  normalizeEmail,
  normalizePhone,
  parseSocialUrl,
  whatsappNumberFromUrl,
} from "@/lib/leads/normalize";
import type { Confidence, ContactCandidate, Evidence, ExtractionFields, PageVisit } from "./types";
import { emptyFields } from "./types";
import { sameSite } from "./url-guard";

export interface InternalLink {
  url: string;
  text: string;
}

export interface PageExtraction {
  title: string | null;
  fields: ExtractionFields;
  contacts: ContactCandidate[];
  internalLinks: InternalLink[];
}

const PHONE_CONTEXT = /(tel\b|tel\.|fone|telefone|contato|atendimento|whats|ligue|central|sac\b|comercial|vendas|reservas|pedidos|agend|delivery)/i;
// Indícios de que o número pertence a uma pessoa, não à empresa.
const PERSON_CONTEXT = /(\bdra?\.|\bsra?\.|respons[aá]vel|propriet[aá]ri|s[oó]ci[oa]|celular d[aeo]|pessoal|particular)/i;
const UF_SET = new Set<string>(BR_STATES);

function snippetAround(text: string, index: number, length: number, radius = 70): string {
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + length + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** Decodifica e-mails protegidos pelo Cloudflare (data-cfemail): o site publicou, só ofuscou contra spam. */
function decodeCfEmail(hex: string): string | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length < 4 || hex.length % 2) return null;
  const key = parseInt(hex.slice(0, 2), 16);
  let out = "";
  for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  return out;
}

function readJsonLd($: CheerioAPI): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text();
    if (raw.length > 200_000) return;
    try {
      const data = JSON.parse(raw);
      const stack: unknown[] = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const item = stack.shift();
        if (!item || typeof item !== "object") continue;
        const obj = item as Record<string, unknown>;
        if (Array.isArray(obj["@graph"])) stack.push(...(obj["@graph"] as unknown[]));
        out.push(obj);
      }
    } catch {
      /* JSON-LD inválido: ignorado */
    }
  });
  return out;
}

const ORG_TYPES =
  /Organization|LocalBusiness|Corporation|Store|Restaurant|Dentist|Clinic|MedicalBusiness|LegalService|Attorney|AutomotiveBusiness|FoodEstablishment|ProfessionalService|HomeAndConstructionBusiness|HealthAndBeautyBusiness|LodgingBusiness|EducationalOrganization|SportsActivityLocation|FinancialService|RealEstateAgent|TravelAgency|Hotel|CafeOrCoffeeShop|Bakery|BeautySalon|Physician|Optician|Pharmacy|AccountingService|InsuranceAgency|EmploymentAgency|Florist|GroceryStore|ClothingStore|ElectronicsStore|FurnitureStore|HardwareStore|PetStore|SportingGoodsStore|ShoppingCenter/;

function typeList(obj: Record<string, unknown>): string[] {
  const t = obj["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

export function extractPage(html: string, pageUrl: string, role: PageVisit["role"], collectedAt: string): PageExtraction {
  const $ = cheerio.load(html, { scriptingEnabled: false });
  const base = new URL(pageUrl);
  const fields = emptyFields();
  const contacts: ContactCandidate[] = [];

  const ev = (value: string, snippet: string | null, confidence: Confidence): Evidence => ({
    value: cleanText(value, 1000),
    sourceUrl: pageUrl,
    snippet: snippet ? cleanText(snippet, 240) : null,
    confidence,
    collectedAt,
  });
  const addContact = (c: Omit<ContactCandidate, "sourceUrl" | "collectedAt">) => {
    contacts.push({ ...c, value: cleanText(c.value, 300), snippet: c.snippet ? cleanText(c.snippet, 240) : null, sourceUrl: pageUrl, collectedAt });
  };

  // ---------- JSON-LD (dados estruturados publicados pela própria empresa) ----------
  for (const obj of readJsonLd($)) {
    const types = typeList(obj);
    if (!types.some((t) => ORG_TYPES.test(t))) continue;
    const name = typeof obj.name === "string" ? obj.name : null;
    if (name) fields.name.push(ev(name, `Dados estruturados (${types.join(", ")}): ${name}`, "high"));
    if (typeof obj.legalName === "string") fields.name.push(ev(obj.legalName, `legalName: ${obj.legalName}`, "high"));
    if (typeof obj.description === "string") fields.description.push(ev(obj.description, "Dados estruturados: description", "high"));
    const specific = types.find((t) => t !== "Organization" && t !== "LocalBusiness" && t !== "Corporation");
    if (specific) fields.segment.push(ev(specific, `Tipo declarado em schema.org: ${specific}`, "low"));
    const tel = typeof obj.telephone === "string" ? obj.telephone : null;
    if (tel) {
      const p = normalizePhone(tel);
      if (p) addContact({ kind: "phone", value: p.display, normalized: p.normalized, label: labelForPhone(p.type), isBusiness: true, confidence: "high", snippet: `Dados estruturados: telephone ${tel}` });
    }
    const email = typeof obj.email === "string" ? normalizeEmail(obj.email) : null;
    if (email) {
      const c = classifyEmail(email);
      addContact({ kind: "email", value: email, normalized: email, label: c.label, isBusiness: true, confidence: "high", snippet: `Dados estruturados: email ${email}` });
    }
    const addr = obj.address as Record<string, unknown> | undefined;
    if (addr && typeof addr === "object") {
      const parts = [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode].filter((x): x is string => typeof x === "string" && !!x.trim());
      if (parts.length) fields.address.push(ev(parts.join(", "), "Dados estruturados: address", "high"));
      if (typeof addr.addressLocality === "string") fields.city.push(ev(addr.addressLocality, "Dados estruturados: addressLocality", "high"));
      if (typeof addr.addressRegion === "string") {
        const uf = addr.addressRegion.trim().toUpperCase();
        if (UF_SET.has(uf)) fields.state.push(ev(uf, "Dados estruturados: addressRegion", "high"));
      }
    }
    const sameAs = Array.isArray(obj.sameAs) ? obj.sameAs : typeof obj.sameAs === "string" ? [obj.sameAs] : [];
    for (const s of sameAs) {
      if (typeof s !== "string") continue;
      const sp = parseSocialUrl(s);
      if (sp) addContact({ kind: sp.kind, value: sp.url, normalized: sp.url.toLowerCase(), label: sp.handle, isBusiness: true, confidence: "high", snippet: "Dados estruturados: sameAs" });
    }
    const offers = obj.hasOfferCatalog as Record<string, unknown> | undefined;
    const items = offers && Array.isArray(offers.itemListElement) ? offers.itemListElement : [];
    for (const it of items.slice(0, 15)) {
      const io = it as Record<string, unknown>;
      const offered = (io.itemOffered as Record<string, unknown>) || io;
      if (typeof offered?.name === "string") fields.productsServices.push(ev(offered.name, "Dados estruturados: hasOfferCatalog", "high"));
    }
  }

  // ---------- Metadados ----------
  const title = cleanText($("title").first().text(), 200) || null;
  const siteName = $('meta[property="og:site_name"]').attr("content");
  if (siteName) fields.name.push(ev(siteName, `og:site_name = ${siteName}`, "high"));
  if (title && role === "home") {
    const head = title.split(/\s[|\-–—:·•]\s/)[0].trim();
    if (head && head.length <= 80) fields.name.push(ev(head, `Título da página: ${title}`, "medium"));
  }
  const metaDesc = $('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content");
  if (metaDesc && cleanText(metaDesc).length > 15) {
    fields.description.push(ev(metaDesc, `Meta description da página ${role === "home" ? "inicial" : base.pathname}`, role === "home" || role === "about" ? "high" : "medium"));
  }

  // ---------- Links: tel, WhatsApp, mailto, redes, internos ----------
  const internalLinks: InternalLink[] = [];
  const seenInternal = new Set<string>();
  $("a[href]").each((_, el) => {
    const hrefRaw = ($(el).attr("href") || "").trim();
    const text = cleanText($(el).text(), 120);
    if (!hrefRaw || hrefRaw.startsWith("#") || /^javascript:/i.test(hrefRaw)) return;

    if (/^tel:/i.test(hrefRaw)) {
      const p = normalizePhone(decodeURIComponent(hrefRaw.slice(4)));
      if (p) addContact({ kind: "phone", value: p.display, normalized: p.normalized, label: labelForPhone(p.type), isBusiness: true, confidence: "high", snippet: `Link de telefone no site${text ? `: "${text}"` : ""}` });
      return;
    }
    if (/^mailto:/i.test(hrefRaw)) {
      const e = normalizeEmail(decodeURIComponent(hrefRaw));
      if (e) {
        const c = classifyEmail(e);
        addContact({ kind: "email", value: e, normalized: e, label: c.label, isBusiness: c.isBusiness, confidence: c.isBusiness ? "high" : "medium", snippet: `Link de e-mail no site${text ? `: "${text}"` : ""}` });
      }
      return;
    }
    let abs: URL;
    try {
      abs = new URL(hrefRaw, base);
    } catch {
      return;
    }
    const wa = whatsappNumberFromUrl(abs.toString()) ?? whatsappNumberFromUrl(hrefRaw);
    if (wa) {
      const p = normalizePhone(`+${wa}`) ?? normalizePhone(wa);
      if (p) addContact({ kind: "whatsapp", value: p.display, normalized: p.normalized, label: "WhatsApp", isBusiness: true, confidence: "high", snippet: `Botão/link de WhatsApp no site${text ? `: "${text}"` : ""}` });
      return;
    }
    if (abs.protocol !== "http:" && abs.protocol !== "https:") return;
    const social = parseSocialUrl(abs.toString());
    if (social) {
      addContact({ kind: social.kind, value: social.url, normalized: social.url.toLowerCase(), label: social.handle, isBusiness: true, confidence: "high", snippet: `Link para ${social.kind} no site` });
      return;
    }
    if (sameSite(abs, base)) {
      abs.hash = "";
      if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|rar|mp4|mp3|docx?|xlsx?|pptx?)$/i.test(abs.pathname)) return;
      const key = abs.toString();
      if (!seenInternal.has(key)) {
        seenInternal.add(key);
        internalLinks.push({ url: key, text });
      }
    }
  });

  $("[data-cfemail]").each((_, el) => {
    const decoded = decodeCfEmail($(el).attr("data-cfemail") || "");
    const e = decoded ? normalizeEmail(decoded) : null;
    if (e) {
      const c = classifyEmail(e);
      addContact({ kind: "email", value: e, normalized: e, label: c.label, isBusiness: c.isBusiness, confidence: c.isBusiness ? "high" : "medium", snippet: "E-mail publicado no site (protegido contra spam)" });
    }
  });

  // ---------- Formulário de contato ----------
  $("form").each((_, el) => {
    const f = $(el);
    const hasTextarea = f.find("textarea").length > 0;
    const inputs = f.find("input:not([type=hidden]):not([type=submit]):not([type=button])").length;
    const looksLikeSearch = f.find('input[type="search"], input[name="s"], input[name="q"]').length > 0 && !hasTextarea;
    if (!looksLikeSearch && (hasTextarea || inputs >= 3) && f.find('input[type="password"]').length === 0) {
      addContact({ kind: "form", value: pageUrl, normalized: pageUrl.toLowerCase(), label: "Formulário de contato", isBusiness: true, confidence: hasTextarea ? "high" : "medium", snippet: `Formulário com ${inputs} campo(s)${hasTextarea ? " e área de mensagem" : ""}` });
      return false;
    }
  });

  // ---------- Texto visível ----------
  const $text = cheerio.load(html, { scriptingEnabled: false });
  $text("script, style, noscript, template, svg, iframe").remove();
  const bodyText = cleanText($text("body").text(), 200_000);

  // Telefones no texto: só com DDD; confiança depende de contexto de contato por perto.
  const phoneRe = /(?<![\d/.-])(?:\+?55[\s.-]?)?\(?0?([1-9]\d)\)?[\s.-]?(9[\s.]?\d{4}|[2-5]\d{3})[\s.-]?(\d{4})(?![\d/.-])/g;
  for (const m of bodyText.matchAll(phoneRe)) {
    const p = normalizePhone(m[0]);
    if (!p) continue;
    const before = bodyText.slice(Math.max(0, m.index! - 50), m.index!);
    const personHint = PERSON_CONTEXT.test(before);
    const hasContext = PHONE_CONTEXT.test(before) && !personHint;
    const onContactPage = role === "contact";
    const confidence: Confidence = personHint ? "low" : hasContext || onContactPage ? "medium" : "low";
    const whatsappHint = /whats/i.test(before) && p.type === "mobile";
    addContact({
      kind: whatsappHint ? "whatsapp" : "phone",
      value: p.display,
      normalized: p.normalized,
      label: whatsappHint ? "WhatsApp (citado no texto)" : labelForPhone(p.type),
      // Celular sem contexto de atendimento pode ser telefone pessoal: não marcar como canal empresarial.
      isBusiness: confidence !== "low" && !(p.type === "mobile" && !hasContext),
      confidence,
      snippet: snippetAround(bodyText, m.index!, m[0].length),
    });
  }
  const tollRe = /(?<!\d)0?[38]00[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;
  for (const m of bodyText.matchAll(tollRe)) {
    const p = normalizePhone(m[0]);
    if (p) addContact({ kind: "phone", value: p.display, normalized: p.normalized, label: "0800", isBusiness: true, confidence: "medium", snippet: snippetAround(bodyText, m.index!, m[0].length) });
  }

  const emailRe = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi;
  for (const m of bodyText.matchAll(emailRe)) {
    const e = normalizeEmail(m[0]);
    if (!e) continue;
    const c = classifyEmail(e);
    addContact({ kind: "email", value: e, normalized: e, label: c.label, isBusiness: c.isBusiness, confidence: c.isBusiness ? "medium" : "low", snippet: snippetAround(bodyText, m.index!, m[0].length) });
  }

  // Endereço: elemento <address> ou linha com CEP.
  $("address").each((_, el) => {
    const t = cleanText($(el).text(), 300);
    if (t.length > 10) fields.address.push(ev(t, "Elemento <address> da página", "medium"));
  });
  const cepRe = /(?<!\d)(\d{5})-?(\d{3})(?!\d)/g;
  for (const m of bodyText.matchAll(cepRe)) {
    const before = bodyText.slice(Math.max(0, m.index! - 140), m.index!);
    const after = bodyText.slice(m.index! + m[0].length, m.index! + m[0].length + 40);
    if (!/(cep|rua|av\.?|avenida|r\.|travessa|rodovia|estrada|alameda|praça|bairro|nº|n°|sala|loja|bloco|km)/i.test(before + after)) continue;
    const streetStart = before.search(/(rua|av\.?|avenida|r\.|travessa|rodovia|estrada|alameda|praça)\s/i);
    const addrText = `${streetStart >= 0 ? before.slice(streetStart) : before.slice(-80)}${m[0]}`.replace(/^[\s,–-]+/, "").trim();
    fields.address.push(ev(addrText, snippetAround(bodyText, m.index!, m[0].length, 90), "medium"));
    const cityUf = /([A-ZÀ-Ú][\p{L}' ]{2,40}?)\s*[\/,-]\s*([A-Z]{2})\b/u.exec(before.slice(-80) + " " + after);
    if (cityUf && UF_SET.has(cityUf[2])) {
      fields.city.push(ev(cityUf[1].trim(), snippetAround(bodyText, m.index!, m[0].length, 90), "medium"));
      fields.state.push(ev(cityUf[2], snippetAround(bodyText, m.index!, m[0].length, 90), "medium"));
    }
    if (fields.address.length > 6) break;
  }

  // Produtos/serviços: títulos de seção em páginas de serviços (sinal fraco, sempre revisado).
  if (role === "services") {
    const seen = new Set<string>();
    $("main h2, main h3, article h2, article h3, section h2, section h3, h2, h3").each((_, el) => {
      const t = cleanText($(el).text(), 80);
      const key = t.toLowerCase();
      if (t.length < 3 || t.length > 70 || seen.has(key)) return;
      if (/(contato|fale conosco|newsletter|siga|redes sociais|menu|copyright|depoimentos|blog|parceiros|quem somos|sobre)/i.test(t)) return;
      seen.add(key);
      fields.productsServices.push(ev(t, `Título de seção em ${base.pathname}`, "low"));
      if (seen.size >= 12) return false;
    });
  }

  return { title, fields, contacts, internalLinks };
}

function labelForPhone(type: string): string {
  return type === "mobile" ? "Celular" : type === "tollfree" ? "0800" : type === "international" ? "Internacional" : "Fixo";
}
