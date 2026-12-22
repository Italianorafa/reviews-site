import { config as loadEnv } from "dotenv";
import path from "node:path";
import {
  generateCompleteProductWithAi,
  generateProductAiProfile,
} from "../lib/gemini/service";
import {
  loadAffiliateFeed,
  type AffiliateFeedOffer,
} from "../lib/sources/affiliate-feed";
import {
  fetchIcecatProduct,
  hasIcecatCredentials,
  normalizeGtin,
} from "../lib/sources/icecat";
import { normalizeCategorySlug } from "../lib/sources/url-extractor";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import { slugify } from "../lib/utils";
import type { AiProfile, Product, SpecsRaw } from "../types/database";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface FeedCliOptions {
  source: string;
  updateOffers: boolean;
  ingestNew: boolean;
  allowFeedImages: boolean;
  categoryFilter?: string;
  brandFilter?: string;
  minPrice?: number;
  maxPrice?: number;
  limit: number;
  delayMs: number;
}

function printUsage(): void {
  console.error(
    [
      "Uso: npm run feed:import -- <caminho_ou_URL_do_feed> [opções]",
      "",
      "Modos:",
      "  --update-offers       Atualiza preço, estoque e link de afiliado nos produtos já cadastrados (0 IA, instantâneo)",
      "  --ingest-new          Importa produtos novos do feed enriquecendo via Open Icecat (EAN/GTIN) + IA",
      "  (Se nenhum modo for informado, roda --update-offers por padrão)",
      "",
      "Filtros e opções:",
      "  --category <slug>     Filtra itens do feed por categoria (ex: smartphones, notebooks)",
      "  --brand <marca>       Filtra itens do feed por marca (ex: Samsung, Logitech)",
      "  --min-price <valor>   Preço mínimo em BRL",
      "  --max-price <valor>   Preço máximo em BRL",
      "  --limit <n>           Máximo de novos produtos importados no modo --ingest-new (padrão: 20)",
      "  --delay <ms>          Pausa entre novos produtos (padrão: 1500)",
      "  --allow-feed-images   Usa também a URL de imagem vinda do feed se não houver foto no Open Icecat",
      "",
      "Exemplos:",
      "  npm run feed:import -- data/affiliate-feed.example.csv --update-offers",
      "  npm run feed:import -- data/affiliate-feed.example.csv --ingest-new --limit 10",
    ].join("\n")
  );
}

function parseArgs(argv: string[]): FeedCliOptions {
  let source = "";
  let updateOffers = false;
  let ingestNew = false;
  let allowFeedImages = false;
  let categoryFilter: string | undefined;
  let brandFilter: string | undefined;
  let minPrice: number | undefined;
  let maxPrice: number | undefined;
  let limit = 20;
  let delayMs = 1500;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--update-offers") {
      updateOffers = true;
    } else if (arg === "--ingest-new") {
      ingestNew = true;
    } else if (arg === "--allow-feed-images") {
      allowFeedImages = true;
    } else if (arg === "--category" && argv[i + 1]) {
      categoryFilter = normalizeCategorySlug(argv[i + 1]);
      i += 1;
    } else if (arg === "--brand" && argv[i + 1]) {
      brandFilter = argv[i + 1].trim().toLowerCase();
      i += 1;
    } else if (arg === "--min-price" && argv[i + 1]) {
      const val = Number.parseFloat(argv[i + 1]);
      if (Number.isFinite(val)) minPrice = val;
      i += 1;
    } else if (arg === "--max-price" && argv[i + 1]) {
      const val = Number.parseFloat(argv[i + 1]);
      if (Number.isFinite(val)) maxPrice = val;
      i += 1;
    } else if (arg === "--limit" && argv[i + 1]) {
      const val = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(val) && val > 0) limit = val;
      i += 1;
    } else if (arg === "--delay" && argv[i + 1]) {
      const val = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(val) && val >= 0) delayMs = val;
      i += 1;
    } else if (!arg.startsWith("--") && !source) {
      source = arg;
    }
  }

  if (!source) {
    printUsage();
    process.exit(1);
  }

  if (!updateOffers && !ingestNew) {
    updateOffers = true;
  }

  return {
    source,
    updateOffers,
    ingestNew,
    allowFeedImages,
    categoryFilter,
    brandFilter,
    minPrice,
    maxPrice,
    limit,
    delayMs,
  };
}

function tokenizeName(name: string): Set<string> {
  return new Set(
    slugify(name)
      .split("-")
      .filter((t) => t.length >= 2)
  );
}

function findMatchingExistingProduct(
  offer: AffiliateFeedOffer,
  byGtin: Map<string, Product>,
  bySlug: Map<string, Product>,
  allProducts: Product[]
): Product | null {
  if (offer.gtin && byGtin.has(offer.gtin)) {
    return byGtin.get(offer.gtin) ?? null;
  }

  const offerSlug = slugify(offer.name);
  if (bySlug.has(offerSlug)) {
    return bySlug.get(offerSlug) ?? null;
  }

  // Correspondência aproximada segura: mesma marca + alta sobreposição de tokens
  const offerTokens = tokenizeName(offer.name);
  const offerBrand = offer.brand.toLowerCase();

  let bestMatch: Product | null = null;
  let bestScore = 0;

  for (const existing of allProducts) {
    if (existing.brand.toLowerCase() !== offerBrand) continue;
    const prodTokens = tokenizeName(existing.name);
    if (prodTokens.size === 0) continue;

    let overlap = 0;
    for (const token of prodTokens) {
      if (offerTokens.has(token)) overlap += 1;
    }

    const score = overlap / prodTokens.size;
    if (score >= 0.8 && score > bestScore) {
      bestScore = score;
      bestMatch = existing;
    }
  }

  return bestMatch;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  console.log(`[Feed] Carregando ofertas de "${options.source}"...`);

  const allOffers = await loadAffiliateFeed(options.source);
  const filteredOffers = allOffers.filter((offer) => {
    if (options.categoryFilter && offer.category !== options.categoryFilter) {
      return false;
    }
    if (
      options.brandFilter &&
      !offer.brand.toLowerCase().includes(options.brandFilter)
    ) {
      return false;
    }
    if (
      options.minPrice !== undefined &&
      (offer.price === null || offer.price < options.minPrice)
    ) {
      return false;
    }
    if (
      options.maxPrice !== undefined &&
      (offer.price === null || offer.price > options.maxPrice)
    ) {
      return false;
    }
    return true;
  });

  console.log(
    `[Feed] ${allOffers.length} oferta(s) lidas | ${filteredOffers.length} após filtros.`
  );

  if (filteredOffers.length === 0) {
    return;
  }

  const supabase = getSupabaseAdminClient();
  const { data: existingProducts, error } = await supabase
    .from("products")
    .select("*");

  if (error) {
    throw new Error(`Erro ao carregar produtos do Supabase: ${error.message}`);
  }

  const allProducts = existingProducts ?? [];
  const bySlug = new Map<string, Product>(allProducts.map((p) => [p.slug, p]));
  const byGtin = new Map<string, Product>();
  for (const prod of allProducts) {
    const gtin = normalizeGtin(prod.specs_raw?.gtin);
    if (gtin) byGtin.set(gtin, prod);
  }

  const matchedPairs: Array<{ product: Product; offer: AffiliateFeedOffer }> = [];
  const unmatchedOffers: AffiliateFeedOffer[] = [];

  for (const offer of filteredOffers) {
    const match = findMatchingExistingProduct(
      offer,
      byGtin,
      bySlug,
      allProducts
    );
    if (match) {
      matchedPairs.push({ product: match, offer });
    } else {
      unmatchedOffers.push(offer);
    }
  }

  console.log(
    `[Feed] Casados com o banco: ${matchedPairs.length} | Novos no feed: ${unmatchedOffers.length}`
  );

  // 1. Atualização instantânea de preço, estoque e link de afiliado (0 chamadas de IA)
  let offersUpdated = 0;
  if (options.updateOffers && matchedPairs.length > 0) {
    console.log(
      `\n[Ofertas] Atualizando preço, estoque e affiliate_url de ${matchedPairs.length} produto(s)...`
    );

    const updatedIds = new Set<string>();
    for (const { product, offer } of matchedPairs) {
      if (updatedIds.has(product.id)) continue;
      updatedIds.add(product.id);

      const updatedSpecs: SpecsRaw = {
        ...(product.specs_raw ?? {}),
        price: offer.price ?? product.specs_raw?.price ?? null,
        gtin: offer.gtin ?? product.specs_raw?.gtin ?? null,
        product_code:
          offer.productCode ?? product.specs_raw?.product_code ?? null,
        merchant_name:
          offer.merchantName ?? product.specs_raw?.merchant_name ?? null,
      };

      const nextImage =
        product.image_url ||
        (options.allowFeedImages ? offer.imageUrl : null) ||
        null;

      const { error: updErr } = await supabase
        .from("products")
        .update({
          affiliate_url: offer.affiliateUrl || product.affiliate_url,
          in_stock: offer.inStock,
          image_url: nextImage,
          specs_raw: updatedSpecs,
        })
        .eq("id", product.id);

      if (updErr) {
        console.error(
          `  ERRO ao atualizar ${product.slug}: ${updErr.message}`
        );
      } else {
        offersUpdated += 1;
        console.log(
          `  OK -> ${product.name} | R$ ${offer.price ?? "?"} | ${
            offer.inStock ? "em estoque" : "sem estoque"
          }`
        );
      }
    }
  }

  // 2. Importação de novos produtos (Open Icecat por EAN/GTIN -> IA -> Supabase)
  let newImported = 0;
  let icecatHits = 0;
  const failures: Array<{ name: string; error: string }> = [];

  if (options.ingestNew && unmatchedOffers.length > 0) {
    const targets = unmatchedOffers.slice(0, options.limit);
    console.log(
      `\n[Novos] Importando até ${targets.length} novo(s) produto(s) do feed (${
        hasIcecatCredentials()
          ? "Open Icecat ativo por EAN/GTIN + IA"
          : "Open Icecat sem ICECAT_USERNAME — usando dados do feed + IA"
      })...`
    );

    for (let i = 0; i < targets.length; i += 1) {
      const offer = targets[i];
      console.log(`\n[${i + 1}/${targets.length}] ${offer.name}`);

      try {
        const icecatData =
          hasIcecatCredentials() && (offer.gtin || offer.productCode)
            ? await fetchIcecatProduct({
                gtin: offer.gtin ?? undefined,
                brand: offer.brand,
                productCode: offer.productCode ?? undefined,
              })
            : null;

        let finalName = offer.name;
        let finalBrand = offer.brand;
        let finalCategory = offer.category;
        let finalImage: string | null = options.allowFeedImages
          ? offer.imageUrl
          : null;
        let finalSpecsRaw: SpecsRaw;
        let aiProfile: AiProfile;

        if (icecatData) {
          icecatHits += 1;
          finalName = icecatData.name;
          finalBrand = icecatData.brand;
          finalCategory =
            offer.category !== "tecnologia"
              ? offer.category
              : icecatData.category;
          finalImage = icecatData.imageUrl || finalImage;
          finalSpecsRaw = {
            ...icecatData.specsRaw,
            price: offer.price,
            merchant_name: offer.merchantName,
            permalink: offer.affiliateUrl,
          };

          console.log(
            `  [Icecat] Ficha oficial + foto encontradas (${
              icecatData.specsRaw.attributes?.length ?? 0
            } atributos). Traduzindo com IA...`
          );

          aiProfile = await generateProductAiProfile({
            name: finalName,
            brand: finalBrand,
            category: finalCategory,
            specsRaw: finalSpecsRaw,
          });
        } else {
          console.log(
            "  [Feed + IA] Gerando ficha técnica e perfil traduzido..."
          );
          const complete = await generateCompleteProductWithAi({
            query: offer.name,
            categoryHint: offer.category,
          });
          finalName = complete.name;
          finalBrand = offer.brand || complete.brand;
          finalCategory =
            offer.category !== "tecnologia"
              ? offer.category
              : normalizeCategorySlug(complete.category);
          finalSpecsRaw = {
            source: "affiliate_feed",
            gtin: offer.gtin,
            product_code: offer.productCode,
            merchant_name: offer.merchantName,
            price: offer.price ?? complete.price,
            currency_id: "BRL",
            permalink: offer.affiliateUrl,
            attributes: complete.attributes,
          };
          aiProfile = complete.aiProfile;
        }

        const slug = slugify(finalName);

        const { error: upsertErr } = await supabase.from("products").upsert(
          {
            slug,
            name: finalName,
            brand: finalBrand,
            category: finalCategory,
            image_url: finalImage,
            affiliate_url: offer.affiliateUrl,
            in_stock: offer.inStock,
            specs_raw: finalSpecsRaw,
            ai_profile: aiProfile,
          },
          { onConflict: "slug" }
        );

        if (upsertErr) {
          throw new Error(`Supabase upsert: ${upsertErr.message}`);
        }

        newImported += 1;
        console.log(`  OK -> /produto/${slug}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`  ERRO -> ${message}`);
        failures.push({ name: offer.name, error: message });
      }

      if (i < targets.length - 1 && options.delayMs > 0) {
        await sleep(options.delayMs);
      }
    }
  }

  console.log("\n==================================================");
  console.log(
    `Resumo do feed: ${offersUpdated} oferta(s) atualizada(s) | ${newImported} novo(s) importado(s) (${icecatHits} via Open Icecat) | ${failures.length} falha(s)`
  );
  if (failures.length > 0) {
    for (const f of failures) {
      console.log(` - ${f.name}: ${f.error}`);
    }
    process.exitCode = 1;
  }
  console.log("==================================================");
}

main().catch((err) => {
  console.error("[Erro no importador de feed]", err instanceof Error ? err.message : err);
  process.exit(1);
});
