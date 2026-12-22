import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import {
  generateCompleteProductWithAi,
  generateProductAiProfile,
  researchProductWithGemini,
} from "../lib/gemini/service";
import {
  extractProductFromUrl,
  isHttpUrl,
  normalizeCategorySlug,
  type ExtractedProductData,
} from "../lib/sources/url-extractor";
import {
  fetchIcecatProduct,
  hasIcecatCredentials,
  normalizeGtin,
} from "../lib/sources/icecat";
import { findProductImageUrl } from "../lib/sources/image-finder";
import { slugify } from "../lib/utils";
import type { AiProfile, MercadoLivreRawAttribute } from "../types/database";

// Carrega .env.local (prioridade) e .env
loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

type SourceMode = "auto" | "icecat" | "url" | "gemini";

interface IngestItemOptions {
  input: string;
  source: SourceMode;
  gtin?: string;
  brand?: string;
  productCode?: string;
  categoryOverride?: string;
  affiliateOverride?: string;
  imageOverride?: string;
  slugOverride?: string;
}

interface ParsedCliArgs {
  filePath?: string;
  singleItem?: IngestItemOptions;
  defaultSource: SourceMode;
  delayMs: number;
  skipExisting: boolean;
  onlyCategory?: string;
  limit?: number;
}

interface BatchRecord {
  input?: string;
  url?: string;
  name?: string;
  gtin?: string;
  ean?: string;
  brand?: string;
  code?: string;
  product_code?: string;
  category?: string;
  affiliate?: string;
  affiliate_url?: string;
  image?: string;
  image_url?: string;
  slug?: string;
  source?: string;
}

interface ResolvedProductWithOptionalProfile {
  extracted: ExtractedProductData;
  precomputedAiProfile?: AiProfile;
}

function parseSourceMode(raw?: string): SourceMode {
  const val = raw?.trim().toLowerCase();
  if (!val || val === "auto") return "auto";
  if (val === "icecat" || val === "url" || val === "gemini") return val;
  throw new Error(
    `Valor inválido para --source: "${raw}". Use: auto, icecat, url ou gemini.`
  );
}

function printUsage(): void {
  console.error(
    [
      "Uso (produto único):",
      "  npm run ingest -- <URL_do_produto_ou_nome> [opções]",
      "",
      "Uso (em lote via JSON ou CSV):",
      "  npm run ingest:batch -- data/catalog-br.json --skip-existing",
      "  npm run ingest:batch -- data/catalog-br.json --only-category notebooks --skip-existing",
      "",
      "Opções:",
      "  --file <caminho>                 Importa uma lista de produtos (.json ou .csv)",
      "  --source <auto|icecat|url|gemini> Fonte (padrão: auto = Icecat -> URL -> IA)",
      "  --gtin <ean>                     Código de barras EAN/GTIN para buscar no Open Icecat",
      "  --brand <marca> --code <sku>     Marca + código do fabricante para buscar no Open Icecat",
      "  --category <slug>                Força a categoria (ex: smartphones, notebooks)",
      "  --only-category <slug>      No modo lote, importa apenas itens desta categoria",
      "  --skip-existing             Pula itens cujo slug já exista no Supabase",
      "  --limit <n>                 No modo lote, limita a quantidade de novos itens importados por execução",
      "  --affiliate <url>           Define o link de afiliado",
      "  --image <url>               Define manualmente a URL da imagem",
      "  --slug <slug>               Define manualmente o slug do produto",
      "  --delay <ms>                Pausa entre itens no modo lote (padrão: 4000)",
    ].join("\n")
  );
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const positional: string[] = [];
  let filePath: string | undefined;
  let source: SourceMode = "auto";
  let categoryOverride: string | undefined;
  let onlyCategory: string | undefined;
  let gtin: string | undefined;
  let brand: string | undefined;
  let productCode: string | undefined;
  let affiliateOverride: string | undefined;
  let imageOverride: string | undefined;
  let slugOverride: string | undefined;
  let delayMs = 4000;
  let skipExisting = false;
  let limit: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--file" && argv[i + 1]) {
      filePath = argv[i + 1];
      i += 1;
    } else if (arg === "--source" && argv[i + 1]) {
      source = parseSourceMode(argv[i + 1]);
      i += 1;
    } else if (arg === "--category" && argv[i + 1]) {
      categoryOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--only-category" && argv[i + 1]) {
      onlyCategory = normalizeCategorySlug(argv[i + 1]);
      i += 1;
    } else if ((arg === "--gtin" || arg === "--ean") && argv[i + 1]) {
      gtin = argv[i + 1];
      i += 1;
    } else if (arg === "--brand" && argv[i + 1]) {
      brand = argv[i + 1];
      i += 1;
    } else if (arg === "--code" && argv[i + 1]) {
      productCode = argv[i + 1];
      i += 1;
    } else if (arg === "--skip-existing") {
      skipExisting = true;
    } else if (arg === "--limit" && argv[i + 1]) {
      const parsedLimit = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsedLimit) && parsedLimit > 0) {
        limit = parsedLimit;
      }
      i += 1;
    } else if (arg === "--affiliate" && argv[i + 1]) {
      affiliateOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--image" && argv[i + 1]) {
      imageOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--slug" && argv[i + 1]) {
      slugOverride = argv[i + 1];
      i += 1;
    } else if (arg === "--delay" && argv[i + 1]) {
      const parsedDelay = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsedDelay) && parsedDelay >= 0) {
        delayMs = parsedDelay;
      }
      i += 1;
    } else if (!arg.startsWith("--")) {
      positional.push(arg);
    }
  }

  if (filePath) {
    return {
      filePath,
      defaultSource: source,
      delayMs,
      skipExisting,
      onlyCategory,
      limit,
    };
  }

  const input =
    positional.join(" ").trim() ||
    gtin ||
    (brand && productCode ? `${brand} ${productCode}` : "");
  if (!input) {
    printUsage();
    process.exit(1);
  }

  return {
    defaultSource: source,
    delayMs,
    skipExisting,
    onlyCategory,
    singleItem: {
      input,
      source,
      gtin: gtin || normalizeGtin(input) || undefined,
      brand,
      productCode,
      categoryOverride,
      affiliateOverride,
      imageOverride,
      slugOverride,
    },
  };
}

function parseCsvLine(line: string, delimiter: string): string[] {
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

function parseCsvContent(rawContent: string): BatchRecord[] {
  const cleaned = rawContent.replace(/^\uFEFF/, "");
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  if (lines.length < 2) {
    return [];
  }

  const headerLine = lines[0];
  const semicolonCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semicolonCount > commaCount ? ";" : ",";

  const headers = parseCsvLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().trim()
  );

  const records: BatchRecord[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const values = parseCsvLine(lines[i], delimiter);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      if (values[idx]) {
        row[header] = values[idx];
      }
    });
    records.push(row as BatchRecord);
  }

  return records;
}

function loadBatchItems(
  filePath: string,
  defaultSource: SourceMode
): IngestItemOptions[] {
  const resolved = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Arquivo não encontrado: ${resolved}`);
  }

  const rawContent = fs.readFileSync(resolved, "utf-8");
  const ext = path.extname(resolved).toLowerCase();

  let records: BatchRecord[];
  if (ext === ".json") {
    const parsed: unknown = JSON.parse(rawContent);
    if (!Array.isArray(parsed)) {
      throw new Error(
        "O arquivo JSON de lote deve conter um array de objetos de produto."
      );
    }
    records = parsed as BatchRecord[];
  } else if (ext === ".csv") {
    records = parseCsvContent(rawContent);
  } else {
    throw new Error(
      `Extensão não suportada (${ext}). Use um arquivo .json ou .csv.`
    );
  }

  return records
    .map((rec): IngestItemOptions | null => {
      const gtin = normalizeGtin(rec.gtin || rec.ean) || undefined;
      const brand = rec.brand?.trim() || undefined;
      const productCode = (rec.product_code || rec.code)?.trim() || undefined;
      const input = (
        rec.url ||
        rec.input ||
        rec.name ||
        gtin ||
        (brand && productCode ? `${brand} ${productCode}` : "")
      ).trim();
      if (!input) return null;

      return {
        input,
        source: rec.source ? parseSourceMode(rec.source) : defaultSource,
        gtin,
        brand,
        productCode,
        categoryOverride: rec.category?.trim() || undefined,
        affiliateOverride:
          (rec.affiliate || rec.affiliate_url)?.trim() || undefined,
        imageOverride: (rec.image || rec.image_url)?.trim() || undefined,
        slugOverride: rec.slug?.trim() || undefined,
      };
    })
    .filter((item): item is IngestItemOptions => item !== null);
}

function mergeAttributes(
  primary: MercadoLivreRawAttribute[],
  secondary: MercadoLivreRawAttribute[]
): MercadoLivreRawAttribute[] {
  const merged: MercadoLivreRawAttribute[] = [];
  const seen = new Set<string>();

  for (const attr of [...primary, ...secondary]) {
    const key = attr.name.trim().toLowerCase();
    if (!key || !attr.value_name?.trim() || seen.has(key)) continue;
    seen.add(key);
    merged.push(attr);
  }

  return merged;
}

async function fetchFromAiSingleCall(
  options: IngestItemOptions
): Promise<ResolvedProductWithOptionalProfile> {
  console.log(
    `[IA] Gerando ficha técnica + perfil traduzido em 1 chamada para "${options.input}"...`
  );

  const complete = await generateCompleteProductWithAi({
    query: options.input,
    categoryHint: options.categoryOverride,
  });

  const affiliateFallback = isHttpUrl(options.input) ? options.input : null;

  return {
    extracted: {
      source: "gemini_fallback",
      sourceId: slugify(complete.name),
      name: complete.name,
      brand: complete.brand,
      category: normalizeCategorySlug(complete.category),
      imageUrl: null,
      affiliateUrl: affiliateFallback,
      inStock: true,
      specsRaw: {
        source: "gemini_fallback",
        source_id: slugify(complete.name),
        category_name: complete.category,
        price: complete.price,
        currency_id: "BRL",
        permalink: affiliateFallback,
        attributes: complete.attributes,
      },
    },
    precomputedAiProfile: complete.aiProfile,
  };
}

async function resolveProductData(
  options: IngestItemOptions
): Promise<ResolvedProductWithOptionalProfile> {
  if (options.source === "gemini") {
    return fetchFromAiSingleCall(options);
  }

  const hasIcecatLookup = Boolean(
    options.gtin || (options.brand && options.productCode)
  );

  // 1. Open Icecat (ficha técnica oficial + foto autorizada do fabricante)
  if (hasIcecatLookup && (options.source === "auto" || options.source === "icecat")) {
    if (hasIcecatCredentials()) {
      console.log(
        `[Icecat] Consultando ficha oficial (${
          options.gtin || `${options.brand} ${options.productCode}`
        })...`
      );
      const icecatData = await fetchIcecatProduct({
        gtin: options.gtin,
        brand: options.brand,
        productCode: options.productCode,
      });

      if (icecatData) {
        return { extracted: icecatData };
      }

      if (options.source === "icecat") {
        throw new Error(
          `Produto não encontrado no Open Icecat para "${
            options.gtin || `${options.brand} ${options.productCode}`
          }".`
        );
      }
      console.warn(
        "[Icecat] Produto não está no catálogo aberto do Icecat; tentando próxima fonte..."
      );
    } else if (options.source === "icecat") {
      throw new Error(
        "Modo --source icecat exige ICECAT_USERNAME no .env.local (cadastre-se grátis em https://icecat.biz)."
      );
    }
  } else if (options.source === "icecat") {
    throw new Error(
      "Modo --source icecat exige --gtin <EAN> ou --brand <marca> --code <SKU>."
    );
  }

  const inputIsUrl = isHttpUrl(options.input);

  if (inputIsUrl) {
    console.log(
      `[URL] Extraindo metadados e ficha técnica de ${options.input}...`
    );
    try {
      const urlData = await extractProductFromUrl(options.input);
      if (urlData) {
        const attrCount = urlData.specsRaw.attributes?.length ?? 0;

        if (options.source === "auto" && attrCount < 5) {
          console.log(
            `[URL] Página retornou ${attrCount} atributos. Enriquecendo ficha técnica com IA...`
          );
          try {
            const enriched = await researchProductWithGemini({
              query: urlData.name,
              categoryHint: options.categoryOverride || urlData.category,
            });
            return {
              extracted: {
                ...urlData,
                brand:
                  urlData.brand && urlData.brand !== "Genérica"
                    ? urlData.brand
                    : enriched.brand,
                category:
                  urlData.category !== "tecnologia"
                    ? urlData.category
                    : normalizeCategorySlug(enriched.category),
                specsRaw: {
                  ...urlData.specsRaw,
                  price: urlData.specsRaw.price ?? enriched.price,
                  attributes: mergeAttributes(
                    urlData.specsRaw.attributes ?? [],
                    enriched.attributes
                  ),
                },
              },
            };
          } catch (enrichErr) {
            console.warn(
              "[IA] Não foi possível enriquecer specs adicionais; seguindo com dados da URL:",
              enrichErr instanceof Error ? enrichErr.message : String(enrichErr)
            );
          }
        }

        return { extracted: urlData };
      }

      console.warn(
        "[URL] Página não retornou dados estruturados suficientes."
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (options.source === "url") {
        throw err;
      }
      console.warn(
        `[URL] Não foi possível extrair da página (${message}). Acionando fallback IA...`
      );
    }

    if (options.source === "url") {
      throw new Error(
        `Não foi possível extrair os dados do produto em ${options.input}.`
      );
    }
  } else if (options.source === "url") {
    throw new Error(
      `Modo --source url exige uma URL válida (http:// ou https://). Recebido: "${options.input}"`
    );
  }

  return fetchFromAiSingleCall(options);
}

async function fetchExistingSlugs(): Promise<Set<string>> {
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.from("products").select("slug");
  if (error || !data) {
    return new Set();
  }
  return new Set(data.map((row) => row.slug));
}

async function ingestSingleProduct(
  options: IngestItemOptions,
  existingSlugs?: Set<string>
): Promise<"ingested" | "skipped"> {
  const candidateSlug = options.slugOverride
    ? slugify(options.slugOverride)
    : !isHttpUrl(options.input)
      ? slugify(options.input)
      : null;

  if (existingSlugs && candidateSlug && existingSlugs.has(candidateSlug)) {
    console.log(`[Pulado] Produto já cadastrado no Supabase: /produto/${candidateSlug}`);
    return "skipped";
  }

  const { extracted, precomputedAiProfile } = await resolveProductData(options);

  const category = options.categoryOverride
    ? normalizeCategorySlug(options.categoryOverride)
    : extracted.category;
  const slug = options.slugOverride
    ? slugify(options.slugOverride)
    : slugify(extracted.name);
  const amazonTag = process.env.AMAZON_PARTNER_TAG?.trim();
  const autoAmazonAffiliate = amazonTag
    ? `https://www.amazon.com.br/s?k=${encodeURIComponent(
        extracted.name
      )}&tag=${encodeURIComponent(amazonTag)}`
    : null;
  const affiliateUrl =
    options.affiliateOverride || extracted.affiliateUrl || autoAmazonAffiliate;
  let imageUrl = options.imageOverride || extracted.imageUrl;

  if (!imageUrl) {
    const foundImage = await findProductImageUrl({
      name: extracted.name,
      brand: extracted.brand,
      category,
      icecatId:
        typeof extracted.specsRaw.icecat_id === "string"
          ? extracted.specsRaw.icecat_id
          : null,
      gtin:
        typeof extracted.specsRaw.gtin === "string"
          ? extracted.specsRaw.gtin
          : null,
      productCode:
        typeof extracted.specsRaw.product_code === "string"
          ? extracted.specsRaw.product_code
          : null,
      source: "authorized",
    });
    if (foundImage) {
      imageUrl = foundImage.url;
      if (foundImage.icecatId && !extracted.specsRaw.icecat_id) {
        extracted.specsRaw.icecat_id = foundImage.icecatId;
      }
      if (foundImage.gtin && !extracted.specsRaw.gtin) {
        extracted.specsRaw.gtin = foundImage.gtin;
      }
      if (foundImage.productCode && !extracted.specsRaw.product_code) {
        extracted.specsRaw.product_code = foundImage.productCode;
      }
      console.log(`[Imagem] URL autorizada encontrada via ${foundImage.source}.`);
    }
  }

  if (existingSlugs && existingSlugs.has(slug)) {
    console.log(`[Pulado] Produto já cadastrado no Supabase: /produto/${slug}`);
    return "skipped";
  }

  console.log(
    `[Ingestão] Fonte: ${extracted.source} | Produto: ${extracted.name} (${extracted.brand})`
  );
  console.log(
    `[Ingestão] Atributos coletados: ${extracted.specsRaw.attributes?.length ?? 0} | Categoria: ${category}`
  );

  let aiProfile: AiProfile;
  if (precomputedAiProfile) {
    aiProfile = precomputedAiProfile;
  } else {
    console.log("[IA] Gerando perfil traduzido para compradores iniciantes...");
    aiProfile = await generateProductAiProfile({
      name: extracted.name,
      brand: extracted.brand,
      category,
      specsRaw: extracted.specsRaw,
    });
  }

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
        image_url: imageUrl,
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

  existingSlugs?.add(data.slug);

  console.log("--------------------------------------------------");
  console.log("Ingestão concluída com sucesso!");
  console.log(`Fonte:     ${extracted.source}`);
  console.log(`Produto:   ${data.name}`);
  console.log(`Categoria: ${data.category}`);
  console.log(`URL:       /produto/${data.slug}`);
  console.log(`Resumo IA: ${aiProfile.one_liner}`);
  console.log("--------------------------------------------------");

  return "ingested";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  const existingSlugs = parsed.skipExisting
    ? await fetchExistingSlugs()
    : undefined;

  if (parsed.singleItem) {
    await ingestSingleProduct(parsed.singleItem, existingSlugs);
    return;
  }

  if (!parsed.filePath) {
    printUsage();
    process.exit(1);
  }

  let items = loadBatchItems(parsed.filePath, parsed.defaultSource);

  if (parsed.onlyCategory) {
    items = items.filter(
      (item) =>
        item.categoryOverride &&
        normalizeCategorySlug(item.categoryOverride) === parsed.onlyCategory
    );
  }

  if (items.length === 0) {
    throw new Error(
      parsed.onlyCategory
        ? `Nenhum item encontrado na categoria "${parsed.onlyCategory}" em "${parsed.filePath}".`
        : "Nenhum item válido encontrado no arquivo de lote."
    );
  }

  console.log(
    `[Lote] Iniciando ingestão de ${items.length} produto(s) de "${parsed.filePath}"${
      parsed.skipExisting ? " (pulando já cadastrados)" : ""
    }...`
  );

  let succeeded = 0;
  let skipped = 0;
  const failures: Array<{ input: string; error: string }> = [];

  for (let i = 0; i < items.length; i += 1) {
    if (parsed.limit && succeeded >= parsed.limit) {
      console.log(
        `\n[Lote] Limite de ${parsed.limit} novo(s) produto(s) atingido. Rode novamente com --skip-existing para continuar.`
      );
      break;
    }

    const item = items[i];
    console.log(`\n========== [${i + 1}/${items.length}] ${item.input} ==========`);
    try {
      const status = await ingestSingleProduct(item, existingSlugs);
      if (status === "skipped") {
        skipped += 1;
        continue;
      }
      succeeded += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Erro no item ${i + 1}] ${message}`);
      failures.push({ input: item.input, error: message });
    }

    if (
      i < items.length - 1 &&
      parsed.delayMs > 0 &&
      (!parsed.limit || succeeded < parsed.limit)
    ) {
      await sleep(parsed.delayMs);
    }
  }

  console.log("\n==================================================");
  console.log(
    `Resumo do lote: ${succeeded} importado(s) | ${skipped} pulado(s) | ${failures.length} falha(s)`
  );
  if (failures.length > 0) {
    console.log("Itens com falha (rode novamente com --skip-existing para tentar só eles):");
    for (const fail of failures) {
      console.log(` - ${fail.input}: ${fail.error}`);
    }
    process.exitCode = 1;
  }
  console.log("==================================================");
}

main().catch((err) => {
  console.error("[Erro na ingestão]", err instanceof Error ? err.message : err);
  process.exit(1);
});
