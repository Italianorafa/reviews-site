import {
  fetchIcecatProduct,
  hasIcecatCredentials,
  normalizeGtin,
} from "@/lib/sources/icecat";

export type ImageSearchSource = "authorized" | "icecat" | "official";

export interface FoundImageResult {
  url: string;
  source: "open_icecat" | "official_brand";
  icecatId?: string | null;
  gtin?: string | null;
  productCode?: string | null;
}

interface SerperWebSearchResponse {
  organic?: Array<{
    title?: string;
    link?: string;
  }>;
}

interface SerperImageItem {
  title?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  link?: string;
}

interface SerperImagesResponse {
  images?: SerperImageItem[];
}

/**
 * Domínios oficiais autorizados por fabricante (para marcas que não estão
 * no catálogo aberto do Open Icecat, como Apple, Nintendo, PlayStation etc.).
 */
const BRAND_OFFICIAL_DOMAINS: Record<string, string[]> = {
  samsung: ["samsung.com", "images.samsung.com"],
  apple: ["apple.com", "store.storeimages.cdn-apple.com", "cdsassets.apple.com"],
  motorola: ["motorola.com.br", "motorola.com"],
  xiaomi: ["mi.com", "xiaomi.com", "i01.appmifile.com", "i02.appmifile.com"],
  lenovo: ["lenovo.com", "static.pub"],
  acer: ["acer.com", "static.acer.com"],
  dell: ["dell.com", "dellcdn.com", "i.dell.com"],
  asus: ["asus.com", "dlcdnwebimgs.asus.com"],
  hp: ["hp.com", "ssl-product-images.www8-hp.com"],
  jbl: ["jbl.com.br", "jbl.com", "harmanaudio.com"],
  sony: ["sony.com.br", "sony.com", "sony.scene7.com"],
  qcy: ["qcy.com", "qcy.com.br"],
  anker: ["anker.com", "soundcore.com"],
  amazfit: ["amazfit.com"],
  huawei: ["huawei.com", "consumer.huawei.com"],
  garmin: ["garmin.com", "res.garmin.com"],
  lg: ["lg.com"],
  aoc: ["aoc.com"],
  tcl: ["tcl.com"],
  philco: ["philco.com.br"],
  hisense: ["hisense.com", "hisense.com.br"],
  amazon: ["aboutamazon.com", "m.media-amazon.com"],
  edifier: ["edifier.com.br", "edifier.com"],
  logitech: ["logitech.com", "logitechg.com", "resource.logitech.com", "resource.logitechg.com"],
  redragon: ["redragon.com.br", "redragonzone.com", "redragonshop.com"],
  hyperx: ["hyperx.com"],
  keychron: ["keychron.com"],
  razer: ["razer.com", "assets2.razerzone.com", "assets3.razerzone.com"],
  playstation: ["playstation.com", "gmedia.playstation.com"],
  xbox: ["xbox.com", "microsoft.com", "store-images.s-microsoft.com"],
  microsoft: ["xbox.com", "microsoft.com", "store-images.s-microsoft.com"],
  nintendo: ["nintendo.com", "assets.nintendo.com"],
  valve: ["steampowered.com", "steamdeck.com", "shared.fastly.steamstatic.com"],
  steam: ["steampowered.com", "steamdeck.com", "shared.fastly.steamstatic.com"],
  gopro: ["gopro.com"],
  canon: ["canon.com.br", "canon.com", "usa.canon.com"],
  dji: ["dji.com", "djicdn.com", "dji-official-fe.djicdn.com"],
  fujifilm: ["fujifilm.com", "instax.com"],
  insta360: ["insta360.com"],
};

const BLOCKED_URL_PATTERNS = [
  /\.svg(?:\?|$)/i,
  /\.gif(?:\?|$)/i,
  /logo|wordmark|favicon|icon|banner|sprite|avatar|badge|flag/i,
  /encrypted-tbn|lookaside|wikimedia\.org/i,
];

export function hasSerperApiKey(): boolean {
  return Boolean(process.env.SERPER_API_KEY?.trim());
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function getOfficialDomainsForBrand(brand: string, productName: string): string[] {
  const combined = normalizeText(`${brand} ${productName}`);

  // Sub-marcas com domínios dedicados têm prioridade sobre a empresa-mãe
  if (combined.includes("playstation")) return BRAND_OFFICIAL_DOMAINS.playstation;
  if (combined.includes("xbox")) return BRAND_OFFICIAL_DOMAINS.xbox;
  if (combined.includes("steam deck")) return BRAND_OFFICIAL_DOMAINS.valve;
  if (combined.includes("instax")) return ["instax.com", "fujifilm.com"];
  if (combined.includes("soundcore")) return ["soundcore.com", "anker.com"];

  const brandKey = normalizeText(brand).trim();
  if (BRAND_OFFICIAL_DOMAINS[brandKey]) {
    return BRAND_OFFICIAL_DOMAINS[brandKey];
  }

  for (const [key, domains] of Object.entries(BRAND_OFFICIAL_DOMAINS)) {
    if (combined.includes(key)) {
      return domains;
    }
  }

  return [];
}

/**
 * Verifica se uma URL já salva pertence ao Open Icecat ou ao domínio oficial
 * do fabricante do produto (usado para substituir fotos antigas não autorizadas).
 */
export function isAuthorizedImageUrl(
  url: string | null | undefined,
  brand: string,
  productName = ""
): boolean {
  if (!url || !/^https:\/\//i.test(url)) return false;

  try {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname === "images.icecat.biz" || hostname.endsWith(".icecat.biz")) {
      return true;
    }

    const officialDomains = getOfficialDomainsForBrand(brand, productName);
    return officialDomains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

function extractModelTokens(productName: string, brand: string): string[] {
  const stopWords = new Set([
    "5g",
    "4g",
    "4k",
    "hd",
    "full",
    "uhd",
    "gb",
    "tb",
    "ram",
    "ssd",
    "polegadas",
    "intel",
    "core",
    "edicao",
    "digital",
    "sem",
    "fio",
    "com",
    "de",
    "para",
    "geracao",
    "usb",
    "rgb",
    "ips",
    "oled",
    "qled",
    "combo",
    "leitor",
    "disco",
    normalizeText(brand),
  ]);

  return normalizeText(productName)
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(
      (token) =>
        token.length >= 2 &&
        !stopWords.has(token) &&
        !/^\d+(gb|tb|mm|hz)$/.test(token)
    );
}

function matchesBrandAndModel(
  candidateText: string,
  brand: string,
  modelTokens: string[]
): boolean {
  const normalized = normalizeText(candidateText);
  const brandNorm = normalizeText(brand);

  // Exige presença da marca OU correspondência muito alta do modelo
  const hasBrand = brandNorm.length >= 2 && normalized.includes(brandNorm);
  if (modelTokens.length === 0) return hasBrand;

  const matchedCount = modelTokens.filter((t) => normalized.includes(t)).length;
  const ratio = matchedCount / modelTokens.length;

  if (hasBrand) {
    return ratio >= 0.5;
  }
  return modelTokens.length >= 2 && ratio >= 0.8;
}

async function validateImageUrl(url: string): Promise<boolean> {
  if (!/^https:\/\//i.test(url)) return false;
  if (BLOCKED_URL_PATTERNS.some((p) => p.test(url))) return false;

  try {
    const head = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: "image/*,*/*;q=0.8",
        "User-Agent": "Mozilla/5.0 (compatible; ComparaTechImageCheck/1.0)",
      },
    });

    if (head.ok) {
      const ct = (head.headers.get("content-type") || "").toLowerCase();
      if (!ct || ct.startsWith("image/")) return true;
    }

    if (head.status === 405 || head.status === 403) {
      const getRes = await fetch(url, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(6000),
        headers: {
          Accept: "image/*",
          Range: "bytes=0-1024",
          "User-Agent": "Mozilla/5.0 (compatible; ComparaTechImageCheck/1.0)",
        },
      });
      if (getRes.ok || getRes.status === 206) {
        const ct = (getRes.headers.get("content-type") || "").toLowerCase();
        return ct.startsWith("image/");
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Extrai o `icecat_id` de uma URL oficial do catálogo Icecat, ex.:
 * https://icecat.biz/p/logitech/920-004423/keyboards-k120-14319544.html -> "14319544"
 */
function extractIcecatIdFromUrl(url: string): string | null {
  const match = url.match(/icecat\.biz\/(?:[a-z-]+\/)?p\/[^/]+\/[^/]+\/[^/?#]+-(\d+)\.html/i);
  return match?.[1] ?? null;
}

/**
 * 1ª Camada (Autorizada): Open Icecat
 * - Usa `icecatId`, `gtin` ou `brand+productCode` se já existirem no produto.
 * - Caso contrário, localiza a página do produto em `site:icecat.biz` via Serper
 *   e consulta a API oficial `live.icecat.biz/api/` para trazer a foto oficial
 *   autorizada pelo fabricante + EAN/GTIN + SKU.
 */
export async function findOpenIcecatAuthorizedImage(input: {
  name: string;
  brand: string;
  icecatId?: string | null;
  gtin?: string | null;
  productCode?: string | null;
}): Promise<FoundImageResult | null> {
  if (!hasIcecatCredentials()) {
    return null;
  }

  // Tentativa direta se o produto já tiver metadados do Icecat/GTIN
  if (input.icecatId || normalizeGtin(input.gtin) || input.productCode) {
    const direct = await fetchIcecatProduct({
      icecatId: input.icecatId ?? undefined,
      gtin: input.gtin ?? undefined,
      brand: input.brand,
      productCode: input.productCode ?? undefined,
    });

    if (direct?.imageUrl) {
      return {
        url: direct.imageUrl,
        source: "open_icecat",
        icecatId: direct.specsRaw.icecat_id ?? null,
        gtin: direct.specsRaw.gtin ?? null,
        productCode: direct.specsRaw.product_code ?? null,
      };
    }
  }

  // Sem GTIN/SKU ainda: descobre o icecat_id oficial via busca `site:icecat.biz`
  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (!serperKey) {
    return null;
  }

  const cleanName = input.name
    .replace(/\b(polegadas|edicao digital|com leitor de disco|sem fio)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  try {
    const response = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "X-API-KEY": serperKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: `site:icecat.biz/p ${cleanName}`,
        num: 6,
      }),
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as SerperWebSearchResponse;
    const modelTokens = extractModelTokens(cleanName, input.brand);

    for (const item of payload.organic ?? []) {
      if (!item.link) continue;
      const icecatId = extractIcecatIdFromUrl(item.link);
      if (!icecatId) continue;

      const candidateText = `${item.title ?? ""} ${item.link}`;
      if (!matchesBrandAndModel(candidateText, input.brand, modelTokens)) {
        continue;
      }

      const icecatProduct = await fetchIcecatProduct({ icecatId });
      if (icecatProduct?.imageUrl) {
        return {
          url: icecatProduct.imageUrl,
          source: "open_icecat",
          icecatId: icecatProduct.specsRaw.icecat_id ?? icecatId,
          gtin: icecatProduct.specsRaw.gtin ?? null,
          productCode: icecatProduct.specsRaw.product_code ?? null,
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * 2ª Camada (Autorizada): Domínio oficial do próprio fabricante
 * Restringe a busca EXCLUSIVAMENTE ao domínio oficial da marca do produto
 * (ex.: site:apple.com, site:samsung.com, site:logitech.com), exigindo
 * correspondência de marca + modelo + validação HTTP 200.
 */
export async function findOfficialBrandDomainImage(input: {
  name: string;
  brand: string;
}): Promise<FoundImageResult | null> {
  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (!serperKey) return null;

  const officialDomains = getOfficialDomainsForBrand(input.brand, input.name);
  if (officialDomains.length === 0) return null;

  // Usa o domínio principal da marca na consulta
  const primarySite = officialDomains[0];
  const modelTokens = extractModelTokens(input.name, input.brand);

  try {
    const response = await fetch("https://google.serper.dev/images", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "X-API-KEY": serperKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: `site:${primarySite} ${input.name}`,
        gl: "br",
        hl: "pt-br",
        num: 8,
      }),
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as SerperImagesResponse;

    for (const item of payload.images ?? []) {
      const imageUrl = item.imageUrl;
      if (!imageUrl || !/^https:\/\//i.test(imageUrl)) continue;
      if (BLOCKED_URL_PATTERNS.some((p) => p.test(imageUrl))) continue;

      // Exige que a própria URL da imagem seja hospedada no domínio oficial do fabricante
      if (!isAuthorizedImageUrl(imageUrl, input.brand, input.name)) continue;

      const w = item.imageWidth ?? 600;
      const h = item.imageHeight ?? 600;
      if (w < 300 || h < 250) continue;
      const ratio = w / Math.max(h, 1);
      if (ratio < 0.45 || ratio > 2.2) continue;

      const candidateText = `${item.title ?? ""} ${item.link ?? ""} ${imageUrl}`;
      if (!matchesBrandAndModel(candidateText, input.brand, modelTokens)) {
        continue;
      }

      if (await validateImageUrl(imageUrl)) {
        return {
          url: imageUrl,
          source: "official_brand",
        };
      }
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Busca exclusivamente imagens oficiais autorizadas:
 * - "icecat": somente Open Icecat (`images.icecat.biz`)
 * - "official": somente domínio oficial do fabricante
 * - "authorized" (padrão): Open Icecat primeiro -> domínio oficial do fabricante
 */
export async function findProductImageUrl(input: {
  name: string;
  brand: string;
  category?: string;
  icecatId?: string | null;
  gtin?: string | null;
  productCode?: string | null;
  source?: ImageSearchSource;
}): Promise<FoundImageResult | null> {
  const mode = input.source ?? "authorized";

  if (mode === "icecat") {
    return findOpenIcecatAuthorizedImage(input);
  }

  if (mode === "official") {
    return findOfficialBrandDomainImage(input);
  }

  const icecatResult = await findOpenIcecatAuthorizedImage(input);
  if (icecatResult) {
    return icecatResult;
  }

  return findOfficialBrandDomainImage(input);
}
