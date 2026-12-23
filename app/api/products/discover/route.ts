import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { hasOpenAiCompatProviderKey } from "@/lib/ai/providers";
import {
  discoverAndSaveProduct,
  validateDiscoveryQuery,
  type DiscoveredProductResult,
} from "@/lib/products/discover";
import { slugify } from "@/lib/utils";

export const maxDuration = 45;
export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hora
const MAX_REQUESTS_PER_WINDOW = 6;

const ipHits = new Map<string, number[]>();
const inFlightDiscoveries = new Map<string, Promise<DiscoveredProductResult>>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recentHits = (ipHits.get(ip) ?? []).filter((ts) => ts > windowStart);

  if (recentHits.length >= MAX_REQUESTS_PER_WINDOW) {
    const oldest = recentHits[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    ipHits.set(ip, recentHits);
    return { allowed: false, retryAfterSec };
  }

  recentHits.push(now);
  ipHits.set(ip, recentHits);
  return { allowed: true, retryAfterSec: 0 };
}

function isServerConfiguredForDiscovery(): boolean {
  const hasSupabaseAdmin = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
  const hasAnyAi =
    hasOpenAiCompatProviderKey("nvidia") || hasOpenAiCompatProviderKey("groq");
  return hasSupabaseAdmin && hasAnyAi;
}

export async function POST(request: Request) {
  if (!isServerConfiguredForDiscovery()) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "A busca sob demanda ainda não foi habilitada no servidor. Verifique as variáveis SUPABASE_SERVICE_ROLE_KEY e NVIDIA_API_KEY/GROQ_API_KEY.",
      },
      { status: 503 }
    );
  }

  let body: { query?: unknown };
  try {
    body = (await request.json()) as { query?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Requisição inválida." },
      { status: 400 }
    );
  }

  const rawQuery = typeof body.query === "string" ? body.query : "";
  const validation = validateDiscoveryQuery(rawQuery);

  if (!validation.valid) {
    return NextResponse.json(
      {
        ok: false,
        needsDisambiguation: Boolean(validation.needsDisambiguation),
        error: validation.reason || "Informe marca e modelo válidos.",
      },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfterSec / 60));
    return NextResponse.json(
      {
        ok: false,
        error: `Você atingiu o limite temporário de novas análises. Tente novamente em cerca de ${minutes} minuto(s).`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limit.retryAfterSec),
        },
      }
    );
  }

  const dedupeKey = slugify(validation.cleanedQuery) || validation.cleanedQuery;

  try {
    let promise = inFlightDiscoveries.get(dedupeKey);
    if (!promise) {
      promise = discoverAndSaveProduct(validation.cleanedQuery).finally(() => {
        inFlightDiscoveries.delete(dedupeKey);
      });
      inFlightDiscoveries.set(dedupeKey, promise);
    }

    const result = await promise;

    if (result.status === "created") {
      revalidatePath("/");
      revalidatePath(`/categoria/${result.product.category}`);
      revalidatePath(`/produto/${result.product.slug}`);
    }

    return NextResponse.json({
      ok: true,
      status: result.status,
      source: result.source,
      product: {
        slug: result.product.slug,
        name: result.product.name,
        brand: result.product.brand,
        category: result.product.category,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível consultar este produto agora.";
    console.error("[API /api/products/discover] Erro:", message);
    return NextResponse.json(
      {
        ok: false,
        error: message,
      },
      { status: 422 }
    );
  }
}
