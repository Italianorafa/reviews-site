import { auditAiProfile } from "@/lib/ai/validate-profile";
import {
  generateCompleteProductWithAi,
  generateProductAiProfile,
} from "@/lib/gemini/service";
import {
  findIcecatProductByQuery,
  normalizeGtin,
} from "@/lib/sources/icecat";
import { findProductImageUrl } from "@/lib/sources/image-finder";
import { inferCanonicalCategory } from "@/lib/sources/url-extractor";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/utils";
import type { AiProfile, Product, SpecsRaw } from "@/types/database";

export interface DiscoveryValidationResult {
  valid: boolean;
  cleanedQuery: string;
  needsDisambiguation?: boolean;
  reason?: string;
}

export interface DiscoveredProductResult {
  status: "existing" | "created";
  source: "supabase" | "open_icecat" | "ai_with_official_assets";
  product: Pick<Product, "id" | "slug" | "name" | "brand" | "category" | "image_url">;
}

const GENERIC_NON_MODEL_WORDS = new Set([
  "melhor",
  "melhores",
  "bom",
  "boa",
  "barato",
  "barata",
  "caro",
  "cara",
  "celular",
  "celulares",
  "smartphone",
  "smartphones",
  "notebook",
  "notebooks",
  "laptop",
  "fone",
  "fones",
  "headset",
  "monitor",
  "monitores",
  "teclado",
  "teclados",
  "mouse",
  "mouses",
  "tablet",
  "tablets",
  "tv",
  "tvs",
  "smart",
  "camera",
  "cameras",
  "console",
  "consoles",
  "caixa",
  "som",
  "relogio",
  "smartwatch",
  "para",
  "com",
  "sem",
  "custo",
  "beneficio",
  "gamer",
  "estudar",
  "trabalhar",
  "trabalho",
  "jogos",
  "qual",
  "comprar",
  "vale",
  "pena",
  "teste",
  "produto",
  "produtos",
  "tech",
  "tecnologia",
  "de",
  "do",
  "da",
  "em",
  "e",
  "ou",
]);

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Valida se o termo informado pelo visitante parece ser um modelo real de produto
 * ou um código de barras EAN/GTIN — evitando sujar o banco com buscas genéricas.
 */
export function validateDiscoveryQuery(rawQuery: string): DiscoveryValidationResult {
  const cleaned = rawQuery.replace(/\s+/g, " ").trim();

  if (cleaned.length < 3) {
    return {
      valid: false,
      cleanedQuery: cleaned,
      reason:
        "Digite pelo menos 3 caracteres com marca e modelo (ex.: Samsung Galaxy S25 ou Logitech MX Vertical).",
    };
  }

  if (cleaned.length > 110) {
    return {
      valid: false,
      cleanedQuery: cleaned,
      reason:
        "O termo é muito longo. Informe apenas o nome da marca e do modelo (ou o código EAN/GTIN).",
    };
  }

  if (/https?:\/\//i.test(cleaned)) {
    return {
      valid: false,
      cleanedQuery: cleaned,
      reason:
        "Informe o nome do produto ou código EAN/GTIN em vez de um link.",
    };
  }

  // Permite código de barras EAN/GTIN puro (8 a 14 dígitos)
  const compactDigits = cleaned.replace(/[\s-]/g, "");
  if (/^\d+$/.test(compactDigits)) {
    if (normalizeGtin(compactDigits)) {
      return { valid: true, cleanedQuery: compactDigits };
    }
    return {
      valid: false,
      cleanedQuery: cleaned,
      reason:
        "Se estiver buscando por código de barras (EAN/GTIN), digite de 8 a 14 dígitos.",
    };
  }

  const tokens = normalizeText(cleaned)
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const specificTokens = tokens.filter((t) => !GENERIC_NON_MODEL_WORDS.has(t));
  const hasModelNumber = tokens.some((t) => /\d/.test(t));

  if (specificTokens.length === 0) {
    return {
      valid: false,
      cleanedQuery: cleaned,
      needsDisambiguation: true,
      reason:
        "Essa busca é ampla demais para um único produto. Escolha um dos modelos sugeridos abaixo!",
    };
  }

  if (specificTokens.length === 1 && !hasModelNumber) {
    return {
      valid: false,
      cleanedQuery: cleaned,
      needsDisambiguation: true,
      reason:
        "O nome está incompleto. Escolha abaixo qual modelo exato você está procurando!",
    };
  }

  return { valid: true, cleanedQuery: cleaned };
}

function buildAmazonAffiliateUrl(productName: string): string | null {
  const tag = process.env.AMAZON_PARTNER_TAG?.trim();
  if (!tag) return null;
  return `https://www.amazon.com.br/s?k=${encodeURIComponent(
    productName
  )}&tag=${encodeURIComponent(tag)}`;
}

async function findExistingProductInSupabase(
  query: string
): Promise<DiscoveredProductResult["product"] | null> {
  const supabase = getSupabaseAdminClient();
  const candidateSlug = slugify(query);

  // 1. Busca exata por slug
  if (candidateSlug) {
    const { data: bySlug } = await supabase
      .from("products")
      .select("id, slug, name, brand, category, image_url")
      .eq("slug", candidateSlug)
      .maybeSingle();

    if (bySlug) return bySlug;
  }

  // 2. Se for GTIN, procura em specs_raw->>gtin
  const gtin = /^\d{8,14}$/.test(query) ? normalizeGtin(query) : null;
  if (gtin) {
    const { data: byGtin } = await supabase
      .from("products")
      .select("id, slug, name, brand, category, image_url")
      .contains("specs_raw", { gtin })
      .maybeSingle();

    if (byGtin) return byGtin;
  }

  // 3. Busca exata case-insensitive pelo nome completo
  const safeName = query.replace(/[%_]/g, "");
  const { data: byName } = await supabase
    .from("products")
    .select("id, slug, name, brand, category, image_url")
    .ilike("name", safeName)
    .maybeSingle();

  return byName ?? null;
}

/**
 * Pipeline de busca sob demanda (Cache-Aside):
 * 1. Verifica se o produto já existe no Supabase;
 * 2. Consulta a base oficial Open Icecat (por GTIN ou via descoberta `icecat.biz/p`);
 * 3. Caso a marca não esteja no Open Icecat (ex.: Apple, Nintendo), gera a ficha
 *    com NVIDIA/Groq e busca imagem exclusivamente em domínios oficiais do fabricante;
 * 4. Salva no Supabase para que todas as próximas visitas e o Google carreguem instantaneamente.
 */
export async function discoverAndSaveProduct(
  rawQuery: string
): Promise<DiscoveredProductResult> {
  const validation = validateDiscoveryQuery(rawQuery);
  if (!validation.valid) {
    throw new Error(validation.reason || "Consulta inválida.");
  }

  const query = validation.cleanedQuery;
  const supabase = getSupabaseAdminClient();

  // 1. Já cadastrado no Supabase? Retorna imediatamente.
  const existing = await findExistingProductInSupabase(query);
  if (existing) {
    return {
      status: "existing",
      source: "supabase",
      product: existing,
    };
  }

  // 2. Tenta a base oficial do Open Icecat primeiro
  const icecatData = await findIcecatProductByQuery(query);

  let name: string;
  let brand: string;
  let category: string;
  let imageUrl: string | null = null;
  let specsRaw: SpecsRaw;
  let aiProfile: AiProfile;
  let discoverySource: "open_icecat" | "ai_with_official_assets";

  if (icecatData) {
    discoverySource = "open_icecat";
    name = icecatData.name;
    brand = icecatData.brand;
    category = inferCanonicalCategory({
      name,
      brand,
      rawCategory: icecatData.category,
    });
    imageUrl = icecatData.imageUrl;
    specsRaw = icecatData.specsRaw;

    // Verifica novamente se o nome canônico vindo do Icecat já existe no banco
    const existingCanonical = await findExistingProductInSupabase(name);
    if (existingCanonical) {
      return {
        status: "existing",
        source: "supabase",
        product: existingCanonical,
      };
    }

    aiProfile = await generateProductAiProfile({
      name,
      brand,
      category,
      specsRaw,
    });

    const audit = auditAiProfile(aiProfile, name, brand);
    if (!audit.isComplete) {
      throw new Error(
        `A análise gerada ficou incompleta (${audit.missingReasons.join(", ")}). Tente novamente.`
      );
    }
  } else {
    // Se era um código de barras puro e não estava no Open Icecat, não tenta adivinhar via IA
    if (/^\d{8,14}$/.test(query)) {
      throw new Error(
        `O código de barras "${query}" não foi encontrado na base aberta do Open Icecat. Digite a marca ou parte do nome do produto para ver sugestões de modelos.`
      );
    }

    // 3. Fallback: produto fora do Open Icecat (ex.: Apple, Nintendo, lançamentos muito recentes)
    discoverySource = "ai_with_official_assets";
    const generated = await generateCompleteProductWithAi({ query });

    if (
      !generated.name ||
      !generated.brand ||
      generated.attributes.length < 4
    ) {
      throw new Error(
        `Não foi possível identificar uma ficha técnica confiável para "${query}". Tente incluir marca e modelo exatos.`
      );
    }

    name = generated.name;
    brand = generated.brand;
    category = inferCanonicalCategory({
      name,
      brand,
      rawCategory: generated.category,
    });
    aiProfile = generated.aiProfile;
    specsRaw = {
      source: "gemini_fallback",
      source_id: slugify(name),
      price: generated.price,
      currency_id: "BRL",
      permalink: null,
      attributes: generated.attributes,
    };

    const existingCanonical = await findExistingProductInSupabase(name);
    if (existingCanonical) {
      return {
        status: "existing",
        source: "supabase",
        product: existingCanonical,
      };
    }

    // Busca EXCLUSIVAMENTE imagem autorizada (Open Icecat ou domínio oficial do fabricante)
    const foundImage = await findProductImageUrl({
      name,
      brand,
      category,
      source: "authorized",
    });

    if (foundImage) {
      imageUrl = foundImage.url;
      if (foundImage.icecatId) specsRaw.icecat_id = foundImage.icecatId;
      if (foundImage.gtin) specsRaw.gtin = foundImage.gtin;
      if (foundImage.productCode) specsRaw.product_code = foundImage.productCode;
    }
  }

  const slug = slugify(name);
  if (!slug) {
    throw new Error("Não foi possível gerar um identificador válido para este produto.");
  }

  const affiliateUrl = buildAmazonAffiliateUrl(name);

  const { data: saved, error } = await supabase
    .from("products")
    .upsert(
      {
        slug,
        name,
        brand,
        category,
        image_url: imageUrl,
        affiliate_url: affiliateUrl,
        in_stock: true,
        specs_raw: specsRaw,
        ai_profile: aiProfile,
      },
      { onConflict: "slug" }
    )
    .select("id, slug, name, brand, category, image_url")
    .single();

  if (error || !saved) {
    throw new Error(
      `Falha ao salvar o produto no banco de dados: ${error?.message || "erro desconhecido"}`
    );
  }

  return {
    status: "created",
    source: discoverySource,
    product: saved,
  };
}
