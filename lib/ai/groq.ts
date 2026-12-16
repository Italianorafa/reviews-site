const DEFAULT_GROQ_MODEL = "llama-3.3-70b-versatile";
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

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

export function hasGroqApiKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function getGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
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
    throw new Error(
      `A Groq (${model}) não retornou um JSON válido.`
    );
  }
}

/**
 * Executa uma geração estruturada na API da Groq (compatível com OpenAI)
 * usando JSON mode (`response_format: { type: "json_object" }`), sem
 * precisar instalar SDK adicional.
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

  const model = getGroqModel();

  const systemMessage = [
    "Você é um assistente especialista em tecnologia escrevendo em português do Brasil.",
    "Responda EXCLUSIVAMENTE com um objeto JSON válido (sem blocos markdown, sem comentários e sem texto fora do JSON).",
    "Siga rigorosamente a estrutura e os nomes de campos deste JSON Schema:",
    JSON.stringify(options.schema, null, 2),
  ].join("\n");

  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: options.temperature ?? 0.35,
      max_tokens: options.maxTokens ?? 4096,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: options.prompt },
      ],
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as GroqChatResponse;

  if (!response.ok) {
    const errMsg =
      payload.error?.message || `HTTP ${response.status} na API da Groq`;
    throw new Error(`Erro no fallback Groq (${model}): ${errMsg}`);
  }

  const content = payload.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new Error(`A Groq (${model}) retornou uma resposta vazia.`);
  }

  return parseJsonResponse<T>(content, model);
}
