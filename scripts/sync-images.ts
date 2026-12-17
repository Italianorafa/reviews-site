import { config as loadEnv } from "dotenv";
import path from "node:path";
import {
  findProductImageUrl,
  hasSerperApiKey,
  type ImageSearchSource,
} from "../lib/sources/image-finder";
import { normalizeCategorySlug } from "../lib/sources/url-extractor";
import { getSupabaseAdminClient } from "../lib/supabase/server";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface SyncOptions {
  source: ImageSearchSource;
  category?: string;
  limit?: number;
  delayMs: number;
  overwrite: boolean;
}

function parseArgs(argv: string[]): SyncOptions {
  let source: ImageSearchSource = "auto";
  let category: string | undefined;
  let limit: number | undefined;
  let delayMs = 700;
  let overwrite = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--source" && argv[i + 1]) {
      const val = argv[i + 1].toLowerCase();
      if (val === "auto" || val === "wikimedia" || val === "serper") {
        source = val;
      } else {
        throw new Error(
          `Valor inválido para --source: "${argv[i + 1]}". Use: auto, wikimedia ou serper.`
        );
      }
      i += 1;
    } else if (arg === "--category" && argv[i + 1]) {
      category = normalizeCategorySlug(argv[i + 1]);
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
    } else if (arg === "--overwrite") {
      overwrite = true;
    }
  }

  return { source, category, limit, delayMs, overwrite };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const supabase = getSupabaseAdminClient();

  if (options.source === "serper" && !hasSerperApiKey()) {
    throw new Error(
      "Modo --source serper exige SERPER_API_KEY no .env.local (crie grátis em https://serper.dev)."
    );
  }

  let query = supabase
    .from("products")
    .select("id, slug, name, brand, category, image_url")
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (!options.overwrite) {
    query = query.is("image_url", null);
  }

  if (options.category) {
    query = query.eq("category", options.category);
  }

  if (options.limit) {
    query = query.limit(options.limit);
  }

  const { data: products, error } = await query;

  if (error) {
    throw new Error(`Erro ao consultar produtos no Supabase: ${error.message}`);
  }

  const list = products ?? [];
  if (list.length === 0) {
    console.log(
      "[Imagens] Nenhum produto pendente de imagem encontrado no Supabase!"
    );
    return;
  }

  console.log(
    `[Imagens] Buscando URLs leves para ${list.length} produto(s) (modo: ${options.source}${
      options.source === "auto"
        ? hasSerperApiKey()
          ? " = Wikimedia -> Serper"
          : " = apenas Wikimedia (adicione SERPER_API_KEY para cobertura ~100%)"
        : ""
    })...`
  );

  let updatedWikimedia = 0;
  let updatedSerper = 0;
  let notFound = 0;

  for (let i = 0; i < list.length; i += 1) {
    const product = list[i];
    const found = await findProductImageUrl({
      name: product.name,
      brand: product.brand,
      category: product.category,
      source: options.source,
    });

    if (!found) {
      notFound += 1;
      console.log(
        `[${i + 1}/${list.length}] SEM FOTO -> ${product.name} (mantém visual editorial)`
      );
    } else {
      const { error: updateErr } = await supabase
        .from("products")
        .update({ image_url: found.url })
        .eq("id", product.id);

      if (updateErr) {
        console.error(
          `[${i + 1}/${list.length}] ERRO DB -> ${product.name}: ${updateErr.message}`
        );
      } else {
        if (found.source === "wikimedia") updatedWikimedia += 1;
        else updatedSerper += 1;
        console.log(
          `[${i + 1}/${list.length}] OK (${found.source}) -> ${product.name}`
        );
      }
    }

    if (i < list.length - 1 && options.delayMs > 0) {
      await sleep(options.delayMs);
    }
  }

  const totalUpdated = updatedWikimedia + updatedSerper;
  console.log("\n==================================================");
  console.log(
    `Sincronização concluída: ${totalUpdated} atualizado(s) (${updatedWikimedia} Wikimedia, ${updatedSerper} Serper) | ${notFound} sem imagem`
  );
  if (notFound > 0 && !hasSerperApiKey()) {
    console.log(
      "Dica: para preencher os itens restantes, crie uma chave gratuita (2.500 buscas sem cartão) em https://serper.dev, adicione SERPER_API_KEY no .env.local e rode npm run images:sync novamente."
    );
  }
  console.log("==================================================");
}

main().catch((err) => {
  console.error("[Erro ao sincronizar imagens]", err instanceof Error ? err.message : err);
  process.exit(1);
});
