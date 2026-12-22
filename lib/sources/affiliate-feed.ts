import fs from "node:fs";
import path from "node:path";
import { normalizeGtin } from "@/lib/sources/icecat";
import { isHttpUrl, normalizeCategorySlug } from "@/lib/sources/url-extractor";

export interface AffiliateFeedOffer {
  name: string;
  brand: string;
  category: string;
  gtin: string | null;
  productCode: string | null;
  price: number | null;
  inStock: boolean;
  affiliateUrl: string | null;
  imageUrl: string | null;
  merchantName: string | null;
  description: string | null;
}

type RawRecord = Record<string, string>;

function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePrice(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[^\d.,]/g, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseStock(raw?: string): boolean {
  if (!raw) return true;
  const lower = raw.trim().toLowerCase();
  if (
    lower === "0" ||
    lower === "false" ||
    lower === "no" ||
    lower === "nao" ||
    lower === "não" ||
    lower.includes("out of stock") ||
    lower.includes("outofstock") ||
    lower.includes("indisponivel") ||
    lower.includes("indisponível")
  ) {
    return false;
  }
  return true;
}

function pickField(record: RawRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = record[key];
    if (val && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function normalizeFeedRecord(raw: RawRecord): AffiliateFeedOffer | null {
  // Normaliza todas as chaves para lowercase
  const record: RawRecord = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === "string") {
      record[key.toLowerCase().trim()] = val.trim();
    } else if (typeof val === "number" || typeof val === "boolean") {
      record[key.toLowerCase().trim()] = String(val);
    }
  }

  const name = pickField(record, [
    "product_name",
    "title",
    "name",
    "nome",
    "offer_name",
    "g:title",
  ]);
  if (!name || name.length < 3) return null;

  const brand =
    pickField(record, [
      "brand_name",
      "brand",
      "marca",
      "manufacturer",
      "g:brand",
    ]) ||
    name.split(" ")[0] ||
    "Genérica";

  const rawCategory =
    pickField(record, [
      "category_name",
      "merchant_category",
      "category",
      "categoria",
      "merchant_product_category_path",
      "g:product_type",
    ]) || "tecnologia";

  const gtin = normalizeGtin(
    pickField(record, [
      "ean",
      "gtin",
      "gtin13",
      "upc",
      "product_gtin",
      "g:gtin",
    ])
  );

  const productCode =
    pickField(record, [
      "mpn",
      "model_number",
      "part_number",
      "product_code",
      "sku",
      "g:mpn",
    ]) || null;

  const price = parsePrice(
    pickField(record, [
      "search_price",
      "store_price",
      "sale_price",
      "discount_price",
      "price",
      "preco",
      "g:sale_price",
      "g:price",
    ])
  );

  const inStock = parseStock(
    pickField(record, [
      "in_stock",
      "stock_status",
      "availability",
      "disponivel",
      "g:availability",
    ])
  );

  const affiliateUrl =
    pickField(record, [
      "aw_deep_link",
      "merchant_deep_link",
      "affiliate_url",
      "deep_link",
      "link",
      "url",
      "g:link",
    ]) || null;

  const imageUrl =
    pickField(record, [
      "aw_image_url",
      "merchant_image_url",
      "large_image",
      "image_url",
      "image",
      "thumbnail",
      "g:image_link",
    ]) || null;

  const merchantName =
    pickField(record, [
      "merchant_name",
      "advertiser_name",
      "store_name",
      "loja",
    ]) || null;

  const description =
    pickField(record, [
      "description",
      "product_short_description",
      "descricao",
      "g:description",
    ]) || null;

  return {
    name,
    brand,
    category: normalizeCategorySlug(rawCategory),
    gtin,
    productCode,
    price,
    inStock,
    affiliateUrl,
    imageUrl,
    merchantName,
    description,
  };
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }

  fields.push(current.trim());
  return fields;
}

function parseDelimitedFeed(content: string): RawRecord[] {
  const cleaned = content.replace(/^\uFEFF/, "");
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const tabCount = (headerLine.match(/\t/g) ?? []).length;
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const pipeCount = (headerLine.match(/\|/g) ?? []).length;

  let delimiter = ",";
  if (tabCount > commaCount && tabCount >= semiCount) delimiter = "\t";
  else if (pipeCount > commaCount && pipeCount >= semiCount) delimiter = "|";
  else if (semiCount > commaCount) delimiter = ";";

  const headers = parseDelimitedLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().trim()
  );

  const records: RawRecord[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const values = parseDelimitedLine(lines[i], delimiter);
    const row: RawRecord = {};
    headers.forEach((header, idx) => {
      if (values[idx]) {
        row[header] = values[idx];
      }
    });
    records.push(row);
  }

  return records;
}

function parseXmlFeed(content: string): RawRecord[] {
  const itemRegex = /<(prod|product|offer|item)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const fieldRegex = /<([a-z0-9:_-]+)\b[^>]*>([\s\S]*?)<\/\1>/gi;

  const records: RawRecord[] = [];
  let itemMatch: RegExpExecArray | null;

  while ((itemMatch = itemRegex.exec(content)) !== null) {
    const block = itemMatch[2] ?? "";
    const row: RawRecord = {};
    let fieldMatch: RegExpExecArray | null;
    fieldRegex.lastIndex = 0;

    while ((fieldMatch = fieldRegex.exec(block)) !== null) {
      const tag = fieldMatch[1]?.toLowerCase().trim();
      const rawVal = fieldMatch[2] ?? "";
      // Ignora tags aninhadas complexas; captura folhas de texto/CDATA
      if (tag && !/<[a-z]/i.test(rawVal.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, ""))) {
        const val = decodeXmlEntities(rawVal);
        if (val && !row[tag]) {
          row[tag] = val;
        }
      }
    }

    if (Object.keys(row).length > 0) {
      records.push(row);
    }
  }

  return records;
}

/**
 * Carrega e normaliza um feed de afiliados (Awin, Lomadee, Google Shopping XML,
 * CSV, TSV ou JSON) a partir de um arquivo local ou URL direta.
 */
export async function loadAffiliateFeed(
  sourcePathOrUrl: string
): Promise<AffiliateFeedOffer[]> {
  let content = "";
  let hintExt = "";

  if (isHttpUrl(sourcePathOrUrl)) {
    const response = await fetch(sourcePathOrUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
      headers: {
        Accept: "application/json,application/xml,text/xml,text/csv,*/*",
        "User-Agent": "ComparaTechFeedImporter/1.0",
      },
    });

    if (!response.ok) {
      throw new Error(
        `Falha ao baixar feed (${response.status}): ${sourcePathOrUrl}`
      );
    }
    content = await response.text();
    const ct = (response.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("json")) hintExt = ".json";
    else if (ct.includes("xml")) hintExt = ".xml";
    else hintExt = ".csv";
  } else {
    const resolved = path.resolve(process.cwd(), sourcePathOrUrl);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Arquivo de feed não encontrado: ${resolved}`);
    }
    content = fs.readFileSync(resolved, "utf-8");
    hintExt = path.extname(resolved).toLowerCase();
  }

  const trimmed = content.trim();
  if (!trimmed) return [];

  let rawRecords: RawRecord[] = [];
  if (hintExt === ".json" || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      rawRecords = parsed as RawRecord[];
    } else if (typeof parsed === "object" && parsed !== null) {
      const obj = parsed as Record<string, unknown>;
      const list = obj.products ?? obj.offers ?? obj.items ?? obj.data;
      if (Array.isArray(list)) {
        rawRecords = list as RawRecord[];
      }
    }
  } else if (hintExt === ".xml" || trimmed.startsWith("<")) {
    rawRecords = parseXmlFeed(trimmed);
  } else {
    rawRecords = parseDelimitedFeed(trimmed);
  }

  return rawRecords
    .map(normalizeFeedRecord)
    .filter((offer): offer is AffiliateFeedOffer => offer !== null);
}
