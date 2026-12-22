import { config as loadEnv } from "dotenv";
import path from "node:path";
import { hasIcecatCredentials } from "../lib/sources/icecat";
import {
  findProductImageUrl,
  hasSerperApiKey,
  isAuthorizedImageUrl,
  type ImageSearchSource,
} from "../lib/sources/image-finder";
import { normalizeCategorySlug } from "../lib/sources/url-extractor";
import { getSupabaseAdminClient } from "../lib/supabase/server";
import type { SpecsRaw } from "../types/database";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface SyncOptions {
  source: ImageSearchSource;
  category?: string;
  limit?: number;
  delayMs: number;
  overwrite: boolean;
  replaceUnauthorized: boolean;
}

function parseArgs(argv: string[]): SyncOptions {
  let source: ImageSearchSource = "authorized";
  let category: string | undefined;
  let limit: number | undefined;
  let delayMs = 600;
  let overwrite = false;
  let replaceUnauthorized = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--source" && argv[i + 1]) {
      const val = argv[i + 1].toLowerCase();
      if (val === "authorized" || val === "icecat" || val === "official") {
        source = val;
      } else {
        throw new Error(
          `Valor inválido para --source: "${argv[i + 1]}". Use: authorized, icecat ou official.`
        );
      }
      i += 1;
    } else if (arg === "--only-icecat") {
      source = "icecat";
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
    } else if (arg === "--replace-unauthorized") {
      replaceUnauthorized = true;
    }
  }

  return {
    source,
    category,
    limit,
    delayMs,
    overwrite,
    replaceUnauthorized,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const supabase = getSupabaseAdminClient();

  if (options.source === "icecat" && !hasIcecatCredentials()) {
    throw new Error(
      "Modo --only-icecat / --source icecat exige ICECAT_USERNAME no .env.local."
    );
  }

  if (options.source === "official" && !hasSerperApiKey()) {
    throw new Error(
      "Modo --source official exige SERPER_API_KEY no .env.local."
    );
  }

  let query = supabase
    .from("products")
    .select("id, slug, name, brand, category, image_url, specs_raw")
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (!options.overwrite && !options.replaceUnauthorized) {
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

  const modeLabel =
    options.source === "authorized"
      ? "Open Icecat -> Domínio oficial do fabricante"
      : options.source === "icecat"
        ? "Somente Open Icecat (images.icecat.biz)"
        : "Somente domínio oficial do fabricante";

  console.log(
    `[Imagens] Verificando ${list.length} produto(s) | Modo: ${modeLabel}${
      options.replaceUnauthorized ? " | Limpando fotos não autorizadas" : ""
    }...`
  );

  let updatedIcecat = 0;
  let updatedOfficial = 0;
  let keptAuthorized = 0;
  let clearedUnauthorized = 0;
  let notFound = 0;

  for (let i = 0; i < list.length; i += 1) {
    const product = list[i];
    const currentIsAuthorized = isAuthorizedImageUrl(
      product.image_url,
      product.brand,
      product.name
    );

    // Quando --replace-unauthorized está ativo (sem --overwrite), preserva quem já tem foto autorizada
    if (options.replaceUnauthorized && !options.overwrite && currentIsAuthorized) {
      keptAuthorized += 1;
      console.log(
        `[${i + 1}/${list.length}] MANTIDA (já autorizada) -> ${product.name}`
      );
      continue;
    }

    const existingSpecs: SpecsRaw = product.specs_raw ?? {};
    const found = await findProductImageUrl({
      name: product.name,
      brand: product.brand,
      category: product.category,
      icecatId:
        typeof existingSpecs.icecat_id === "string"
          ? existingSpecs.icecat_id
          : null,
      gtin: typeof existingSpecs.gtin === "string" ? existingSpecs.gtin : null,
      productCode:
        typeof existingSpecs.product_code === "string"
          ? existingSpecs.product_code
          : null,
      source: options.source,
    });

    if (!found) {
      // Se havia uma imagem antiga NÃO autorizada (ex.: Wikimedia/navio), limpa para null
      if (product.image_url && !currentIsAuthorized) {
        const { error: clearErr } = await supabase
          .from("products")
          .update({ image_url: null })
          .eq("id", product.id);

        if (clearErr) {
          console.error(
            `[${i + 1}/${list.length}] ERRO AO LIMPAR -> ${product.name}: ${clearErr.message}`
          );
        } else {
          clearedUnauthorized += 1;
          console.log(
            `[${i + 1}/${list.length}] REMOVIDA (não autorizada) -> ${product.name} (usará visual editorial)`
          );
        }
      } else {
        notFound += 1;
        console.log(
          `[${i + 1}/${list.length}] SEM FOTO AUTORIZADA -> ${product.name} (mantém visual editorial)`
        );
      }
    } else {
      const nextSpecsRaw: SpecsRaw = {
        ...existingSpecs,
        ...(found.icecatId ? { icecat_id: found.icecatId } : {}),
        ...(found.gtin ? { gtin: found.gtin } : {}),
        ...(found.productCode ? { product_code: found.productCode } : {}),
      };

      const { error: updateErr } = await supabase
        .from("products")
        .update({
          image_url: found.url,
          specs_raw: nextSpecsRaw,
        })
        .eq("id", product.id);

      if (updateErr) {
        console.error(
          `[${i + 1}/${list.length}] ERRO DB -> ${product.name}: ${updateErr.message}`
        );
      } else {
        if (found.source === "open_icecat") updatedIcecat += 1;
        else updatedOfficial += 1;
        console.log(
          `[${i + 1}/${list.length}] OK (${found.source}) -> ${product.name}`
        );
      }
    }

    if (i < list.length - 1 && options.delayMs > 0) {
      await sleep(options.delayMs);
    }
  }

  const totalUpdated = updatedIcecat + updatedOfficial;
  console.log("\n==================================================");
  console.log(
    `Sincronização concluída: ${totalUpdated} foto(s) autorizada(s) (${updatedIcecat} Open Icecat, ${updatedOfficial} domínio oficial)`
  );
  console.log(
    `Mantidas (já autorizadas): ${keptAuthorized} | Não autorizadas removidas: ${clearedUnauthorized} | Sem foto autorizada: ${notFound}`
  );
  console.log("==================================================");
}

main().catch((err) => {
  console.error(
    "[Erro ao sincronizar imagens]",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
