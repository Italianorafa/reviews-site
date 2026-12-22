import { config as loadEnv } from "dotenv";
import path from "node:path";
import { normalizeCategorySlug } from "../lib/sources/url-extractor";
import { getSupabaseAdminClient } from "../lib/supabase/server";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

interface AffiliateSyncOptions {
  overwrite: boolean;
  category?: string;
}

function parseArgs(argv: string[]): AffiliateSyncOptions {
  let overwrite = false;
  let category: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--overwrite") {
      overwrite = true;
    } else if (arg === "--category" && argv[i + 1]) {
      category = normalizeCategorySlug(argv[i + 1]);
      i += 1;
    }
  }

  return { overwrite, category };
}

function buildAmazonBrazilAffiliateUrl(input: {
  name: string;
  asin?: string | null;
  tag: string;
}): string {
  const cleanAsin =
    input.asin && /^B0[A-Z0-9]{8}$/i.test(input.asin.trim())
      ? input.asin.trim().toUpperCase()
      : null;

  if (cleanAsin) {
    return `https://www.amazon.com.br/dp/${cleanAsin}?tag=${encodeURIComponent(
      input.tag
    )}`;
  }

  return `https://www.amazon.com.br/s?k=${encodeURIComponent(
    input.name.trim()
  )}&tag=${encodeURIComponent(input.tag)}`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const partnerTag = process.env.AMAZON_PARTNER_TAG?.trim();

  if (!partnerTag) {
    throw new Error(
      "Variável AMAZON_PARTNER_TAG não configurada no .env.local (ex: AMAZON_PARTNER_TAG=comparatech-20). Cadastre-se grátis em https://associados.amazon.com.br."
    );
  }

  const supabase = getSupabaseAdminClient();

  let query = supabase
    .from("products")
    .select("id, slug, name, category, affiliate_url, specs_raw")
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (!options.overwrite) {
    query = query.is("affiliate_url", null);
  }

  if (options.category) {
    query = query.eq("category", options.category);
  }

  const { data: products, error } = await query;

  if (error) {
    throw new Error(`Erro ao listar produtos no Supabase: ${error.message}`);
  }

  const list = products ?? [];
  if (list.length === 0) {
    console.log(
      "[Afiliados] Todos os produtos já possuem affiliate_url preenchido! (Use --overwrite para sobrescrever.)"
    );
    return;
  }

  console.log(
    `[Afiliados] Preenchendo links Amazon Associados Brasil (tag: ${partnerTag}) em ${list.length} produto(s)...`
  );

  let updated = 0;
  let failed = 0;

  for (const product of list) {
    const rawSourceId =
      typeof product.specs_raw?.source_id === "string"
        ? product.specs_raw.source_id
        : null;

    const affiliateUrl = buildAmazonBrazilAffiliateUrl({
      name: product.name,
      asin: rawSourceId,
      tag: partnerTag,
    });

    const { error: updateErr } = await supabase
      .from("products")
      .update({ affiliate_url: affiliateUrl })
      .eq("id", product.id);

    if (updateErr) {
      failed += 1;
      console.error(`  ERRO -> ${product.slug}: ${updateErr.message}`);
    } else {
      updated += 1;
    }
  }

  console.log("==================================================");
  console.log(
    `Sincronização concluída: ${updated} produto(s) com link Amazon ativo | ${failed} falha(s)`
  );
  console.log(
    "Dica: na Vercel, o cache ISR atualiza em até 24h (ou imediato se clicar em Redeploy)."
  );
  console.log("==================================================");
}

main().catch((err) => {
  console.error("[Erro em affiliates:sync]", err instanceof Error ? err.message : err);
  process.exit(1);
});
