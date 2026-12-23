import { getSupabaseAdminClient, getSupabasePublicClient } from "./server";
import type {
  AiVerdict,
  ComparisonWithProducts,
  Product,
} from "@/types/database";

export interface CategorySummary {
  slug: string;
  count: number;
}

export interface CompareProductOption {
  slug: string;
  name: string;
  brand: string;
  category: string;
}

export async function getCompareOptions(options?: {
  category?: string;
  limit?: number;
}): Promise<CompareProductOption[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  let query = supabase
    .from("products")
    .select("slug, name, brand, category")
    .order("category", { ascending: true })
    .order("name", { ascending: true })
    .limit(options?.limit ?? 300);

  if (options?.category) {
    query = query.eq("category", options.category);
  }

  const { data, error } = await query;

  if (error) {
    console.error("[Supabase] Erro ao listar opções de comparação:", error.message);
    return [];
  }

  return data ?? [];
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("[Supabase] Erro ao buscar produto por slug:", error.message);
    return null;
  }

  return data;
}

export async function getProductsBySlugs(
  slugs: string[]
): Promise<Product[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase || slugs.length === 0) return [];

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .in("slug", slugs);

  if (error) {
    console.error("[Supabase] Erro ao buscar produtos por slugs:", error.message);
    return [];
  }

  return data ?? [];
}

const SEARCH_STOP_WORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "para",
  "pra",
  "com",
  "sem",
  "em",
  "no",
  "na",
  "um",
  "uma",
  "o",
  "a",
  "os",
  "as",
  "e",
  "ou",
  "que",
  "qual",
  "bom",
  "boa",
  "melhor",
  "melhores",
]);

const SEARCH_TYPO_FIXES: Record<string, string> = {
  sansung: "samsung",
  samsumg: "samsung",
  logitec: "logitech",
  logiteck: "logitech",
  xiami: "xiaomi",
  xaomi: "xiaomi",
  motorolla: "motorola",
  iphon: "iphone",
  ifone: "iphone",
  playstaton: "playstation",
  plastation: "playstation",
  nintend: "nintendo",
  redragom: "redragon",
  macbok: "macbook",
  notbook: "notebook",
  notebok: "notebook",
};

const SEARCH_CATEGORY_SYNONYMS: Record<string, string> = {
  celular: "smartphones",
  celulares: "smartphones",
  smartphone: "smartphones",
  smartphones: "smartphones",
  telefone: "smartphones",
  iphone: "smartphones",
  notebook: "notebooks",
  notebooks: "notebooks",
  laptop: "notebooks",
  macbook: "notebooks",
  fone: "fones-de-ouvido",
  fones: "fones-de-ouvido",
  headset: "fones-de-ouvido",
  headphone: "fones-de-ouvido",
  airpods: "fones-de-ouvido",
  buds: "fones-de-ouvido",
  relogio: "smartwatches",
  smartwatch: "smartwatches",
  smartwatches: "smartwatches",
  pulseira: "smartwatches",
  tablet: "tablets",
  tablets: "tablets",
  ipad: "tablets",
  kindle: "tablets",
  monitor: "monitores",
  monitores: "monitores",
  tv: "smart-tvs",
  tvs: "smart-tvs",
  televisao: "smart-tvs",
  televisor: "smart-tvs",
  caixa: "caixas-de-som",
  caixinha: "caixas-de-som",
  speaker: "caixas-de-som",
  teclado: "teclados",
  teclados: "teclados",
  mouse: "mouses",
  mouses: "mouses",
  console: "consoles",
  consoles: "consoles",
  videogame: "consoles",
  ps5: "consoles",
  controle: "controles-e-acessorios",
  controles: "controles-e-acessorios",
  gamepad: "controles-e-acessorios",
  joystick: "controles-e-acessorios",
  camera: "cameras",
  cameras: "cameras",
  webcam: "cameras",
};

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isWithinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits <= 1;
}

function scoreProductForSearch(
  product: Product,
  rawSearch: string,
  tokens: string[]
): number {
  const normSearch = normalizeSearchText(rawSearch).trim();
  const compactDigits = normSearch.replace(/[\s-]/g, "");
  const productGtin =
    typeof product.specs_raw?.gtin === "string"
      ? product.specs_raw.gtin.replace(/\D/g, "")
      : "";

  if (compactDigits.length >= 8 && productGtin && productGtin === compactDigits) {
    return 200;
  }

  const normName = normalizeSearchText(product.name);
  const normBrand = normalizeSearchText(product.brand);
  const normCategory = normalizeSearchText(product.category);
  const normProfile = normalizeSearchText(
    [
      product.ai_profile?.one_liner ?? "",
      ...(product.ai_profile?.best_for ?? []),
    ].join(" ")
  );
  const nameAndBrandWords = `${normName} ${normBrand}`
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let score = 0;
  if (normSearch.length >= 2 && normName.includes(normSearch)) {
    score += 90;
  }

  let matchedTokens = 0;
  for (const rawToken of tokens) {
    const token = SEARCH_TYPO_FIXES[rawToken] ?? rawToken;
    const mappedCategory = SEARCH_CATEGORY_SYNONYMS[token];
    let tokenMatched = false;

    if (normName.includes(token)) {
      score += 26;
      tokenMatched = true;
    }
    if (normBrand.includes(token)) {
      score += 20;
      tokenMatched = true;
    }
    if (
      normCategory.includes(token) ||
      (mappedCategory && normCategory === mappedCategory)
    ) {
      score += 18;
      tokenMatched = true;
    }
    if (!tokenMatched && normProfile.includes(token)) {
      score += 8;
      tokenMatched = true;
    }
    if (
      !tokenMatched &&
      token.length >= 5 &&
      nameAndBrandWords.some((word) => isWithinOneEdit(token, word))
    ) {
      score += 14;
      tokenMatched = true;
    }

    if (tokenMatched) {
      matchedTokens += 1;
    }
  }

  if (tokens.length === 0) return score;

  const minRequired =
    tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.65);

  if (matchedTokens < minRequired) {
    return 0;
  }

  if (matchedTokens === tokens.length) {
    score += 20;
  }

  return score;
}

export async function getProductsList(options?: {
  category?: string;
  search?: string;
  limit?: number;
}): Promise<Product[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  const searchTerm = options?.search?.trim() || "";

  let query = supabase
    .from("products")
    .select("*")
    .order("updated_at", { ascending: false });

  if (options?.category) {
    query = query.eq("category", options.category);
  }

  if (!searchTerm) {
    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;

    if (error) {
      console.error("[Supabase] Erro ao listar produtos:", error.message);
      return [];
    }

    return data ?? [];
  }

  // Busca inteligente: tolera ordem das palavras, acentos, sinônimos ("fone jbl") e pequenos erros de digitação
  const { data, error } = await query.limit(400);

  if (error) {
    console.error("[Supabase] Erro ao buscar produtos:", error.message);
    return [];
  }

  const allTokens = normalizeSearchText(searchTerm)
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const meaningfulTokens = allTokens.filter((t) => !SEARCH_STOP_WORDS.has(t));
  const tokensToUse = meaningfulTokens.length > 0 ? meaningfulTokens : allTokens;

  const scored = (data ?? [])
    .map((product) => ({
      product,
      score: scoreProductForSearch(product, searchTerm, tokensToUse),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const maxResults = options?.limit ?? 12;
  return scored.slice(0, maxResults).map((item) => item.product);
}

export async function getRelatedProductsInCategory(
  category: string,
  excludeSlug: string,
  limit = 6
): Promise<Product[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("category", category)
    .neq("slug", excludeSlug)
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error(
      "[Supabase] Erro ao buscar produtos relacionados:",
      error.message
    );
    return [];
  }

  return data ?? [];
}

export async function getCategoriesWithCount(): Promise<CategorySummary[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("products")
    .select("category");

  if (error || !data) {
    if (error) {
      console.error("[Supabase] Erro ao buscar categorias:", error.message);
    }
    return [];
  }

  const counts = new Map<string, number>();
  for (const row of data) {
    const cat = row.category.trim().toLowerCase();
    counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([slug, count]) => ({ slug, count }))
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
}

export async function getComparisonBySlug(
  canonicalSlug: string
): Promise<ComparisonWithProducts | null> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return null;

  const { data: comparison, error } = await supabase
    .from("comparisons")
    .select("*")
    .eq("slug", canonicalSlug)
    .maybeSingle();

  if (error) {
    console.error(
      "[Supabase] Erro ao buscar comparação por slug:",
      error.message
    );
    return null;
  }

  if (!comparison) {
    return null;
  }

  const { data: products, error: prodError } = await supabase
    .from("products")
    .select("*")
    .in("id", [comparison.product_a_id, comparison.product_b_id]);

  if (prodError || !products) {
    if (prodError) {
      console.error(
        "[Supabase] Erro ao carregar produtos da comparação:",
        prodError.message
      );
    }
    return null;
  }

  const productA = products.find((p) => p.id === comparison.product_a_id);
  const productB = products.find((p) => p.id === comparison.product_b_id);

  if (!productA || !productB) {
    return null;
  }

  return {
    ...comparison,
    product_a: productA,
    product_b: productB,
  };
}

export async function saveComparisonVerdict(input: {
  slug: string;
  productA: Product;
  productB: Product;
  aiVerdict: AiVerdict;
}): Promise<ComparisonWithProducts> {
  const admin = getSupabaseAdminClient();

  const { data, error } = await admin
    .from("comparisons")
    .upsert(
      {
        slug: input.slug,
        product_a_id: input.productA.id,
        product_b_id: input.productB.id,
        ai_verdict: input.aiVerdict,
      },
      { onConflict: "slug" }
    )
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(
      `Falha ao salvar comparação no Supabase: ${error?.message ?? "sem retorno"}`
    );
  }

  return {
    ...data,
    product_a: input.productA,
    product_b: input.productB,
  };
}

export async function getRecentComparisons(
  limit = 6
): Promise<ComparisonWithProducts[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  const { data: comparisons, error } = await supabase
    .from("comparisons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !comparisons || comparisons.length === 0) {
    if (error) {
      console.error("[Supabase] Erro ao listar comparações:", error.message);
    }
    return [];
  }

  const productIds = Array.from(
    new Set(comparisons.flatMap((c) => [c.product_a_id, c.product_b_id]))
  );

  const { data: products, error: prodError } = await supabase
    .from("products")
    .select("*")
    .in("id", productIds);

  if (prodError || !products) {
    if (prodError) {
      console.error(
        "[Supabase] Erro ao buscar produtos das comparações recentes:",
        prodError.message
      );
    }
    return [];
  }

  const productMap = new Map(products.map((p) => [p.id, p]));

  return comparisons
    .map((comp) => {
      const productA = productMap.get(comp.product_a_id);
      const productB = productMap.get(comp.product_b_id);
      if (!productA || !productB) return null;
      return {
        ...comp,
        product_a: productA,
        product_b: productB,
      };
    })
    .filter((item): item is ComparisonWithProducts => item !== null);
}

export async function getAllSlugsForSitemap(): Promise<{
  products: Array<{ slug: string; updated_at: string }>;
  comparisons: Array<{ slug: string; created_at: string }>;
  categories: string[];
}> {
  const supabase = getSupabasePublicClient();
  if (!supabase) {
    return { products: [], comparisons: [], categories: [] };
  }

  const [productsRes, comparisonsRes] = await Promise.all([
    supabase.from("products").select("slug, category, updated_at"),
    supabase.from("comparisons").select("slug, created_at"),
  ]);

  const productsData = productsRes.data ?? [];
  const comparisonsData = comparisonsRes.data ?? [];

  const categories = Array.from(
    new Set(productsData.map((p) => p.category.trim().toLowerCase()))
  );

  return {
    products: productsData.map(({ slug, updated_at }) => ({
      slug,
      updated_at,
    })),
    comparisons: comparisonsData,
    categories,
  };
}
