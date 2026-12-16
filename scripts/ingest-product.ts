import { config as loadEnv } from "dotenv";
import path from "node:path";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import { generateProductAiProfile } from "../lib/gemini/service";
import { slugify } from "../lib/utils";
import type { MercadoLivreRawAttribute, SpecsRaw } from "../types/database";

// Carrega .env.local (prioridade) e .env
loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface CliOptions {
  input: string;
  categoryOverride?: string;
  affiliateOverride?: string;
  slugOverride?: string;
}

interface MercadoLivreAttributeResponse {
  id?: string;
  name?: string;
  value_name?: string | null;
}

interface MercadoLivrePicture {
  url?: string;
  secure_url?: string;
}

interface MercadoLivreCatalogProduct {
  id: string;
  name: string;
  domain_id?: string;
  permalink?: string;
  status?: string;
  pictures?: MercadoLivrePicture[];
  attributes?: MercadoLivreAttributeResponse[];
  buy_box_winner?: {
    price?: number;
    currency_id?: string;
    item_id?: string;
  } | null;
}

interface MercadoLivreItem {
  id: string;
  title: string;
  category_id?: string;
  price?: number;
  currency_id?: string;
  available_quantity?: number;
  permalink?: string;
  thumbnail?: string;
  pictures?: MercadoLivrePicture[];
  attributes?: MercadoLivreAttributeResponse[];
}

interface ExtractedProductData {
  sourceId: string;
  name: string;
  brand: string;
  category: string;
  imageUrl: string | null;
  affiliateUrl: string | null;
  inStock: boolean;
  specsRaw: SpecsRaw;
}

function parseCliArgs(argv: string[]): CliOptions {
  const positional: string[] = [];
  let categoryOverride: string | undefined;
  let affiliateOverride: string | undefined;
  let slugOverride: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--category" && argv[i + 1]) {
      categoryOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--affiliate" && argv[i + 1]) {
      affiliateOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--slug" && argv[i + 1]) {
      slugOverride = argv[i + 1];
      i += 1;
    } else if (!arg.startsWith("--")) {
      positional.push(arg);
    }
  }

  const input = positional.join(" ").trim();
  if (!input) {
    console.error(
      [
        "Uso: npm run ingest -- <ID_MLB_ou_termo_de_busca> [--category <slug>] [--affiliate <url>] [--slug <slug>]",
        'Exemplos:',
        '  npm run ingest -- MLB36977199',
        '  npm run ingest -- "Samsung Galaxy A55 256GB" --category smartphones',
      ].join("\n")
    );
    process.exit(1);
  }

  return { input, categoryOverride, affiliateOverride, slugOverride };
}

function buildMlHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "ReviewsSiteIngest/1.0",
  };
  if (process.env.MERCADOLIBRE_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.MERCADOLIBRE_ACCESS_TOKEN}`;
  }
  return headers;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { headers: buildMlHeaders() });
  if (!response.ok) {
    return null;
  }
  return (await response.json()) as T;
}

function normalizeAttributes(
  raw?: MercadoLivreAttributeResponse[]
): MercadoLivreRawAttribute[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((attr) => Boolean(attr.name && attr.value_name))
    .map((attr) => ({
      id: attr.id,
      name: String(attr.name),
      value_name: attr.value_name ?? null,
    }));
}

function extractBrand(attributes: MercadoLivreRawAttribute[], name: string): string {
  const brandAttr = attributes.find(
    (attr) =>
      attr.id === "BRAND" || attr.name.toLowerCase() === "marca"
  );
  if (brandAttr?.value_name) {
    return brandAttr.value_name.trim();
  }
  return name.split(" ")[0] || "Genérica";
}

function normalizeCategorySlug(rawCategory: string): string {
  const normalized = slugify(rawCategory);
  if (normalized.includes("celular") || normalized.includes("smartphone")) {
    return "smartphones";
  }
  if (normalized.includes("notebook") || normalized.includes("laptop")) {
    return "notebooks";
  }
  if (normalized.includes("fone") || normalized.includes("headphone") || normalized.includes("earphone")) {
    return "fones-de-ouvido";
  }
  if (normalized.includes("smartwatch") || normalized.includes("relogio")) {
    return "smartwatches";
  }
  if (normalized.includes("tablet")) {
    return "tablets";
  }
  if (normalized.includes("monitor")) {
    return "monitores";
  }
  if (normalized.includes("tv") || normalized.includes("televisor")) {
    return "smart-tvs";
  }
  return normalized || "tecnologia";
}

function upgradeMlImageUrl(url?: string | null): string | null {
  if (!url) return null;
  return url
    .replace(/^http:\/\//i, "https://")
    .replace(/-I\.jpg$/i, "-O.jpg");
}

async function resolveCategoryName(categoryId?: string): Promise<string> {
  if (!categoryId) return "tecnologia";
  const data = await fetchJson<{ name?: string }>(
    `https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}`
  );
  return data?.name || "tecnologia";
}

async function fetchFromCatalogProduct(
  productId: string
): Promise<ExtractedProductData | null> {
  const catalog = await fetchJson<MercadoLivreCatalogProduct>(
    `https://api.mercadolibre.com/products/${encodeURIComponent(productId)}`
  );

  if (!catalog || !catalog.name) {
    return null;
  }

  const attributes = normalizeAttributes(catalog.attributes);
  const brand = extractBrand(attributes, catalog.name);
  const rawCategory = catalog.domain_id
    ? catalog.domain_id.replace(/^MLB-/i, "").replace(/_/g, " ")
    : "tecnologia";
  const imageUrl = upgradeMlImageUrl(
    catalog.pictures?.[0]?.secure_url || catalog.pictures?.[0]?.url
  );

  return {
    sourceId: catalog.id,
    name: catalog.name.trim(),
    brand,
    category: normalizeCategorySlug(rawCategory),
    imageUrl,
    affiliateUrl: catalog.permalink ?? null,
    inStock: catalog.status !== "inactive",
    specsRaw: {
      source: "mercadolivre_catalog",
      source_id: catalog.id,
      category_id: catalog.domain_id,
      category_name: rawCategory,
      price: catalog.buy_box_winner?.price ?? null,
      currency_id: catalog.buy_box_winner?.currency_id ?? "BRL",
      permalink: catalog.permalink ?? null,
      attributes,
    },
  };
}

async function fetchFromItem(
  itemId: string
): Promise<ExtractedProductData | null> {
  const item = await fetchJson<MercadoLivreItem>(
    `https://api.mercadolibre.com/items/${encodeURIComponent(itemId)}`
  );

  if (!item || !item.title) {
    return null;
  }

  const attributes = normalizeAttributes(item.attributes);
  const brand = extractBrand(attributes, item.title);
  const categoryName = await resolveCategoryName(item.category_id);
  const imageUrl = upgradeMlImageUrl(
    item.pictures?.[0]?.secure_url ||
      item.pictures?.[0]?.url ||
      item.thumbnail
  );

  return {
    sourceId: item.id,
    name: item.title.trim(),
    brand,
    category: normalizeCategorySlug(categoryName),
    imageUrl,
    affiliateUrl: item.permalink ?? null,
    inStock: (item.available_quantity ?? 1) > 0,
    specsRaw: {
      source: "mercadolivre_item",
      source_id: item.id,
      category_id: item.category_id,
      category_name: categoryName,
      price: item.price ?? null,
      currency_id: item.currency_id ?? "BRL",
      permalink: item.permalink ?? null,
      attributes,
    },
  };
}

async function fetchMercadoLivreProduct(
  input: string
): Promise<ExtractedProductData> {
  const idMatch = input.match(/^(MLB)-?(\d+)$/i);

  if (idMatch) {
    const normalizedId = `MLB${idMatch[2]}`;
    console.log(`[ML] Consultando produto pelo ID ${normalizedId}...`);

    const catalogData = await fetchFromCatalogProduct(normalizedId);
    if (catalogData) return catalogData;

    const itemData = await fetchFromItem(normalizedId);
    if (itemData) return itemData;

    throw new Error(
      `Não foi possível encontrar o produto/item "${normalizedId}" na API do Mercado Livre.`
    );
  }

  console.log(`[ML] Buscando termo "${input}" no catálogo do Mercado Livre...`);

  const catalogSearch = await fetchJson<{
    results?: Array<{ id: string }>;
  }>(
    `https://api.mercadolibre.com/products/search?site_id=MLB&status=active&q=${encodeURIComponent(
      input
    )}&limit=1`
  );

  const firstCatalogId = catalogSearch?.results?.[0]?.id;
  if (firstCatalogId) {
    const catalogData = await fetchFromCatalogProduct(firstCatalogId);
    if (catalogData) return catalogData;
  }

  console.log("[ML] Nenhum item no catálogo oficial; buscando em anúncios MLB...");
  const itemSearch = await fetchJson<{
    results?: Array<{ id: string }>;
  }>(
    `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(
      input
    )}&limit=1`
  );

  const firstItemId = itemSearch?.results?.[0]?.id;
  if (firstItemId) {
    const itemData = await fetchFromItem(firstItemId);
    if (itemData) return itemData;
  }

  throw new Error(
    `Nenhum resultado encontrado no Mercado Livre para "${input}". Se a API estiver limitando requisições anônimas, defina MERCADOLIBRE_ACCESS_TOKEN no .env.local.`
  );
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));

  const extracted = await fetchMercadoLivreProduct(options.input);
  const category = options.categoryOverride
    ? slugify(options.categoryOverride)
    : extracted.category;
  const slug = options.slugOverride
    ? slugify(options.slugOverride)
    : slugify(extracted.name);
  const affiliateUrl = options.affiliateOverride || extracted.affiliateUrl;

  console.log(`[ML] Produto encontrado: ${extracted.name} (${extracted.brand})`);
  console.log(
    `[ML] Atributos coletados: ${extracted.specsRaw.attributes?.length ?? 0} | Categoria: ${category}`
  );
  console.log("[Gemini] Gerando perfil traduzido para compradores iniciantes...");

  const aiProfile = await generateProductAiProfile({
    name: extracted.name,
    brand: extracted.brand,
    category,
    specsRaw: extracted.specsRaw,
  });

  console.log("[Supabase] Salvando (upsert) na tabela products...");
  const supabase = getSupabaseAdminClient();

  const { data, error } = await supabase
    .from("products")
    .upsert(
      {
        slug,
        name: extracted.name,
        brand: extracted.brand,
        category,
        image_url: extracted.imageUrl,
        affiliate_url: affiliateUrl,
        in_stock: extracted.inStock,
        specs_raw: extracted.specsRaw,
        ai_profile: aiProfile,
      },
      { onConflict: "slug" }
    )
    .select("id, slug, name, category")
    .single();

  if (error || !data) {
    throw new Error(
      `Erro no upsert do Supabase: ${error?.message ?? "resposta vazia"}`
    );
  }

  console.log("--------------------------------------------------");
  console.log("Ingestão concluída com sucesso!");
  console.log(`ID:        ${data.id}`);
  console.log(`Produto:   ${data.name}`);
  console.log(`Categoria: ${data.category}`);
  console.log(`URL:       /produto/${data.slug}`);
  console.log(`Resumo IA: ${aiProfile.one_liner}`);
  console.log("--------------------------------------------------");
}

main().catch((err) => {
  console.error("[Erro na ingestão]", err instanceof Error ? err.message : err);
  process.exit(1);
});
