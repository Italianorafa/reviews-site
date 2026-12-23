import { NextResponse } from "next/server";
import { hasOpenAiCompatProviderKey } from "@/lib/ai/providers";
import { suggestModelsForQuery } from "@/lib/products/suggest";

export const maxDuration = 20;
export const dynamic = "force-dynamic";

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hora
const MAX_SUGGESTIONS_PER_WINDOW = 20;
const ipHits = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (ipHits.get(ip) ?? []).filter((ts) => ts > windowStart);

  if (recent.length >= MAX_SUGGESTIONS_PER_WINDOW) {
    ipHits.set(ip, recent);
    return false;
  }

  recent.push(now);
  ipHits.set(ip, recent);
  return true;
}

export async function POST(request: Request) {
  const hasAnyAi =
    hasOpenAiCompatProviderKey("nvidia") || hasOpenAiCompatProviderKey("groq");

  if (!hasAnyAi) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Sugestão inteligente indisponível no momento (verifique NVIDIA_API_KEY/GROQ_API_KEY).",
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

  const rawQuery = typeof body.query === "string" ? body.query.trim() : "";
  if (rawQuery.length < 2 || rawQuery.length > 110) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Digite pelo menos 2 caracteres (marca, tipo de produto ou parte do nome) para receber sugestões.",
      },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Muitas solicitações de sugestão em pouco tempo. Aguarde alguns minutos e tente novamente.",
      },
      { status: 429 }
    );
  }

  try {
    const suggestions = await suggestModelsForQuery(rawQuery);
    if (suggestions.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `Não conseguimos identificar modelos específicos para "${rawQuery}". Tente adicionar a marca ou tipo de produto.`,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      suggestions,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Não foi possível sugerir modelos agora.";
    console.error("[API /api/products/suggest] Erro:", message);
    return NextResponse.json(
      {
        ok: false,
        error: "Erro temporário ao sugerir modelos. Tente novamente em instantes.",
      },
      { status: 500 }
    );
  }
}
