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

export async function getProductsList(options?: {
  category?: string;
  search?: string;
  limit?: number;
}): Promise<Product[]> {
  const supabase = getSupabasePublicClient();
  if (!supabase) return [];

  let query = supabase
    .from("products")
    .select("*")
    .order("updated_at", { ascending: false });

  if (options?.category) {
    query = query.eq("category", options.category);
  }

  if (options?.search && options.search.trim().length > 0) {
    const term = options.search.trim().replace(/[%_,]/g, "");
    query = query.or(
      `name.ilike.%${term}%,brand.ilike.%${term}%,category.ilike.%${term}%`
    );
  }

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
