export type ImageSearchSource = "auto" | "wikimedia" | "serper";

export interface FoundImageResult {
  url: string;
  source: "wikimedia" | "serper";
}

interface WikimediaQueryResponse {
  query?: {
    pages?: Record<
      string,
      {
        title?: string;
        imageinfo?: Array<{
          url?: string;
          thumburl?: string;
          width?: number;
          height?: number;
          mime?: string;
        }>;
      }
    >;
  };
}

interface SerperImageItem {
  title?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  domain?: string;
}

interface SerperImagesResponse {
  images?: SerperImageItem[];
}

const BLOCKED_IMAGE_PATTERNS = [
  /shutterstock\./i,
  /istockphoto\./i,
  /gettyimages\./i,
  /alamy\./i,
  /dreamstime\./i,
  /123rf\./i,
  /depositphotos\./i,
  /vecteezy\./i,
  /pinterest\./i,
  /pinimg\./i,
  /instagram\./i,
  /facebook\./i,
  /fbcdn\./i,
  /tiktok\./i,
  /youtube\.com/i,
  /ytimg\.com/i,
  /lookaside\./i,
  /encrypted-tbn/i,
  /\.svg(?:\?|$)/i,
  /\.gif(?:\?|$)/i,
  /logo|wordmark|icon|banner|flag|screenshot|diagram/i,
];

const PREFERRED_HOST_SCORES: Array<[RegExp, number]> = [
  [/m\.media-amazon\.com/i, 100],
  [/images\.samsung\.com/i, 98],
  [/store\.storeimages\.cdn-apple\.com/i, 98],
  [/mlstatic\.com/i, 95],
  [/images\.kabum\.com\.br/i, 94],
  [/mlcdn\.com\.br/i, 92],
  [/magazineluiza\.com\.br/i, 90],
  [/upload\.wikimedia\.org/i, 90],
  [/static\.pub/i, 88],
  [/logitech\.com/i, 88],
  [/jbl\.com/i, 88],
  [/sony\.com/i, 88],
  [/dell\.com/i, 88],
  [/lg\.com/i, 88],
  [/asus\.com/i, 86],
  [/acer\.com/i, 86],
  [/gopro\.com/i, 86],
  [/canon\./i, 86],
  [/dji\.com/i, 86],
  [/nintendo\.com/i, 86],
  [/playstation\.com/i, 86],
  [/xbox\.com/i, 86],
];

export function hasSerperApiKey(): boolean {
  return Boolean(process.env.SERPER_API_KEY?.trim());
}

function isCleanImageUrl(url: string): boolean {
  if (!/^https:\/\//i.test(url)) return false;
  return !BLOCKED_IMAGE_PATTERNS.some((pattern) => pattern.test(url));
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
    "pro",
    "plus",
    "smart",
    "tv",
    "com",
    "de",
    "para",
    "geracao",
    "usb",
    "rgb",
    "ips",
    "oled",
    "qled",
    brand.toLowerCase(),
  ]);

  return productName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(
      (token) =>
        token.length >= 2 &&
        !stopWords.has(token) &&
        !/^\d+(gb|tb|mm|hz)$/.test(token)
    );
}

function scoreTitleMatch(candidateTitle: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const normalized = candidateTitle
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  let matched = 0;
  for (const token of tokens) {
    if (normalized.includes(token)) {
      matched += 1;
    }
  }
  return matched / tokens.length;
}

async function validateImageUrl(url: string): Promise<boolean> {
  if (!isCleanImageUrl(url)) return false;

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
      const contentType = head.headers.get("content-type") || "";
      if (!contentType || contentType.toLowerCase().startsWith("image/")) {
        return true;
      }
    }

    // Alguns CDNs rejeitam HEAD (405/403) mas servem GET normalmente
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
        const contentType = getRes.headers.get("content-type") || "";
        return contentType.toLowerCase().startsWith("image/");
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Busca imagens de licença livre na Wikimedia Commons (100% gratuito, sem API key).
 * Usa correspondência estrita de tokens do modelo para evitar fotos erradas.
 */
export async function searchWikimediaProductImage(input: {
  name: string;
  brand: string;
}): Promise<FoundImageResult | null> {
  // Simplifica a query removendo capacidade de armazenamento/polegadas para aumentar match na Wikimedia
  const cleanQuery = input.name
    .replace(/\b\d+\s?(gb|tb|mm|hz|polegadas)\b/gi, "")
    .replace(/\b(intel core i\d|rtx \d+|edicao digital|com leitor de disco)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(
    cleanQuery
  )}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=800&format=json`;

  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "ComparaTech/1.0 (https://github.com/reviews-site)",
        Accept: "application/json",
      },
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as WikimediaQueryResponse;
    const pages = Object.values(payload.query?.pages ?? {});
    if (pages.length === 0) return null;

    const modelTokens = extractModelTokens(cleanQuery, input.brand);
    const ranked: Array<{ url: string; score: number }> = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      const candidateUrl = info?.thumburl || info?.url;
      if (!candidateUrl || !info) continue;

      const mime = (info.mime || "").toLowerCase();
      if (!mime.includes("jpeg") && !mime.includes("png") && !mime.includes("webp")) {
        continue;
      }

      if ((info.width ?? 0) < 300 || (info.height ?? 0) < 250) {
        continue;
      }

      const ratio = (info.width ?? 1) / Math.max(info.height ?? 1, 1);
      if (ratio < 0.45 || ratio > 2.3) {
        continue;
      }

      const titleText = `${page.title ?? ""} ${candidateUrl}`;
      if (BLOCKED_IMAGE_PATTERNS.some((p) => p.test(titleText))) {
        continue;
      }

      const matchScore = scoreTitleMatch(titleText, modelTokens);
      // Exige alta correspondência para evitar fotos genéricas de outro aparelho
      if (matchScore < 0.65) {
        continue;
      }

      ranked.push({ url: candidateUrl, score: matchScore });
    }

    ranked.sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best) return null;

    return {
      url: best.url,
      source: "wikimedia",
    };
  } catch {
    return null;
  }
}

/**
 * Busca imagens de produtos via Serper.dev Google Images (2.500 buscas grátis sem cartão).
 * Prioriza CDNs oficiais de fabricantes e grandes lojas, validando HTTP 200 antes de salvar.
 */
export async function searchSerperProductImage(input: {
  name: string;
  brand: string;
  category?: string;
}): Promise<FoundImageResult | null> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch("https://google.serper.dev/images", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        q: `${input.name} produto foto oficial`,
        gl: "br",
        hl: "pt-br",
        num: 10,
      }),
    });

    if (!response.ok) {
      throw new Error(`Serper HTTP ${response.status}`);
    }

    const payload = (await response.json()) as SerperImagesResponse;
    const items = payload.images ?? [];
    if (items.length === 0) return null;

    const modelTokens = extractModelTokens(input.name, input.brand);

    const scored = items
      .filter((item): item is SerperImageItem & { imageUrl: string } => {
        if (!item.imageUrl || !isCleanImageUrl(item.imageUrl)) return false;
        const w = item.imageWidth ?? 600;
        const h = item.imageHeight ?? 600;
        if (w < 300 || h < 250) return false;
        const ratio = w / Math.max(h, 1);
        return ratio >= 0.45 && ratio <= 2.2;
      })
      .map((item) => {
        let hostScore = 40;
        for (const [pattern, weight] of PREFERRED_HOST_SCORES) {
          if (pattern.test(item.imageUrl)) {
            hostScore = weight;
            break;
          }
        }
        const titleScore =
          scoreTitleMatch(item.title ?? "", modelTokens) * 50;
        return {
          url: item.imageUrl,
          score: hostScore + titleScore,
        };
      })
      .sort((a, b) => b.score - a.score);

    for (const candidate of scored.slice(0, 5)) {
      const ok = await validateImageUrl(candidate.url);
      if (ok) {
        return {
          url: candidate.url,
          source: "serper",
        };
      }
    }

    return null;
  } catch (err) {
    console.warn(
      "[Serper] Falha na busca de imagem:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

export async function findProductImageUrl(input: {
  name: string;
  brand: string;
  category?: string;
  source?: ImageSearchSource;
}): Promise<FoundImageResult | null> {
  const mode = input.source ?? "auto";

  if (mode === "wikimedia") {
    return searchWikimediaProductImage(input);
  }

  if (mode === "serper") {
    return searchSerperProductImage(input);
  }

  // Modo auto: tenta Wikimedia Commons (grátis, sem chave) -> fallback Serper Google Images
  const wiki = await searchWikimediaProductImage(input);
  if (wiki) return wiki;

  if (hasSerperApiKey()) {
    return searchSerperProductImage(input);
  }

  return null;
}
