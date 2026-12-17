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

let resolvedWorkingModel: string | null = null;

export function hasGroqApiKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function getGroqModel(): string {
  return resolvedWorkingModel || process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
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

function isModelUnavailableError(status: number, code?: string, message?: string): boolean {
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

async function discoverActiveGroqChatModels(apiKey: string): Promise<string[]> {
  try {
    const response = await fetch(GROQ_MODELS_URL, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) return [];

    const payload = (await response.json().catch(() => ({}))) as GroqModelsListResponse;
    const ids = (payload.data ?? [])
      .filter((m) => m.id && m.active !== false && !NON_CHAT_MODEL_PATTERN.test(m.id))
      .map((m) => m.id as string);

    // Prioriza modelos maiores/mais capazes de produção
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

    return ids.sort((a, b) => scoreModel(b) - scoreModel(a));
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
}): Promise<{ ok: true; data: T } | { ok: false; status: number; code?: string; message: string }> {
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
    return {
      ok: false,
      status: response.status,
      code: payload.error?.code,
      message: payload.error?.message || `HTTP ${response.status} na API da Groq`,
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
 * usando JSON mode. Se o modelo configurado não existir ou for descontinuado,
 * tenta automaticamente modelos de produção ativos via /openai/v1/models.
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
  const maxTokens = options.maxTokens ?? 4096;

  const tried = new Set<string>();
  const initialCandidates = Array.from(
    new Set([getGroqModel(), ...FALLBACK_GROQ_MODELS])
  );

  let lastError = "Nenhum modelo ativo encontrado na Groq.";

  const tryCandidate = async (model: string): Promise<T | null> => {
    if (tried.has(model)) return null;
    tried.add(model);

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
    if (!isModelUnavailableError(res.status, res.code, res.message)) {
      throw new Error(lastError);
    }

    console.warn(`[Groq] Modelo "${model}" indisponível (${res.message}). Tentando próximo...`);
    return null;
  };

  for (const model of initialCandidates) {
    const result = await tryCandidate(model);
    if (result !== null) return result;
  }

  // Descobre dinamicamente modelos ativos diretamente na conta Groq do usuário
  const discovered = await discoverActiveGroqChatModels(apiKey);
  for (const model of discovered.slice(0, 5)) {
    const result = await tryCandidate(model);
    if (result !== null) {
      console.log(`[Groq] Modelo ativo descoberto automaticamente: ${model}`);
      return result;
    }
  }

  throw new Error(lastError);
}
