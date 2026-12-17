const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const FALLBACK_GROQ_MODELS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b",
];
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";

const NON_CHAT_MODEL_PATTERN =
  /whisper|tts|orpheus|guard|safeguard|embed|rerank|moderation|vision-preview/i;

export interface JsonSchemaDefinition {
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
}

interface GroqChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

interface GroqModelsListResponse {
  data?: Array<{
    id?: string;
    active?: boolean;
  }>;
}

type GroqCallResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code?: string;
      message: string;
      retryAfterMs?: number;
    };

let resolvedWorkingModel: string | null = null;
let cachedDiscoveredModels: string[] | null = null;

export function hasGroqApiKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function getGroqModel(): string {
  return (
    resolvedWorkingModel || process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonResponse<T>(rawText: string, model: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error(`A Groq (${model}) não retornou um JSON válido.`);
  }
}

function isModelUnavailableError(
  status: number,
  code?: string,
  message?: string
): boolean {
  const text = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  return (
    status === 404 ||
    text.includes("model_not_found") ||
    text.includes("model_decommissioned") ||
    text.includes("does not exist") ||
    text.includes("decommissioned") ||
    text.includes("not found")
  );
}

function isRateLimitError(
  status: number,
  code?: string,
  message?: string
): boolean {
  const text = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  return (
    status === 429 ||
    text.includes("rate_limit") ||
    text.includes("rate limit") ||
    text.includes("too many requests") ||
    text.includes("tokens per minute") ||
    text.includes("requests per minute")
  );
}

function parseRetryAfterMs(headerValue: string | null, message?: string): number {
  if (headerValue) {
    const seconds = Number.parseFloat(headerValue);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(Math.ceil(seconds * 1000) + 500, 3000), 35000);
    }
  }

  // Algumas respostas 429 da Groq trazem "Please try again in 12.4s" na mensagem
  const msgMatch = message?.match(/try again in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (msgMatch?.[1]) {
    const seconds = Number.parseFloat(msgMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(Math.ceil(seconds * 1000) + 500, 3000), 35000);
    }
  }

  return 8000;
}

async function discoverActiveGroqChatModels(apiKey: string): Promise<string[]> {
  if (cachedDiscoveredModels) {
    return cachedDiscoveredModels;
  }

  try {
    const response = await fetch(GROQ_MODELS_URL, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) return [];

    const payload = (await response
      .json()
      .catch(() => ({}))) as GroqModelsListResponse;
    const ids = (payload.data ?? [])
      .filter(
        (m) => m.id && m.active !== false && !NON_CHAT_MODEL_PATTERN.test(m.id)
      )
      .map((m) => m.id as string);

    const scoreModel = (id: string): number => {
      const lower = id.toLowerCase();
      if (lower.includes("gpt-oss-120b")) return 100;
      if (lower.includes("qwen3.8")) return 95;
      if (lower.includes("qwen")) return 85;
      if (lower.includes("llama-4")) return 80;
      if (lower.includes("70b")) return 75;
      if (lower.includes("gpt-oss-20b")) return 70;
      if (lower.includes("llama")) return 60;
      return 50;
    };

    cachedDiscoveredModels = ids.sort((a, b) => scoreModel(b) - scoreModel(a));
    return cachedDiscoveredModels;
  } catch {
    return [];
  }
}

async function callGroqChat<T>(options: {
  apiKey: string;
  model: string;
  systemMessage: string;
  prompt: string;
  temperature: number;
  maxTokens: number;
}): Promise<GroqCallResult<T>> {
  const response = await fetch(GROQ_CHAT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model,
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: options.systemMessage },
        { role: "user", content: options.prompt },
      ],
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as GroqChatResponse;

  if (!response.ok) {
    const message =
      payload.error?.message || `HTTP ${response.status} na API da Groq`;
    return {
      ok: false,
      status: response.status,
      code: payload.error?.code,
      message,
      retryAfterMs: isRateLimitError(response.status, payload.error?.code, message)
        ? parseRetryAfterMs(response.headers.get("retry-after"), message)
        : undefined,
    };
  }

  const content = payload.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    return {
      ok: false,
      status: 502,
      message: `A Groq (${options.model}) retornou uma resposta vazia.`,
    };
  }

  return {
    ok: true,
    data: parseJsonResponse<T>(content, options.model),
  };
}

/**
 * Executa uma geração estruturada na API da Groq (compatível com OpenAI)
 * usando JSON mode.
 * - Se um modelo não existir/for descontinuado, descobre modelos ativos via /models.
 * - Se atingir rate limit (HTTP 429), rotaciona para outro modelo (cota separada)
 *   e, se todos estiverem limitados, aguarda o Retry-After automaticamente.
 */
export async function generateStructuredWithGroq<T>(options: {
  prompt: string;
  schema: JsonSchemaDefinition;
  temperature?: number;
  maxTokens?: number;
}): Promise<T> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Variável GROQ_API_KEY não configurada para o fallback da Groq."
    );
  }

  const systemMessage = [
    "Você é um assistente especialista em tecnologia escrevendo em português do Brasil.",
    "Responda EXCLUSIVAMENTE com um objeto JSON válido (sem blocos markdown, sem comentários e sem texto fora do JSON).",
    "Siga rigorosamente a estrutura e os nomes de campos deste JSON Schema:",
    JSON.stringify(options.schema, null, 2),
  ].join("\n");

  const temperature = options.temperature ?? 0.35;
  // 2048 reduz a reserva de TPM no Free Tier da Groq e é suficiente para nossos JSONs
  const maxTokens = options.maxTokens ?? 2048;

  const unavailableModels = new Set<string>();
  const baseCandidates = Array.from(
    new Set([getGroqModel(), ...FALLBACK_GROQ_MODELS])
  );
  let discoveredLoaded = false;
  const candidatePool = [...baseCandidates];

  const maxRounds = 3;
  let lastError = "Nenhum modelo ativo encontrado na Groq.";

  for (let round = 1; round <= maxRounds; round += 1) {
    let shortestRetryMs = Number.POSITIVE_INFINITY;

    for (let i = 0; i < candidatePool.length; i += 1) {
      const model = candidatePool[i];
      if (unavailableModels.has(model)) continue;

      const res = await callGroqChat<T>({
        apiKey,
        model,
        systemMessage,
        prompt: options.prompt,
        temperature,
        maxTokens,
      });

      if (res.ok) {
        resolvedWorkingModel = model;
        return res.data;
      }

      lastError = `Erro no fallback Groq (${model}): ${res.message}`;

      if (isModelUnavailableError(res.status, res.code, res.message)) {
        unavailableModels.add(model);
        console.warn(
          `[Groq] Modelo "${model}" indisponível (${res.message}). Tentando próximo...`
        );
        continue;
      }

      if (isRateLimitError(res.status, res.code, res.message)) {
        const waitMs = res.retryAfterMs ?? 8000;
        shortestRetryMs = Math.min(shortestRetryMs, waitMs);
        console.warn(
          `[Groq] Rate limit no modelo "${model}". Rotacionando para outro modelo com cota livre...`
        );
        continue;
      }

      throw new Error(lastError);
    }

    // Se ainda não carregou os modelos reais da conta, tenta descobrir mais opções antes de esperar
    if (!discoveredLoaded) {
      discoveredLoaded = true;
      const discovered = await discoverActiveGroqChatModels(apiKey);
      let addedNew = false;
      for (const model of discovered.slice(0, 6)) {
        if (!candidatePool.includes(model) && !unavailableModels.has(model)) {
          candidatePool.push(model);
          addedNew = true;
        }
      }
      if (addedNew) {
        continue;
      }
    }

    if (round < maxRounds && Number.isFinite(shortestRetryMs)) {
      console.warn(
        `[Groq] Todos os modelos atingiram rate limit. Aguardando ${Math.ceil(
          shortestRetryMs / 1000
        )}s para nova tentativa (${round}/${maxRounds - 1})...`
      );
      await sleep(shortestRetryMs);
      continue;
    }

    break;
  }

  throw new Error(lastError);
}
