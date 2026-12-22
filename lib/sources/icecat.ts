import {
  normalizeCategorySlug,
  type ExtractedProductData,
} from "@/lib/sources/url-extractor";
import type { MercadoLivreRawAttribute } from "@/types/database";

const ICECAT_LIVE_API_URL = "https://live.icecat.biz/api/";

interface IcecatFeature {
  Feature?: {
    Name?: {
      Value?: string;
    };
  };
  PresentationValue?: string;
  Value?: string;
}

interface IcecatFeatureGroup {
  FeatureGroup?: {
    Name?: {
      Value?: string;
    };
  };
  Features?: IcecatFeature[];
}

interface IcecatGalleryItem {
  Pic?: string;
  Pic500x500?: string;
  LowPic?: string;
}

interface IcecatApiResponse {
  msg?: string;
  data?: {
    GeneralInfo?: {
      IcecatId?: number;
      Title?: string;
      ProductName?: string;
      Brand?: string;
      BrandPartCode?: string;
      GTIN?: string[];
      Category?: {
        Name?: {
          Value?: string;
        };
      };
      SummaryDescription?: {
        ShortSummaryDescription?: string;
      };
    };
    Image?: {
      HighPic?: string;
      Pic500x500?: string;
      LowPic?: string;
    };
    Gallery?: IcecatGalleryItem[];
    FeaturesGroups?: IcecatFeatureGroup[];
  };
}

export interface IcecatLookupInput {
  icecatId?: string;
  gtin?: string;
  brand?: string;
  productCode?: string;
}

export function hasIcecatCredentials(): boolean {
  return Boolean(process.env.ICECAT_USERNAME?.trim());
}

/**
 * Normaliza um código EAN/GTIN (remove espaços/hífens e valida 8 a 14 dígitos).
 */
export function normalizeGtin(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length <= 14) {
    return digits;
  }
  return null;
}

function buildIcecatUrl(
  username: string,
  language: string,
  input: IcecatLookupInput
): string | null {
  const params = new URLSearchParams({
    UserName: username,
    Language: language,
  });

  const icecatId = input.icecatId?.replace(/\D/g, "");
  const gtin = normalizeGtin(input.gtin);

  if (icecatId) {
    params.set("icecat_id", icecatId);
  } else if (gtin) {
    params.set("GTIN", gtin);
  } else if (input.brand?.trim() && input.productCode?.trim()) {
    params.set("Brand", input.brand.trim());
    params.set("ProductCode", input.productCode.trim());
  } else {
    return null;
  }

  return `${ICECAT_LIVE_API_URL}?${params.toString()}`;
}

async function fetchIcecatInLanguage(
  username: string,
  language: string,
  input: IcecatLookupInput
): Promise<IcecatApiResponse["data"] | null> {
  const url = buildIcecatUrl(username, language, input);
  if (!url) return null;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      Accept: "application/json",
      "User-Agent": "ComparaTech/1.0 (OpenIcecatClient)",
    },
  });

  if (!response.ok) {
    if (response.status === 404 || response.status === 400) {
      return null;
    }
    throw new Error(`Open Icecat HTTP ${response.status}`);
  }

  const payload = (await response.json().catch(() => ({}))) as IcecatApiResponse;
  if (!payload.data?.GeneralInfo) {
    return null;
  }

  return payload.data;
}

function extractIcecatAttributes(
  groups?: IcecatFeatureGroup[]
): MercadoLivreRawAttribute[] {
  if (!Array.isArray(groups)) return [];

  const attrs: MercadoLivreRawAttribute[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    const groupName = group.FeatureGroup?.Name?.Value?.trim();
    for (const item of group.Features ?? []) {
      const featureName = item.Feature?.Name?.Value?.trim();
      const rawVal = (item.PresentationValue || item.Value || "").trim();

      if (!featureName || !rawVal || rawVal === "N" || rawVal === "-") {
        continue;
      }

      const label =
        groupName && featureName.length < 18
          ? `${groupName} — ${featureName}`
          : featureName;
      const dedupeKey = label.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      attrs.push({
        id: `ICECAT_${attrs.length + 1}`,
        name: label,
        value_name: rawVal.slice(0, 200),
      });

      if (attrs.length >= 40) {
        return attrs;
      }
    }
  }

  return attrs;
}

/**
 * Consulta a Open Icecat Live JSON API (gratuita para marcas participantes)
 * usando EAN/GTIN ou Marca + Código do Modelo (MPN/SKU).
 * Retorna ficha técnica oficial estruturada + foto oficial autorizada pelo fabricante.
 */
export async function fetchIcecatProduct(
  input: IcecatLookupInput
): Promise<ExtractedProductData | null> {
  const username = process.env.ICECAT_USERNAME?.trim();
  if (!username) {
    return null;
  }

  const preferredLang = process.env.ICECAT_LANGUAGE?.trim() || "pt";
  const languages =
    preferredLang.toLowerCase() === "en" ? ["en"] : [preferredLang, "en"];

  let data: IcecatApiResponse["data"] | null = null;

  for (const lang of languages) {
    try {
      data = await fetchIcecatInLanguage(username, lang, input);
      if (data) break;
    } catch (err) {
      console.warn(
        `[Icecat] Falha na consulta (${lang}):`,
        err instanceof Error ? err.message : String(err)
      );
      return null;
    }
  }

  if (!data?.GeneralInfo) {
    return null;
  }

  const info = data.GeneralInfo;
  const brand = info.Brand?.trim() || input.brand?.trim() || "Genérica";
  const rawTitle =
    info.Title?.trim() ||
    [brand, info.ProductName?.trim()].filter(Boolean).join(" ").trim();

  if (!rawTitle) {
    return null;
  }

  const rawCategory = info.Category?.Name?.Value?.trim() || "tecnologia";
  const gtin = normalizeGtin(info.GTIN?.[0] || input.gtin);
  const productCode =
    info.BrandPartCode?.trim() || input.productCode?.trim() || null;

  const imageUrl =
    data.Image?.HighPic ||
    data.Image?.Pic500x500 ||
    data.Gallery?.[0]?.Pic ||
    data.Gallery?.[0]?.Pic500x500 ||
    data.Image?.LowPic ||
    null;

  const attributes = extractIcecatAttributes(data.FeaturesGroups);

  if (
    info.SummaryDescription?.ShortSummaryDescription &&
    attributes.length < 15
  ) {
    attributes.push({
      id: "ICECAT_SUMMARY",
      name: "Resumo oficial do fabricante",
      value_name: info.SummaryDescription.ShortSummaryDescription.slice(0, 350),
    });
  }

  return {
    source: "open_icecat",
    sourceId: String(info.IcecatId ?? gtin ?? productCode ?? rawTitle),
    name: rawTitle,
    brand,
    category: normalizeCategorySlug(rawCategory),
    imageUrl,
    affiliateUrl: null,
    inStock: true,
    specsRaw: {
      source: "open_icecat",
      source_id: String(info.IcecatId ?? ""),
      icecat_id: info.IcecatId ? String(info.IcecatId) : null,
      gtin,
      product_code: productCode,
      category_name: rawCategory,
      price: null,
      currency_id: "BRL",
      permalink: null,
      attributes,
    },
  };
}
