import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import {
  auditAiProfile,
  auditProduct,
  isAiVerdictComplete,
} from "../lib/ai/validate-profile";
import { buildInstantComparisonVerdict } from "../lib/compare/instant-verdict";
import {
  generateCompleteProductWithAi,
  generateProductAiProfile,
} from "../lib/gemini/service";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import { slugify } from "../lib/utils";
import type { AiProfile, Product, SpecsRaw } from "../types/database";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface AuditCliOptions {
  fix: boolean;
  refreshComparisons: boolean;
  catalogPath: string;
  delayMs: number;
  limit?: number;
}

interface CatalogEntry {
  input?: string;
  name?: string;
  slug?: string;
  category?: string;
}

function parseArgs(argv: string[]): AuditCliOptions {
  let fix = false;
  let refreshComparisons = false;
  let catalogPath = "data/catalog-br.json";
  let delayMs = 2500;
  let limit: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--fix") {
      fix = true;
    } else if (arg === "--refresh-comparisons") {
      refreshComparisons = true;
    } else if (arg === "--catalog" && argv[i + 1]) {
      catalogPath = argv[i + 1];
      i += 1;
    } else if (arg === "--delay" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        delayMs = parsed;
      }
      i += 1;
    } else if (arg === "--limit" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = parsed;
      }
      i += 1;
    }
  }

  return { fix, refreshComparisons, catalogPath, delayMs, limit };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadCatalogMissing(
  catalogPath: string,
  existingSlugs: Set<string>
): Array<{ input: string; slug: string; category: string }> {
  const resolved = path.resolve(process.cwd(), catalogPath);
  if (!fs.existsSync(resolved)) {
    return [];
  }

  const parsed = JSON.parse(fs.readFileSync(resolved, "utf-8")) as unknown;
  if (!Array.isArray(parsed)) return [];

  const missing: Array<{ input: string; slug: string; category: string }> = [];
  for (const raw of parsed as CatalogEntry[]) {
    const input = (raw.input || raw.name || "").trim();
    if (!input) continue;
    const slug = raw.slug ? slugify(raw.slug) : slugify(input);
    if (!existingSlugs.has(slug)) {
      missing.push({
        input,
        slug,
        category: raw.category?.trim() || "tecnologia",
      });
    }
  }

  return missing;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const supabase = getSupabaseAdminClient();

  console.log("[Varredura] Lendo produtos e comparações no Supabase...");

  const [{ data: products, error: prodErr }, { data: comparisons, error: compErr }] =
    await Promise.all([
      supabase
        .from("products")
        .select("*")
        .order("category", { ascending: true })
        .order("name", { ascending: true }),
      supabase.from("comparisons").select("*"),
    ]);

  if (prodErr) {
    throw new Error(`Erro ao listar produtos: ${prodErr.message}`);
  }
  if (compErr) {
    throw new Error(`Erro ao listar comparações: ${compErr.message}`);
  }

  const allProducts = products ?? [];
  const allComparisons = comparisons ?? [];
  const productById = new Map<string, Product>(
    allProducts.map((p) => [p.id, p])
  );
  const existingSlugs = new Set(allProducts.map((p) => p.slug));

  const incompleteProducts: Array<{
    product: Product;
    missingReasons: string[];
  }> = [];

  for (const product of allProducts) {
    const result = auditProduct(product);
    if (!result.isComplete) {
      incompleteProducts.push({
        product,
        missingReasons: result.missingReasons,
      });
    }
  }

  const incompleteComparisons = allComparisons.filter(
    (c) => !isAiVerdictComplete(c.ai_verdict)
  );
  const missingFromCatalog = loadCatalogMissing(
    options.catalogPath,
    existingSlugs
  );

  // Relatório detalhado
  console.log("\n==================================================");
  console.log("RELATÓRIO DE VARREDURA DO BANCO");
  console.log("==================================================");
  console.log(`Produtos cadastrados no Supabase:  ${allProducts.length}`);
  console.log(
    `Produtos com análise IA completa:  ${allProducts.length - incompleteProducts.length}`
  );
  console.log(
    `Produtos SEM análise / incompletos: ${incompleteProducts.length}`
  );
  console.log(`Comparações salvas no banco:       ${allComparisons.length}`);
  console.log(
    `Comparações com veredito incompleto: ${incompleteComparisons.length}`
  );
  console.log(
    `Faltando de ${options.catalogPath}: ${missingFromCatalog.length}`
  );

  if (incompleteProducts.length > 0) {
    console.log("\n--- Produtos no banco sem análise completa ---");
    for (const item of incompleteProducts) {
      console.log(
        `  - [${item.product.category}] ${item.product.name} (${item.product.slug}) -> faltando: ${item.missingReasons.join(", ")}`
      );
    }
  }

  if (missingFromCatalog.length > 0) {
    console.log(`\n--- Produtos de ${options.catalogPath} que faltam no banco ---`);
    for (const item of missingFromCatalog) {
      console.log(`  - [${item.category}] ${item.input} (${item.slug})`);
    }
  }

  if (!options.fix && !options.refreshComparisons) {
    console.log("\n==================================================");
    if (incompleteProducts.length > 0) {
      console.log("Para gerar a análise nos produtos incompletos acima, rode:");
      console.log("  npm run db:fix");
    }
    if (missingFromCatalog.length > 0) {
      console.log("Para importar os produtos que faltam do catálogo, rode:");
      console.log(
        `  npm run ingest:batch -- ${options.catalogPath} --skip-existing --delay 2500`
      );
    }
    console.log("==================================================");
    return;
  }

  // Modo reparo (--fix): regenera análise de IA para cada produto incompleto
  const repairedIds = new Set<string>();
  let fixedCount = 0;
  const failures: Array<{ slug: string; error: string }> = [];

  if (options.fix && incompleteProducts.length > 0) {
    const targets = options.limit
      ? incompleteProducts.slice(0, options.limit)
      : incompleteProducts;

    console.log(
      `\n[Reparo] Gerando análise de IA para ${targets.length} produto(s) incompleto(s)...`
    );

    for (let i = 0; i < targets.length; i += 1) {
      const { product } = targets[i];
      console.log(
        `\n[${i + 1}/${targets.length}] Reparando: ${product.name} (${product.slug})`
      );

      try {
        const currentAttrs = product.specs_raw?.attributes ?? [];
        let updatedSpecsRaw: SpecsRaw = product.specs_raw ?? {};
        let updatedAiProfile: AiProfile;

        if (currentAttrs.length >= 5) {
          updatedAiProfile = await generateProductAiProfile({
            name: product.name,
            brand: product.brand,
            category: product.category,
            specsRaw: updatedSpecsRaw,
          });
        } else {
          const complete = await generateCompleteProductWithAi({
            query: product.name,
            categoryHint: product.category,
          });
          updatedSpecsRaw = {
            ...updatedSpecsRaw,
            source: updatedSpecsRaw.source || "gemini_fallback",
            price: updatedSpecsRaw.price ?? complete.price,
            currency_id: updatedSpecsRaw.currency_id || "BRL",
            attributes:
              complete.attributes.length > 0
                ? complete.attributes
                : currentAttrs,
          };
          updatedAiProfile = complete.aiProfile;
        }

        const recheck = auditAiProfile(
          updatedAiProfile,
          product.name,
          product.brand
        );
        if (!recheck.isComplete) {
          throw new Error(
            `Análise gerada ainda veio incompleta: ${recheck.missingReasons.join(", ")}`
          );
        }

        const { data: saved, error: updateErr } = await supabase
          .from("products")
          .update({
            specs_raw: updatedSpecsRaw,
            ai_profile: updatedAiProfile,
          })
          .eq("id", product.id)
          .select("*")
          .single();

        if (updateErr || !saved) {
          throw new Error(updateErr?.message ?? "falha ao atualizar produto");
        }

        productById.set(saved.id, saved);
        repairedIds.add(saved.id);
        fixedCount += 1;
        console.log(`  OK -> ${saved.ai_profile.one_liner}`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`  ERRO -> ${message}`);
        failures.push({ slug: product.slug, error: message });
      }

      if (i < targets.length - 1 && options.delayMs > 0) {
        await sleep(options.delayMs);
      }
    }
  }

  // Atualiza comparações afetadas (ou todas se --refresh-comparisons) usando o motor instantâneo
  const comparisonsToRefresh = allComparisons.filter(
    (comp) =>
      options.refreshComparisons ||
      !isAiVerdictComplete(comp.ai_verdict) ||
      repairedIds.has(comp.product_a_id) ||
      repairedIds.has(comp.product_b_id)
  );

  let refreshedComparisons = 0;
  if (comparisonsToRefresh.length > 0) {
    console.log(
      `\n[Comparações] Atualizando ${comparisonsToRefresh.length} comparação(ões) no banco com os perfis completos...`
    );

    for (const comp of comparisonsToRefresh) {
      const productA = productById.get(comp.product_a_id);
      const productB = productById.get(comp.product_b_id);
      if (!productA || !productB) continue;

      const freshVerdict = buildInstantComparisonVerdict(productA, productB);
      const { error: compUpdateErr } = await supabase
        .from("comparisons")
        .update({ ai_verdict: freshVerdict })
        .eq("id", comp.id);

      if (compUpdateErr) {
        console.error(
          `  ERRO comparação ${comp.slug}: ${compUpdateErr.message}`
        );
      } else {
        refreshedComparisons += 1;
      }
    }
  }

  console.log("\n==================================================");
  console.log(
    `Reparo finalizado: ${fixedCount} produto(s) reparado(s) | ${refreshedComparisons} comparação(ões) atualizada(s) | ${failures.length} falha(s)`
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
  console.error("[Erro na auditoria/reparo]", err instanceof Error ? err.message : err);
  process.exit(1);
});
