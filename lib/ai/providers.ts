export interface JsonSchemaDefinition {
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
}

export type OpenAiCompatProviderId = "nvidia" | "groq";

interface ProviderSpec {
  id: OpenAiCompatProviderId;
  label: string;
  apiKeyEnv: string;
  modelEnv: string;
  modelsListEnv: string;
  defaultModel: string;
  fallbackModels: string[];
  chatUrl: string;
  modelsUrl: string;
  nonChatPattern: RegExp;
  sendJsonResponseFormat: boolean;
  timeoutMs: number;
  maxModelsPerCall: number;
  allowCatalogDiscovery: boolean;
}

interface OpenAiCompatChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
  message?: string;
  error?: {
    message?: string;
    type?: string;
    code?: string | number;
  };
}

interface OpenAiCompatModelsResponse {
  data?: Array<{
    id?: string;
    active?: boolean;
  }>;
}

const PROVIDER_SPECS: Record<OpenAiCompatProviderId, ProviderSpec> = {
  nvidia: {
    id: "nvidia",
    label: "NVIDIA",
    apiKeyEnv: "NVIDIA_API_KEY",
    modelEnv: "NVIDIA_MODEL",
    modelsListEnv: "NVIDIA_MODELS",
    defaultModel: "nvidia/nemotron-3.5-lightning-30b-a3b",
    fallbackModels: [
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "deepseek-ai/deepseek-v4.1-flash",
      "meta/llama-3.3-70b-instruct",
    ],
    chatUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
    modelsUrl: "https://integrate.api.nvidia.com/v1/models",
    nonChatPattern:
      /embed|whisper|tts|guard|moderation|rerank|parse|vision|kosmos|vila|neva|deplot|clip|sdxl|flux|cosmos|reward|steerlm|retriever/i,
    sendJsonResponseFormat: false,
    timeoutMs: 18000,
    maxModelsPerCall: 3,
    allowCatalogDiscovery: true,
  },
  groq: {
    id: "groq",
    label: "Groq",
    apiKeyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    modelsListEnv: "GROQ_MODELS",
    defaultModel: "openai/gpt-oss-120b",
    fallbackModels: [
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-20b",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
      "llama-3.1-8b-instant",
    ],
    chatUrl: "https://api.groq.com/openai/v1/chat/completions",
    modelsUrl: "https://api.groq.com/openai/v1/models",
    nonChatPattern:
      /whisper|tts|orpheus|guard|safeguard|embed|rerank|moderation|vision-preview/i,
    // Desativado para evitar HTTP 400 json_validate_failed em modelos rápidos da Groq; o parser já extrai o JSON
    sendJsonResponseFormat: false,
    timeoutMs: 15000,
    maxModelsPerCall: 6,
    allowCatalogDiscovery: true,
  },
};

const resolvedModelByProvider = new Map<OpenAiCompatProviderId, string>();
const discoveredModelsByProvider = new Map<OpenAiCompatProviderId, string[]>();
const providerCooldownUntil = new Map<OpenAiCompatProviderId, number>();
// Cooldown individual por modelo (chave `${providerId}:${model}`) para rotacionar
// instantaneamente entre modelos da Groq/NVIDIA quando um deles bate 429
const modelCooldownUntil = new Map<string, number>();
const unavailableModels = new Set<string>();

function modelKey(id: OpenAiCompatProviderId, model: string): string {
  return `${id}:${model}`;
}

function isModelInCooldown(id: OpenAiCompatProviderId, model: string): boolean {
  const until = modelCooldownUntil.get(modelKey(id, model)) ?? 0;
  return Date.now() < until;
}

export function hasOpenAiCompatProviderKey(id: OpenAiCompatProviderId): boolean {
  const spec = PROVIDER_SPECS[id];
  return Boolean(process.env[spec.apiKeyEnv]?.trim());
}

export function getOpenAiCompatProviderLabel(
  id: OpenAiCompatProviderId
): string {
  return PROVIDER_SPECS[id].label;
}

export function getOpenAiCompatProviderModel(
  id: OpenAiCompatProviderId
): string {
  const spec = PROVIDER_SPECS[id];
  return (
    resolvedModelByProvider.get(id) ||
    process.env[spec.modelEnv]?.trim() ||
    spec.defaultModel
  );
}

export function isProviderInCooldown(id: OpenAiCompatProviderId): boolean {
  const until = providerCooldownUntil.get(id) ?? 0;
  return Date.now() < until;
}

export function getProviderCooldownRemainingMs(
  id: OpenAiCompatProviderId
): number {
  const until = providerCooldownUntil.get(id) ?? 0;
  return Math.max(0, until - Date.now());
}

function getConfiguredCandidateModels(spec: ProviderSpec): string[] {
  const cachedWorking = resolvedModelByProvider.get(spec.id);
  const primary = process.env[spec.modelEnv]?.trim();
  const extraRaw = process.env[spec.modelsListEnv]?.trim();
  const extraList = extraRaw
    ? extraRaw
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : [];

  return Array.from(
    new Set(
      [
        cachedWorking,
        primary,
        ...extraList,
        spec.defaultModel,
        ...spec.fallbackModels,
      ].filter((m): m is string => Boolean(m))
    )
  );
}

function parseJsonResponse<T>(
  rawText: string,
  label: string,
  model: string
): T {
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
    throw new Error(`${label} (${model}) não retornou um JSON válido.`);
  }
}

function isModelUnavailableError(
  status: number,
  code?: string | number,
  message?: string
): boolean {
  const text = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  return (
    status === 404 ||
    status === 410 ||
    text.includes("model_not_found") ||
    text.includes("model_decommissioned") ||
    text.includes("does not exist") ||
    text.includes("decommissioned") ||
    text.includes("retired") ||
    text.includes("gone") ||
    text.includes("invalid model") ||
    text.includes("no endpoints found") ||
    text.includes("not found")
  );
}

function isRateLimitError(
  status: number,
  code?: string | number,
  message?: string
): boolean {
  const text = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  return (
    status === 429 ||
    text.includes("rate_limit") ||
    text.includes("rate limit") ||
    text.includes("too many requests") ||
    text.includes("tokens per minute") ||
    text.includes("requests per minute") ||
    text.includes("tokens per day") ||
    text.includes("capacity exceeded")
  );
}

function isAuthOrBillingError(status: number, message?: string): boolean {
  const text = (message ?? "").toLowerCase();
  return (
    status === 401 ||
    status === 402 ||
    status === 403 ||
    text.includes("invalid api key") ||
    text.includes("unauthorized") ||
    text.includes("authentication") ||
    text.includes("payment required") ||
    text.includes("insufficient") ||
    text.includes("billing") ||
    text.includes("credits")
  );
}

function parseRetryAfterMs(
  headerValue: string | null,
  message?: string
): number {
  if (headerValue) {
    const seconds = Number.parseFloat(headerValue);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(Math.ceil(seconds * 1000) + 500, 5000), 60000);
    }
  }

  const msgMatch = message?.match(/try again in\s+(\d+(?:\.\d+)?)\s*s/i);
  if (msgMatch?.[1]) {
    const seconds = Number.parseFloat(msgMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(Math.max(Math.ceil(seconds * 1000) + 500, 5000), 60000);
    }
  }

  return 25000;
}

export async function listActiveProviderModels(
  id: OpenAiCompatProviderId
): Promise<string[]> {
  const spec = PROVIDER_SPECS[id];
  const apiKey = process.env[spec.apiKeyEnv]?.trim();
  if (!apiKey) return [];
  return discoverActiveModels(spec, apiKey);
}

async function discoverActiveModels(
  spec: ProviderSpec,
  apiKey: string
): Promise<string[]> {
  const cached = discoveredModelsByProvider.get(spec.id);
  if (cached) return cached;

  try {
    const response = await fetch(spec.modelsUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) return [];

    const payload = (await response.json().catch(() => ({}))) as
      | OpenAiCompatModelsResponse
      | Array<{ id?: string; active?: boolean }>;

    const rawList = Array.isArray(payload) ? payload : (payload.data ?? []);

    const ids = rawList
      .filter((m) => {
        if (!m.id || m.active === false) return false;
        return !spec.nonChatPattern.test(m.id);
      })
      .map((m) => m.id as string);

    const scoreModel = (id: string): number => {
      const lower = id.toLowerCase();
      if (lower.includes("nemotron-3.5-lightning")) return 104;
      if (lower.includes("deepseek-v4.1-flash")) return 102;
      if (lower.includes("gpt-oss-120b")) return 100;
      if (lower.includes("qwen3.8") || lower.includes("qwen-3")) return 96;
      if (lower.includes("llama-4-maverick")) return 94;
      if (lower.includes("llama-4-scout")) return 92;
      if (lower.includes("llama-3.3-70b")) return 90;
      if (lower.includes("nemotron")) return 86;
      if (lower.includes("qwen")) return 84;
      if (lower.includes("gpt-oss-20b")) return 80;
      if (lower.includes("70b") || lower.includes("72b")) return 76;
      if (lower.includes("8b-instant")) return 72;
      return 50;
    };

    const sorted = ids.sort((a, b) => scoreModel(b) - scoreModel(a));
    discoveredModelsByProvider.set(spec.id, sorted);
    return sorted;
  } catch {
    return [];
  }
}

function createLinkedAbortController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    controller.abort(new Error(`Timeout após ${timeoutMs / 1000}s`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

/**
 * Executa geração estruturada em JSON na NVIDIA Build ou na Groq, com:
 * - Pool multi-modelo + descoberta automática de todos os modelos ativos
 * - Cooldown INDIVIDUAL por modelo no rate limit (429)
 * - Suporte a `AbortSignal` externo para cancelar imediatamente o fetch quando
 *   outro provedor vencer a corrida em paralelo.
 */
export async function generateStructuredWithOpenAiCompatProvider<T>(
  id: OpenAiCompatProviderId,
  options: {
    prompt: string;
    schema: JsonSchemaDefinition;
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
  }
): Promise<T> {
  const spec = PROVIDER_SPECS[id];
  const apiKey = process.env[spec.apiKeyEnv]?.trim();
  if (!apiKey) {
    throw new Error(`Variável ${spec.apiKeyEnv} não configurada.`);
  }

  const systemMessage = [
    "Você é um assistente especialista em tecnologia escrevendo em português do Brasil.",
    "Responda EXCLUSIVAMENTE com um objeto JSON válido (sem blocos markdown, sem comentários e sem texto fora do JSON).",
    "Siga rigorosamente a estrutura e os nomes de campos deste JSON Schema:",
    JSON.stringify(options.schema, null, 2),
  ].join("\n");

  const temperature = options.temperature ?? 0.35;
  const maxTokens = options.maxTokens ?? 2048;

  const tried = new Set<string>();
  const baseCandidates = getConfiguredCandidateModels(spec);
  let attemptsExecuted = 0;

  let lastError = `Nenhum modelo disponível em ${spec.label}.`;
  let shortestRateLimitMs: number | null = null;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };

  const tryModel = async (model: string): Promise<T | null> => {
    if (options.signal?.aborted) {
      throw new Error("CANCELLED_BY_RACE");
    }

    const key = modelKey(id, model);
    if (tried.has(model) || unavailableModels.has(key)) return null;

    if (isModelInCooldown(id, model)) {
      const remaining = Math.max(
        0,
        (modelCooldownUntil.get(key) ?? 0) - Date.now()
      );
      shortestRateLimitMs =
        shortestRateLimitMs === null
          ? remaining
          : Math.min(shortestRateLimitMs, remaining);
      return null;
    }

    if (attemptsExecuted >= spec.maxModelsPerCall) {
      return null;
    }

    tried.add(model);
    attemptsExecuted += 1;

    const tryFetch = async (withJsonFormat: boolean) => {
      const requestBody: Record<string, unknown> = {
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemMessage },
          { role: "user", content: options.prompt },
        ],
      };

      if (withJsonFormat) {
        requestBody.response_format = { type: "json_object" };
      }

      const linked = createLinkedAbortController(spec.timeoutMs, options.signal);

      try {
        const response = await fetch(spec.chatUrl, {
          method: "POST",
          signal: linked.signal,
          headers,
          body: JSON.stringify(requestBody),
        });

        const rawText = await response.text().catch(() => "");
        let payload: OpenAiCompatChatResponse = {};
        if (rawText) {
          try {
            payload = JSON.parse(rawText) as OpenAiCompatChatResponse;
          } catch {
            payload = {};
          }
        }

        return { response, payload, rawText };
      } catch (err) {
        if (options.signal?.aborted) {
          throw new Error("CANCELLED_BY_RACE");
        }
        throw err;
      } finally {
        linked.cleanup();
      }
    };

    let fetchResult: {
      response: Response;
      payload: OpenAiCompatChatResponse;
      rawText: string;
    };

    try {
      fetchResult = await tryFetch(spec.sendJsonResponseFormat);
    } catch (err) {
      if (options.signal?.aborted) {
        throw new Error("CANCELLED_BY_RACE");
      }
      const msg = err instanceof Error ? err.message : String(err);
      lastError = `${spec.label} (${model}): ${msg}`;
      console.warn(`[${spec.label}] Falha em "${model}" (${msg}). Tentando próximo modelo...`);
      return null;
    }

    let { response, payload, rawText } = fetchResult;

    if (
      !response.ok &&
      response.status === 400 &&
      spec.sendJsonResponseFormat &&
      /response_format|json_object|json mode/i.test(
        payload.error?.message || payload.message || rawText
      )
    ) {
      try {
        ({ response, payload, rawText } = await tryFetch(false));
      } catch (err) {
        if (options.signal?.aborted) {
          throw new Error("CANCELLED_BY_RACE");
        }
        const msg = err instanceof Error ? err.message : String(err);
        lastError = `${spec.label} (${model}): ${msg}`;
        return null;
      }
    }

    if (options.signal?.aborted) {
      throw new Error("CANCELLED_BY_RACE");
    }

    if (!response.ok) {
      const errMsg =
        payload.error?.message ||
        payload.message ||
        rawText.slice(0, 220).trim() ||
        `HTTP ${response.status} em ${spec.label}`;
      lastError = `${spec.label} (${model}): HTTP ${response.status} — ${errMsg}`;

      if (isAuthOrBillingError(response.status, errMsg)) {
        providerCooldownUntil.set(id, Date.now() + 30 * 60 * 1000);
        throw new Error(lastError);
      }

      if (
        isModelUnavailableError(response.status, payload.error?.code, errMsg)
      ) {
        unavailableModels.add(key);
        // 404/410 são falhas instantâneas de catálogo; não consomem a cota de tentativas reais
        attemptsExecuted = Math.max(0, attemptsExecuted - 1);
        console.warn(
          `[${spec.label}] Modelo "${model}" indisponível (HTTP ${response.status}). Pulando para próximo modelo...`
        );
        return null;
      }

      if (isRateLimitError(response.status, payload.error?.code, errMsg)) {
        const retryMs = parseRetryAfterMs(
          response.headers.get("retry-after"),
          errMsg
        );
        // Coloca APENAS este modelo em cooldown e tenta imediatamente os outros modelos do mesmo provedor
        modelCooldownUntil.set(key, Date.now() + retryMs);
        shortestRateLimitMs =
          shortestRateLimitMs === null
            ? retryMs
            : Math.min(shortestRateLimitMs, retryMs);
        console.warn(
          `[${spec.label}] Rate limit em "${model}" (cooldown ${Math.ceil(
            retryMs / 1000
          )}s). Rotacionando para outro modelo ${spec.label}...`
        );
        return null;
      }

      console.warn(
        `[${spec.label}] Erro em "${model}" (${errMsg}). Tentando próximo modelo...`
      );
      return null;
    }

    const content =
      payload.choices?.[0]?.message?.content ||
      payload.choices?.[0]?.message?.reasoning_content;
    if (!content || !content.trim()) {
      const snippet = rawText.slice(0, 200).replace(/\s+/g, " ").trim();
      lastError = `${spec.label} (${model}) retornou resposta vazia (HTTP ${response.status}${
        snippet ? `: ${snippet}` : ""
      }).`;
      return null;
    }

    try {
      const parsed = parseJsonResponse<T>(content, spec.label, model);
      resolvedModelByProvider.set(id, model);
      return parsed;
    } catch (parseErr) {
      lastError =
        parseErr instanceof Error ? parseErr.message : String(parseErr);
      console.warn(`[${spec.label}] ${lastError} Tentando próximo modelo...`);
      return null;
    }
  };

  for (const model of baseCandidates) {
    if (options.signal?.aborted) {
      throw new Error("CANCELLED_BY_RACE");
    }
    if (attemptsExecuted >= spec.maxModelsPerCall) {
      break;
    }
    const result = await tryModel(model);
    if (result !== null) return result;
  }

  if (options.signal?.aborted) {
    throw new Error("CANCELLED_BY_RACE");
  }

  // Descobre modelos adicionais apenas para provedores rápidos com rotação habilitada (Groq)
  if (spec.allowCatalogDiscovery && attemptsExecuted < spec.maxModelsPerCall) {
    const discovered = await discoverActiveModels(spec, apiKey);
    const untriedDiscovered = discovered.filter(
      (model) =>
        !tried.has(model) && !unavailableModels.has(modelKey(id, model))
    );

    for (const model of untriedDiscovered.slice(0, 8)) {
      if (options.signal?.aborted) {
        throw new Error("CANCELLED_BY_RACE");
      }
      if (attemptsExecuted >= spec.maxModelsPerCall) {
        break;
      }
      const result = await tryModel(model);
      if (result !== null) return result;
    }
  }

  // Só coloca o provedor inteiro em cooldown se TODOS os modelos dele estiverem limitados
  if (shortestRateLimitMs !== null && shortestRateLimitMs > 0) {
    providerCooldownUntil.set(id, Date.now() + shortestRateLimitMs);
  }

  throw new Error(lastError);
}
