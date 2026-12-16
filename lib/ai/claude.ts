const DEFAULT_CLAUDE_MODEL = "claude-sonnet-5-5";
const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

export interface ClaudeJsonSchema {
  type: "object";
  properties: Record<string, unknown>;
  required: string[];
}

interface AnthropicContentBlock {
  type: string;
  name?: string;
  input?: unknown;
  text?: string;
}

interface AnthropicMessagesResponse {
  content?: AnthropicContentBlock[];
  error?: {
    type?: string;
    message?: string;
  };
}

export function hasClaudeApiKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function getClaudeModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
}

/**
 * Executa uma chamada com saída JSON estruturada na Anthropic Messages API
 * usando Tool Use forçado (`tool_choice`), sem depender de SDK externo.
 */
export async function generateStructuredWithClaude<T>(options: {
  prompt: string;
  toolName: string;
  toolDescription: string;
  inputSchema: ClaudeJsonSchema;
  maxTokens?: number;
}): Promise<T> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Variável ANTHROPIC_API_KEY não configurada para o fallback do Claude."
    );
  }

  const model = getClaudeModel();

  const response = await fetch(ANTHROPIC_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model,
      max_tokens: options.maxTokens ?? 4096,
      tools: [
        {
          name: options.toolName,
          description: options.toolDescription,
          input_schema: options.inputSchema,
        },
      ],
      tool_choice: {
        type: "tool",
        name: options.toolName,
      },
      messages: [
        {
          role: "user",
          content: options.prompt,
        },
      ],
    }),
  });

  const payload = (await response
    .json()
    .catch(() => ({}))) as AnthropicMessagesResponse;

  if (!response.ok) {
    const errMsg =
      payload.error?.message || `HTTP ${response.status} na API da Anthropic`;
    throw new Error(`Erro no fallback Claude (${model}): ${errMsg}`);
  }

  const toolUseBlock = payload.content?.find(
    (block) => block.type === "tool_use" && block.name === options.toolName
  );

  if (!toolUseBlock || typeof toolUseBlock.input !== "object" || toolUseBlock.input === null) {
    throw new Error(
      `O Claude (${model}) não retornou dados estruturados para ${options.toolName}.`
    );
  }

  return toolUseBlock.input as T;
}
