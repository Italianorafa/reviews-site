import { suggestProductModelsWithAi } from "@/lib/gemini/service";
import { normalizeCategorySlug } from "@/lib/sources/url-extractor";
import { getSupabasePublicClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/utils";

export interface SuggestedProductOption {
  name: string;
  brand: string;
  category: string;
  shortHint: string;
  existingSlug: string | null;
}

/**
 * Sugere de 4 a 5 modelos reais e específicos a partir de uma busca incompleta
 * (ex.: "mouse vertical", "fone jbl", "g502", "celular bom para fotos")
 * e sinaliza quais já estão cadastrados no Supabase para abertura instantânea.
 */
export async function suggestModelsForQuery(
  rawQuery: string
): Promise<SuggestedProductOption[]> {
  const cleaned = rawQuery.replace(/\s+/g, " ").trim();
  if (cleaned.length < 2) {
    return [];
  }

  const aiSuggestions = await suggestProductModelsWithAi(cleaned);
  if (aiSuggestions.length === 0) {
    return [];
  }

  const candidateSlugs = aiSuggestions
    .map((item) => slugify(item.name))
    .filter(Boolean);

  const existingSlugSet = new Set<string>();
  const supabase = getSupabasePublicClient();

  if (supabase && candidateSlugs.length > 0) {
    const { data } = await supabase
      .from("products")
      .select("slug")
      .in("slug", candidateSlugs);

    for (const row of data ?? []) {
      existingSlugSet.add(row.slug);
    }
  }

  return aiSuggestions.map((item) => {
    const slug = slugify(item.name);
    return {
      name: item.name,
      brand: item.brand,
      category: normalizeCategorySlug(item.category),
      shortHint: item.short_hint,
      existingSlug: existingSlugSet.has(slug) ? slug : null,
    };
  });
}
