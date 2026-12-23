import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import {
  CANONICAL_CATEGORIES,
  inferCanonicalCategory,
  isCanonicalCategory,
  normalizeCategorySlug,
} from "../lib/sources/url-extractor";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import { slugify } from "../lib/utils";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface CatalogEntry {
  input?: string;
  slug?: string;
  category?: string;
}

interface CategoryIssue {
  id: string;
  slug: string;
  name: string;
  brand: string;
  currentCategory: string;
  expectedCategory: string;
  reason: string;
  canAutoFix: boolean;
}

function loadCatalogCategoryMap(): Map<string, string> {
  const map = new Map<string, string>();
  const catalogPath = path.resolve(process.cwd(), "data/catalog-br.json");
  if (!fs.existsSync(catalogPath)) return map;

  try {
    const raw = fs.readFileSync(catalogPath, "utf-8");
    const items = JSON.parse(raw) as CatalogEntry[];
    for (const item of items) {
      if (!item.category) continue;
      const slug = item.slug || (item.input ? slugify(item.input) : "");
      if (slug) {
        map.set(slug, normalizeCategorySlug(item.category));
      }
    }
  } catch (err) {
    console.warn(
      "[Aviso] Não foi possível ler data/catalog-br.json:",
      err instanceof Error ? err.message : String(err)
    );
  }

  return map;
}

async function main() {
  const shouldFix = process.argv.includes("--fix");
  const supabase = getSupabaseAdminClient();
  const catalogMap = loadCatalogCategoryMap();

  const { data: products, error } = await supabase
    .from("products")
    .select("id, slug, name, brand, category, specs_raw")
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Erro ao consultar produtos no Supabase: ${error.message}`);
  }

  const list = products ?? [];
  if (list.length === 0) {
    console.log("Nenhum produto encontrado na tabela products.");
    return;
  }

  // 1. Distribuição atual de categorias
  const distribution = new Map<string, number>();
  for (const product of list) {
    distribution.set(
      product.category,
      (distribution.get(product.category) ?? 0) + 1
    );
  }

  console.log("\n==================================================");
  console.log(`AUDITORIA DE CATEGORIAS (${list.length} produtos no Supabase)`);
  console.log("==================================================\n");

  console.log("Distribuição atual no banco:");
  for (const [cat, count] of Array.from(distribution.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    const tag = isCanonicalCategory(cat) ? "OK" : "NÃO CANÔNICA";
    console.log(`  - ${cat.padEnd(20)} : ${String(count).padStart(3)} [${tag}]`);
  }

  // 2. Verifica cada produto
  const issues: CategoryIssue[] = [];

  for (const product of list) {
    const catalogCategory = catalogMap.get(product.slug);
    const rawCatFromSpecs =
      typeof product.specs_raw?.category_name === "string"
        ? product.specs_raw.category_name
        : null;

    const inferred = inferCanonicalCategory({
      name: product.name,
      brand: product.brand,
      rawCategory: rawCatFromSpecs || product.category,
    });

    const expectedCategory = catalogCategory ?? inferred;
    const isCurrentValid = isCanonicalCategory(product.category);
    const isExpectedValid = isCanonicalCategory(expectedCategory);

    if (product.category !== expectedCategory) {
      issues.push({
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        currentCategory: product.category,
        expectedCategory,
        reason: catalogCategory
          ? "definida no catálogo oficial (data/catalog-br.json)"
          : isCurrentValid
            ? "nome/modelo indica outra categoria"
            : "categoria fora do padrão canônico (ex.: PT-PT/EN do Icecat)",
        canAutoFix: isExpectedValid,
      });
    } else if (!isCurrentValid) {
      issues.push({
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        currentCategory: product.category,
        expectedCategory,
        reason: `categoria "${product.category}" não faz parte das 12 categorias oficiais (${CANONICAL_CATEGORIES.join(", ")})`,
        canAutoFix: false,
      });
    }
  }

  console.log("\n--------------------------------------------------");
  if (issues.length === 0) {
    console.log("Nenhum produto com categoria errada encontrado! Tudo certo.");
    console.log("--------------------------------------------------\n");
    return;
  }

  console.log(`Encontrados ${issues.length} produto(s) com categoria incorreta:\n`);

  issues.forEach((issue, idx) => {
    console.log(`[${idx + 1}] ${issue.name} (${issue.slug})`);
    console.log(
      `    Atual: "${issue.currentCategory}"  --->  Sugerida: "${issue.expectedCategory}"`
    );
    console.log(`    Motivo: ${issue.reason}`);
  });

  console.log("\n--------------------------------------------------");

  if (!shouldFix) {
    console.log(
      "Modo apenas leitura. Para corrigir automaticamente no Supabase, execute:"
    );
    console.log("  npm run categories:fix");
    console.log("--------------------------------------------------\n");
    return;
  }

  let fixed = 0;
  let skipped = 0;

  for (const issue of issues) {
    if (!issue.canAutoFix) {
      skipped += 1;
      console.log(
        `[Pulado] ${issue.name}: categoria sugerida "${issue.expectedCategory}" precisa de revisão manual.`
      );
      continue;
    }

    const { error: updateErr } = await supabase
      .from("products")
      .update({ category: issue.expectedCategory })
      .eq("id", issue.id);

    if (updateErr) {
      console.error(
        `[ERRO] Falha ao atualizar ${issue.slug}: ${updateErr.message}`
      );
    } else {
      fixed += 1;
      console.log(
        `[Corrigido] ${issue.name}: "${issue.currentCategory}" -> "${issue.expectedCategory}"`
      );
    }
  }

  console.log("\n==================================================");
  console.log(
    `Correção concluída: ${fixed} produto(s) corrigido(s) | ${skipped} para revisão manual.`
  );
  console.log("==================================================\n");
}

main().catch((err) => {
  console.error(
    "[Erro na auditoria de categorias]",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
