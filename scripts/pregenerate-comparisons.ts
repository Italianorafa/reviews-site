import { config as loadEnv } from "dotenv";
import path from "node:path";
import { generateComparisonAiVerdict } from "../lib/gemini/service";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import { buildComparisonSlug, slugify } from "../lib/utils";
import type { Product } from "../types/database";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface CliOptions {
  category?: string;
  limit?: number;
  delayMs: number;
}

function parseArgs(argv: string[]): CliOptions {
  let category: string | undefined;
  let limit: number | undefined;
  let delayMs = 4000;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--category" && argv[i + 1]) {
      category = slugify(argv[i + 1]);
      i += 1;
    } else if (arg === "--limit" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
      i += 1;
    } else if (arg === "--delay" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        delayMs = parsed;
      }
      i += 1;
    }
  }

  return { category, limit, delayMs };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const supabase = getSupabaseAdminClient();

  let productsQuery = supabase
    .from("products")
    .select("*")
    .order("updated_at", { ascending: false });

  if (options.category) {
    productsQuery = productsQuery.eq("category", options.category);
  }

  const [{ data: products, error: prodErr }, { data: existingComps, error: compErr }] =
    await Promise.all([
      productsQuery,
      supabase.from("comparisons").select("slug"),
    ]);

  if (prodErr) {
    throw new Error(`Erro ao listar produtos no Supabase: ${prodErr.message}`);
  }
  if (compErr) {
    throw new Error(
      `Erro ao listar comparações existentes no Supabase: ${compErr.message}`
    );
  }

  const allProducts = products ?? [];
  const existingSlugs = new Set((existingComps ?? []).map((c) => c.slug));

  // Agrupa por categoria para comparar apenas produtos equivalentes
  const byCategory = new Map<string, Product[]>();
  for (const product of allProducts) {
    const cat = product.category.trim().toLowerCase();
    const list = byCategory.get(cat) ?? [];
    list.push(product);
    byCategory.set(cat, list);
  }

  const pendingPairs: Array<{
    canonicalSlug: string;
    productA: Product;
    productB: Product;
  }> = [];

  for (const [, list] of byCategory.entries()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const p1 = list[i];
        const p2 = list[j];
        const [productA, productB] =
          p1.slug.localeCompare(p2.slug) <= 0 ? [p1, p2] : [p2, p1];
        const canonicalSlug = buildComparisonSlug(productA.slug, productB.slug);

        if (!existingSlugs.has(canonicalSlug)) {
          existingSlugs.add(canonicalSlug);
          pendingPairs.push({ canonicalSlug, productA, productB });
        }
      }
    }
  }

  const targetPairs = options.limit
    ? pendingPairs.slice(0, options.limit)
    : pendingPairs;

  if (targetPairs.length === 0) {
    console.log(
      "[Pré-geração] Todas as comparações da mesma categoria já estão prontas no Supabase!"
    );
    return;
  }

  console.log(
    `[Pré-geração] Gerando ${targetPairs.length} comparação(ões) pendente(s) para carregamento instantâneo (SEO)...`
  );

  let succeeded = 0;
  const failures: Array<{ slug: string; error: string }> = [];

  for (let i = 0; i < targetPairs.length; i += 1) {
    const { canonicalSlug, productA, productB } = targetPairs[i];
    console.log(
      `\n[${i + 1}/${targetPairs.length}] ${productA.name} vs ${productB.name}`
    );

    try {
      const aiVerdict = await generateComparisonAiVerdict(productA, productB);

      const { error: upsertErr } = await supabase.from("comparisons").upsert(
        {
          slug: canonicalSlug,
          product_a_id: productA.id,
          product_b_id: productB.id,
          ai_verdict: aiVerdict,
        },
        { onConflict: "slug" }
      );

      if (upsertErr) {
        throw new Error(`Erro ao salvar no Supabase: ${upsertErr.message}`);
      }

      console.log(`  OK -> /comparar/${canonicalSlug}`);
      succeeded += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  ERRO -> ${message}`);
      failures.push({ slug: canonicalSlug, error: message });
    }

    if (i < targetPairs.length - 1 && options.delayMs > 0) {
      await sleep(options.delayMs);
    }
  }

  console.log("\n==================================================");
  console.log(
    `Pré-geração concluída: ${succeeded} salva(s) | ${failures.length} falha(s)`
  );
  if (failures.length > 0) {
    for (const fail of failures) {
      console.log(` - ${fail.slug}: ${fail.error}`);
    }
    process.exitCode = 1;
  }
  console.log("==================================================");
}

main().catch((err) => {
  console.error("[Erro na pré-geração]", err instanceof Error ? err.message : err);
  process.exit(1);
});
