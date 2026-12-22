import { slugify } from "@/lib/utils";
import type { MercadoLivreRawAttribute, SpecsRaw } from "@/types/database";

export interface ExtractedProductData {
  source:
    | "open_icecat"
    | "affiliate_feed"
    | "url_extractor"
    | "gemini_fallback";
  sourceId: string;
  name: string;
  brand: string;
  category: string;
  imageUrl: string | null;
  affiliateUrl: string | null;
  inStock: boolean;
  specsRaw: SpecsRaw;
}

export function normalizeCategorySlug(rawCategory: string): string {
  const normalized = slugify(rawCategory);
  if (
    normalized.includes("celular") ||
    normalized.includes("smartphone") ||
    normalized.includes("telefone")
  ) {
    return "smartphones";
  }
  if (
    normalized.includes("notebook") ||
    normalized.includes("laptop") ||
    normalized.includes("computador-portatil")
  ) {
    return "notebooks";
  }
  if (
    normalized.includes("fone") ||
    normalized.includes("headphone") ||
    normalized.includes("earphone") ||
    normalized.includes("earbud") ||
    normalized.includes("headset")
  ) {
    return "fones-de-ouvido";
  }
  if (normalized.includes("smartwatch") || normalized.includes("relogio")) {
    return "smartwatches";
  }
  if (normalized.includes("tablet") || normalized.includes("ipad")) {
    return "tablets";
  }
  if (normalized.includes("monitor")) {
    return "monitores";
  }
  if (normalized.includes("tv") || normalized.includes("televisor")) {
    return "smart-tvs";
  }
  if (
    normalized.includes("caixa-de-som") ||
    normalized.includes("speaker") ||
    normalized.includes("soundbar")
  ) {
    return "caixas-de-som";
  }
  if (normalized.includes("teclado") || normalized.includes("keyboard")) {
    return "teclados";
  }
  if (normalized.includes("mouse")) {
    return "mouses";
  }
  if (normalized.includes("camera")) {
    return "cameras";
  }
  if (normalized.includes("console") || normalized.includes("videogame")) {
    return "consoles";
  }
  return normalized || "tecnologia";
}

export interface UrlExtractedProductData
  extends Omit<ExtractedProductData, "source"> {
  source: "url_extractor";
}

export function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 10))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  );
}

function resolveAbsoluteUrl(
  candidate: string | null | undefined,
  baseUrl: string
): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith("data:")) return null;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasProductType(node: Record<string, unknown>): boolean {
  const rawType = node["@type"];
  if (typeof rawType === "string") {
    return rawType.toLowerCase() === "product";
  }
  if (Array.isArray(rawType)) {
    return rawType.some(
      (item) => typeof item === "string" && item.toLowerCase() === "product"
    );
  }
  return false;
}

function findProductJsonLd(parsed: unknown): Record<string, unknown> | null {
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const found = findProductJsonLd(item);
      if (found) return found;
    }
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  if (hasProductType(parsed)) {
    return parsed;
  }

  if (Array.isArray(parsed["@graph"])) {
    return findProductJsonLd(parsed["@graph"]);
  }

  if (isRecord(parsed.mainEntity)) {
    const found = findProductJsonLd(parsed.mainEntity);
    if (found) return found;
  }

  return null;
}

function extractJsonLdProduct(html: string): Record<string, unknown> | null {
  const scriptRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1]?.trim();
    if (!rawJson) continue;

    try {
      const parsed: unknown = JSON.parse(rawJson);
      const product = findProductJsonLd(parsed);
      if (product) return product;
    } catch {
      // Alguns sites possuem múltiplos blocos JSON-LD com formatação irregular; ignora e segue
    }
  }

  return null;
}

function extractMetaContent(
  html: string,
  attrName: "property" | "name",
  key: string
): string | null {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patternA = new RegExp(
    `<meta[^>]*${attrName}=["']${escapedKey}["'][^>]*content=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const patternB = new RegExp(
    `<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${escapedKey}["'][^>]*>`,
    "i"
  );

  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function extractPageTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return null;
  const cleaned = decodeHtmlEntities(match[1]);
  // Remove sufixos comuns de loja (ex: " | Amazon.com.br", " - KaBuM!")
  return cleaned.split(/\s+[|\-–—]\s+/)[0]?.trim() || cleaned;
}

function extractImageFromJsonLd(imageField: unknown): string | null {
  if (typeof imageField === "string") {
    return imageField;
  }
  if (Array.isArray(imageField)) {
    for (const item of imageField) {
      const found = extractImageFromJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  if (isRecord(imageField) && typeof imageField.url === "string") {
    return imageField.url;
  }
  return null;
}

function extractBrandFromJsonLd(brandField: unknown): string | null {
  if (typeof brandField === "string") {
    return brandField.trim() || null;
  }
  if (isRecord(brandField) && typeof brandField.name === "string") {
    return brandField.name.trim() || null;
  }
  return null;
}

function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === "string") {
    const cleaned = raw
      .replace(/[^\d.,]/g, "")
      .replace(/\.(?=\d{3}(?:\D|$))/g, "")
      .replace(",", ".");
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

function extractOfferInfo(offersField: unknown): {
  price: number | null;
  currency: string;
  inStock: boolean;
} {
  const offerObj = Array.isArray(offersField)
    ? offersField.find(isRecord)
    : isRecord(offersField)
      ? offersField
      : null;

  if (!offerObj) {
    return { price: null, currency: "BRL", inStock: true };
  }

  const price =
    parseNumericPrice(offerObj.price) ??
    parseNumericPrice(offerObj.lowPrice) ??
    null;

  const currency =
    typeof offerObj.priceCurrency === "string" && offerObj.priceCurrency.trim()
      ? offerObj.priceCurrency.trim().toUpperCase()
      : "BRL";

  const availability =
    typeof offerObj.availability === "string"
      ? offerObj.availability.toLowerCase()
      : "";
  const inStock = availability
    ? !availability.includes("outofstock") &&
      !availability.includes("discontinued")
    : true;

  return { price, currency, inStock };
}

function extractAdditionalProperties(
  productJsonLd: Record<string, unknown> | null
): MercadoLivreRawAttribute[] {
  if (!productJsonLd) return [];

  const attrs: MercadoLivreRawAttribute[] = [];
  const rawProps = productJsonLd.additionalProperty;

  if (Array.isArray(rawProps)) {
    rawProps.forEach((prop, idx) => {
      if (!isRecord(prop)) return;
      const name = typeof prop.name === "string" ? prop.name.trim() : "";
      const rawVal = prop.value;
      const value =
        typeof rawVal === "string" || typeof rawVal === "number"
          ? String(rawVal).trim()
          : "";
      if (name && value) {
        attrs.push({
          id: `JSONLD_${idx + 1}`,
          name,
          value_name: value,
        });
      }
    });
  }

  const extraFields: Array<[string, string]> = [
    ["model", "Modelo"],
    ["sku", "SKU"],
    ["color", "Cor"],
    ["weight", "Peso"],
    ["material", "Material"],
  ];

  for (const [field, label] of extraFields) {
    const val = productJsonLd[field];
    if (typeof val === "string" && val.trim()) {
      attrs.push({ id: field.toUpperCase(), name: label, value_name: val.trim() });
    } else if (isRecord(val) && typeof val.value !== "undefined") {
      const unit = typeof val.unitText === "string" ? ` ${val.unitText}` : "";
      attrs.push({
        id: field.toUpperCase(),
        name: label,
        value_name: `${String(val.value)}${unit}`.trim(),
      });
    }
  }

  return attrs;
}

function extractHtmlSpecPairs(html: string): MercadoLivreRawAttribute[] {
  const attrs: MercadoLivreRawAttribute[] = [];
  const seen = new Set<string>();

  const addPair = (rawKey: string, rawVal: string) => {
    const name = stripHtml(rawKey).replace(/:+$/, "").trim();
    const value = stripHtml(rawVal).trim();

    if (
      name.length < 2 ||
      name.length > 60 ||
      value.length < 1 ||
      value.length > 220
    ) {
      return;
    }

    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    attrs.push({
      id: `HTML_SPEC_${attrs.length + 1}`,
      name,
      value_name: value,
    });
  };

  // 1. Linhas de tabela técnica (<tr><th>Chave</th><td>Valor</td></tr> ou <td><td>)
  const trRegex =
    /<tr[^>]*>\s*<(th|td)[^>]*>([\s\S]*?)<\/\1>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(html)) !== null && attrs.length < 35) {
    addPair(trMatch[2] ?? "", trMatch[3] ?? "");
  }

  // 2. Listas de definição (<dt>Chave</dt><dd>Valor</dd>)
  const dlRegex = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let dlMatch: RegExpExecArray | null;
  while ((dlMatch = dlRegex.exec(html)) !== null && attrs.length < 35) {
    addPair(dlMatch[1] ?? "", dlMatch[2] ?? "");
  }

  return attrs;
}

function isBlockedOrChallengeHtml(html: string): boolean {
  const sample = html.slice(0, 8000).toLowerCase();
  return (
    sample.includes("just a moment...") ||
    sample.includes("cf-browser-verification") ||
    sample.includes("verify you are human") ||
    sample.includes("captcha") && sample.length < 4000
  );
}

/**
 * Extrai metadados e especificações de qualquer página pública de produto
 * (lojas brasileiras ou sites oficiais de fabricantes) via JSON-LD, OpenGraph
 * e tabelas técnicas HTML. Retorna null se a página bloquear ou não trouxer
 * dados suficientes, permitindo o fallback automático para o Gemini.
 */
export async function extractProductFromUrl(
  url: string
): Promise<UrlExtractedProductData | null> {
  if (!isHttpUrl(url)) {
    return null;
  }

  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ao acessar ${url}`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("xhtml")) {
    throw new Error(`Conteúdo não é HTML (${contentType})`);
  }

  const html = await response.text();
  if (!html || isBlockedOrChallengeHtml(html)) {
    throw new Error("Página protegida por verificação anti-bot/CAPTCHA");
  }

  const finalUrl = response.url || url;
  const jsonLd = extractJsonLdProduct(html);

  const name =
    (typeof jsonLd?.name === "string" ? decodeHtmlEntities(jsonLd.name) : null) ||
    extractMetaContent(html, "property", "og:title") ||
    extractMetaContent(html, "name", "twitter:title") ||
    extractPageTitle(html);

  if (!name || name.length < 3) {
    return null;
  }

  const brand =
    extractBrandFromJsonLd(jsonLd?.brand) ||
    extractMetaContent(html, "property", "product:brand") ||
    name.split(" ")[0] ||
    "Genérica";

  const rawCategory =
    (typeof jsonLd?.category === "string" ? jsonLd.category : null) ||
    extractMetaContent(html, "property", "product:category") ||
    "tecnologia";

  const imageUrl = resolveAbsoluteUrl(
    extractImageFromJsonLd(jsonLd?.image) ||
      extractMetaContent(html, "property", "og:image") ||
      extractMetaContent(html, "name", "twitter:image"),
    finalUrl
  );

  const offer = extractOfferInfo(jsonLd?.offers);
  const metaPrice = parseNumericPrice(
    extractMetaContent(html, "property", "product:price:amount") ||
      extractMetaContent(html, "property", "og:price:amount")
  );
  const price = offer.price ?? metaPrice;

  const description =
    (typeof jsonLd?.description === "string"
      ? decodeHtmlEntities(jsonLd.description)
      : null) ||
    extractMetaContent(html, "property", "og:description") ||
    extractMetaContent(html, "name", "description");

  const jsonLdAttrs = extractAdditionalProperties(jsonLd);
  const htmlAttrs = extractHtmlSpecPairs(html);

  const mergedAttrs: MercadoLivreRawAttribute[] = [];
  const seenNames = new Set<string>();

  for (const attr of [...jsonLdAttrs, ...htmlAttrs]) {
    const key = attr.name.toLowerCase();
    if (!seenNames.has(key)) {
      seenNames.add(key);
      mergedAttrs.push(attr);
    }
  }

  if (description && mergedAttrs.length < 15) {
    mergedAttrs.push({
      id: "PAGE_DESCRIPTION",
      name: "Descrição do fabricante/loja",
      value_name: description.slice(0, 400),
    });
  }

  return {
    source: "url_extractor",
    sourceId: slugify(new URL(finalUrl).hostname + "-" + name).slice(0, 80),
    name,
    brand,
    category: normalizeCategorySlug(rawCategory),
    imageUrl,
    affiliateUrl: finalUrl,
    inStock: offer.inStock,
    specsRaw: {
      source: "url_extractor",
      source_id: finalUrl,
      category_name: rawCategory,
      price,
      currency_id: offer.currency,
      permalink: finalUrl,
      attributes: mergedAttrs,
    },
  };
}
