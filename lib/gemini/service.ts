import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  generateStructuredWithOpenAiCompatProvider,
  getOpenAiCompatProviderLabel,
  getOpenAiCompatProviderModel,
  getProviderCooldownRemainingMs,
  hasOpenAiCompatProviderKey,
  isProviderInCooldown,
  type JsonSchemaDefinition,
  type OpenAiCompatProviderId,
} from "@/lib/ai/providers";
import { auditAiProfile } from "@/lib/ai/validate-profile";
import type {
  AiProfile,
  AiVerdict,
  MercadoLivreRawAttribute,
  Product,
  SpecsRaw,
} from "@/types/database";

type AiProviderId = "gemini" | OpenAiCompatProviderId;

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.5-flash-lite",
];
const DEFAULT_PROVIDER_ORDER: AiProviderId[] = [
  "openrouter",
  "groq",
  "gemini",
  "mistral",
];
const GEMINI_TIMEOUT_MS = 45000;
const GEMINI_COOLDOWN_MS = 10 * 60 * 1000;

let geminiCooldownUntil = 0;

function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getConfiguredProviderOrder(): AiProviderId[] {
  const rawOrder = process.env.AI_PROVIDER_ORDER?.trim();
  const validIds = new Set<AiProviderId>([
    "mistral",
    "openrouter",
    "groq",
    "gemini",
  ]);

  if (rawOrder) {
    const parsed = rawOrder
      .split(",")
      .map((item) => item.trim().toLowerCase() as AiProviderId)
      .filter((item) => validIds.has(item));

    if (parsed.length > 0) {
      return Array.from(new Set([...parsed, ...DEFAULT_PROVIDER_ORDER]));
    }
  }

  const legacyPrimary = process.env.AI_PRIMARY_PROVIDER?.trim().toLowerCase() as
    | AiProviderId
    | undefined;
  if (legacyPrimary && validIds.has(legacyPrimary)) {
    return Array.from(new Set([legacyPrimary, ...DEFAULT_PROVIDER_ORDER]));
  }

  return DEFAULT_PROVIDER_ORDER;
}

function isProviderConfigured(id: AiProviderId): boolean {
  if (id === "gemini") return hasGeminiApiKey();
  return hasOpenAiCompatProviderKey(id);
}

function isAnyProviderInCooldown(id: AiProviderId): boolean {
  if (id === "gemini") return Date.now() < geminiCooldownUntil;
  return isProviderInCooldown(id);
}

function getAnyProviderCooldownMs(id: AiProviderId): number {
  if (id === "gemini") return Math.max(0, geminiCooldownUntil - Date.now());
  return getProviderCooldownRemainingMs(id);
}

function shouldTripGeminiCooldown(errMsg: string): boolean {
  const lower = errMsg.toLowerCase();
  return (
    lower.includes("api_key") ||
    lower.includes("api key") ||
    lower.includes("unauthorized") ||
    lower.includes("permission") ||
    lower.includes("401") ||
    lower.includes("403")
  );
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout após ${timeoutMs / 1000}s em ${label}`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Variável GEMINI_API_KEY não configurada. Adicione sua chave da API do Google Gemini no .env.local."
    );
  }
  // Chaves no formato AQ.* são Vertex AI Express keys
  if (apiKey.startsWith("AQ.")) {
    return new GoogleGenAI({ vertexai: true, apiKey });
  }
  return new GoogleGenAI({ apiKey });
}

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

function shouldTryGeminiForSearch(): boolean {
  if (!hasGeminiApiKey()) return false;
  const order = getConfiguredProviderOrder().filter(isProviderConfigured);
  return order[0] === "gemini" && Date.now() >= geminiCooldownUntil;
}

/**
 * Orquestrador multi-provedor com fallback em cadeia:
 * Gemini -> Cerebras -> Groq -> Mistral (ordem configurável via AI_PROVIDER_ORDER).
 * - Timeout curto (15s) no Gemini para nunca travar o site.
 * - Se um provedor atingir 429, entra em cooldown e o pedido pula imediatamente
 *   para o próximo provedor livre sem desperdiçar tempo.
 */
async function generateStructuredJsonWithFallback<T>(options: {
  taskLabel: string;
  prompt: string;
  geminiSchema: Schema;
  jsonSchema: JsonSchemaDefinition;
  temperature?: number;
  maxTokens?: number;
}): Promise<T> {
  const configuredProviders = getConfiguredProviderOrder().filter(
    isProviderConfigured
  );

  if (configuredProviders.length === 0) {
    throw new Error(
      "Nenhuma chave de IA configurada. Defina pelo menos uma entre MISTRAL_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY ou GEMINI_API_KEY no .env.local."
    );
  }

  const errors: string[] = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    // Na 1ª passagem, tenta primeiro provedores fora de cooldown
    const readyProviders = configuredProviders.filter(
      (id) => !isAnyProviderInCooldown(id)
    );

    let queue = readyProviders;

    // Se todos os provedores estiverem em cooldown temporário, espera o menor cooldown curto (até 25s)
    if (queue.length === 0) {
      const retryableProviders = configuredProviders.filter(
        (id) => getAnyProviderCooldownMs(id) <= 120000
      );
      if (retryableProviders.length === 0) {
        break;
      }
      const waitMs = Math.min(
        ...retryableProviders.map((id) => getAnyProviderCooldownMs(id))
      );
      if (attempt === 1 && waitMs > 0 && waitMs <= 25000) {
        console.warn(
          `[AI] Todos os provedores em cooldown temporário. Aguardando ${Math.ceil(
            waitMs / 1000
          )}s para nova tentativa...`
        );
        await sleep(waitMs);
        queue = retryableProviders;
      } else {
        queue = retryableProviders;
      }
    }

    for (const providerId of queue) {
      if (providerId === "gemini") {
        const geminiModels = Array.from(
          new Set([getGeminiModel(), ...GEMINI_FALLBACK_MODELS])
        );
        const ai = getGeminiClient();
        let lastGeminiErr = "Gemini falhou";
        let allPermissionErrors = true;

        for (const model of geminiModels) {
          try {
            const response = await withTimeout(
              ai.models.generateContent({
                model,
                contents: options.prompt,
                config: {
                  responseMimeType: "application/json",
                  responseSchema: options.geminiSchema,
                  temperature: options.temperature ?? 0.35,
                },
              }),
              GEMINI_TIMEOUT_MS,
              `Gemini (${model})`
            );

            if (!response.text) {
              throw new Error(
                `Gemini (${model}) retornou resposta vazia para ${options.taskLabel}.`
              );
            }

            return JSON.parse(response.text) as T;
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            lastGeminiErr = `${model}: ${errMsg}`;
            if (!shouldTripGeminiCooldown(errMsg)) {
              allPermissionErrors = false;
            }
            console.warn(
              `[AI] Gemini (${model}) falhou em ${options.taskLabel}: ${errMsg}.`
            );
          }
        }

        if (allPermissionErrors) {
          geminiCooldownUntil = Date.now() + GEMINI_COOLDOWN_MS;
        }
        errors.push(`Gemini: ${lastGeminiErr}`);
        continue;
      }

      try {
        return await generateStructuredWithOpenAiCompatProvider<T>(providerId, {
          prompt: options.prompt,
          schema: options.jsonSchema,
          temperature: options.temperature ?? 0.35,
          maxTokens: options.maxTokens,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const label = getOpenAiCompatProviderLabel(providerId);
        const model = getOpenAiCompatProviderModel(providerId);
        errors.push(`${label}: ${errMsg}`);
        console.warn(
          `[AI] ${label} (${model}) falhou em ${options.taskLabel}: ${errMsg}. Tentando próximo provedor...`
        );
      }
    }
  }

  throw new Error(
    `Todos os provedores de IA falharam em ${options.taskLabel}: ${errors.join(" | ")}`
  );
}

const aiProfileSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    one_liner: {
      type: Type.STRING,
      description:
        "Resumo direto em 1 frase curta (máximo 180 caracteres) dizendo o que este produto faz de melhor para um comprador iniciante.",
    },
    best_for: {
      type: Type.ARRAY,
      description:
        "Lista de 3 a 5 perfis ou cenários reais para os quais este produto é uma ótima escolha.",
      items: { type: Type.STRING },
    },
    avoid_if: {
      type: Type.ARRAY,
      description:
        "Lista de 3 a 4 motivos honestos e claros pelos quais o comprador deve evitar este produto.",
      items: { type: Type.STRING },
    },
    translated_specs: {
      type: Type.ARRAY,
      description:
        "De 6 a 10 especificações principais traduzidas para impacto prático no dia a dia, sem jargão técnico solto.",
      items: {
        type: Type.OBJECT,
        properties: {
          label: {
            type: Type.STRING,
            description:
              "Nome amigável da característica junto do valor principal (ex: 'Bateria de 5000 mAh', 'Tela 120 Hz AMOLED').",
          },
          meaning: {
            type: Type.STRING,
            description:
              "Explicação em linguagem simples do que isso significa na prática para quem usa o produto todo dia.",
          },
        },
        required: ["label", "meaning"],
      },
    },
    real_world_feedback: {
      type: Type.OBJECT,
      description:
        "Pontos que compradores costumam elogiar e reclamar no uso real após semanas de uso.",
      properties: {
        praised: {
          type: Type.ARRAY,
          description: "3 a 4 pontos fortes percebidos no uso real.",
          items: { type: Type.STRING },
        },
        complained: {
          type: Type.ARRAY,
          description:
            "2 a 4 limitações, poréns ou reclamações comuns no dia a dia.",
          items: { type: Type.STRING },
        },
      },
      required: ["praised", "complained"],
    },
  },
  required: [
    "one_liner",
    "best_for",
    "avoid_if",
    "translated_specs",
    "real_world_feedback",
  ],
};

const aiProfileJsonSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    one_liner: {
      type: "string",
      description:
        "Resumo direto em 1 frase curta (máximo 180 caracteres) dizendo o que este produto faz de melhor para um comprador iniciante.",
    },
    best_for: {
      type: "array",
      description:
        "Lista de 3 a 5 perfis ou cenários reais para os quais este produto é uma ótima escolha.",
      items: { type: "string" },
    },
    avoid_if: {
      type: "array",
      description:
        "Lista de 3 a 4 motivos honestos e claros pelos quais o comprador deve evitar este produto.",
      items: { type: "string" },
    },
    translated_specs: {
      type: "array",
      description:
        "De 6 a 10 especificações principais traduzidas para impacto prático no dia a dia.",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          meaning: { type: "string" },
        },
        required: ["label", "meaning"],
      },
    },
    real_world_feedback: {
      type: "object",
      properties: {
        praised: { type: "array", items: { type: "string" } },
        complained: { type: "array", items: { type: "string" } },
      },
      required: ["praised", "complained"],
    },
  },
  required: [
    "one_liner",
    "best_for",
    "avoid_if",
    "translated_specs",
    "real_world_feedback",
  ],
};

const aiVerdictSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    quick_decision: {
      type: Type.STRING,
      description:
        "Resumo objetivo em 2 ou 3 frases respondendo direto qual comprar dependendo da prioridade do comprador. Nunca dê notas numéricas arbitrárias.",
    },
    winners_by_profile: {
      type: Type.ARRAY,
      description:
        "De 4 a 6 perfis de uso comuns (ex: 'Melhor custo-benefício', 'Para quem prioriza câmera', 'Para bateria o dia inteiro'), indicando qual slug vence e o porquê em linguagem simples.",
      items: {
        type: Type.OBJECT,
        properties: {
          profile: {
            type: Type.STRING,
            description: "Perfil ou prioridade do comprador.",
          },
          winner_slug: {
            type: Type.STRING,
            description:
              "Exatamente o slug do produto vencedor ou 'empate' se forem equivalentes.",
          },
          reason: {
            type: Type.STRING,
            description:
              "Explicação clara e prática de por que esse produto vence para esse perfil.",
          },
        },
        required: ["profile", "winner_slug", "reason"],
      },
    },
    key_differences: {
      type: Type.ARRAY,
      description:
        "Lista de 4 a 6 diferenças práticas que realmente mudam a experiência no dia a dia entre os dois produtos.",
      items: { type: Type.STRING },
    },
  },
  required: ["quick_decision", "winners_by_profile", "key_differences"],
};

const aiVerdictJsonSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    quick_decision: {
      type: "string",
      description:
        "Resumo objetivo em 2 ou 3 frases respondendo direto qual comprar dependendo da prioridade do comprador.",
    },
    winners_by_profile: {
      type: "array",
      items: {
        type: "object",
        properties: {
          profile: { type: "string" },
          winner_slug: { type: "string" },
          reason: { type: "string" },
        },
        required: ["profile", "winner_slug", "reason"],
      },
    },
    key_differences: {
      type: "array",
      items: { type: "string" },
    },
  },
  required: ["quick_decision", "winners_by_profile", "key_differences"],
};

export async function generateProductAiProfile(input: {
  name: string;
  brand: string;
  category: string;
  specsRaw: SpecsRaw;
}): Promise<AiProfile> {
  const compactAttributes = (input.specsRaw.attributes ?? [])
    .filter((attr) => attr.value_name && attr.value_name.trim().length > 0)
    .slice(0, 45)
    .map((attr) => `- ${attr.name}: ${attr.value_name}`)
    .join("\n");

  const prompt = `
Você é um especialista em tecnologia escrevendo para COMPRADORES INICIANTES no Brasil que querem escolher um produto sem sofrer com siglas técnicas.

Produto: ${input.name}
Marca: ${input.brand}
Categoria: ${input.category}

Ficha técnica bruta extraída do catálogo:
${compactAttributes || JSON.stringify(input.specsRaw).slice(0, 4000)}

Regras obrigatórias de redação:
1. Escreva em português do Brasil natural, direto e confiável — como um amigo experiente explicando no café, sem tom robótico nem propaganda exagerada.
2. Nunca jogue termos técnicos (ex: Hz, mAh, IPS, OLED, PCIe, NPU, ANC, TDP) sem traduzir imediatamente o impacto real na vida da pessoa.
3. Seja honesto nos pontos fracos ("avoid_if" e "complained"): todo produto tem compromissos.
4. Baseie-se fielmente nos atributos fornecidos; não invente recursos que não existem na ficha.
5. Preencha exatamente o schema JSON solicitado.
`.trim();

  const parsed = await generateStructuredJsonWithFallback<AiProfile>({
    taskLabel: "ai_profile",
    prompt,
    geminiSchema: aiProfileSchema,
    jsonSchema: aiProfileJsonSchema,
    temperature: 0.4,
  });

  return {
    one_liner: parsed.one_liner?.trim() || `${input.name} da ${input.brand}.`,
    best_for: Array.isArray(parsed.best_for) ? parsed.best_for : [],
    avoid_if: Array.isArray(parsed.avoid_if) ? parsed.avoid_if : [],
    translated_specs: Array.isArray(parsed.translated_specs)
      ? parsed.translated_specs
      : [],
    real_world_feedback: {
      praised: Array.isArray(parsed.real_world_feedback?.praised)
        ? parsed.real_world_feedback.praised
        : [],
      complained: Array.isArray(parsed.real_world_feedback?.complained)
        ? parsed.real_world_feedback.complained
        : [],
    },
  };
}

export async function generateComparisonAiVerdict(
  productA: Product,
  productB: Product
): Promise<AiVerdict> {
  const formatProductSummary = (p: Product) => {
    const specs = (p.ai_profile?.translated_specs ?? [])
      .map((s) => `  - ${s.label}: ${s.meaning}`)
      .join("\n");

    const rawAttrs = (p.specs_raw?.attributes ?? [])
      .filter((a) => a.value_name)
      .slice(0, 25)
      .map((a) => `  - ${a.name}: ${a.value_name}`)
      .join("\n");

    return `
Slug: ${p.slug}
Nome: ${p.name}
Marca: ${p.brand}
Categoria: ${p.category}
Resumo: ${p.ai_profile?.one_liner ?? ""}
Ficha traduzida:
${specs || "  (sem ficha traduzida)"}
Atributos brutos principais:
${rawAttrs || "  (sem atributos adicionais)"}
`.trim();
  };

  const prompt = `
Compare estes dois produtos de tecnologia para um COMPRADOR INICIANTE no Brasil decidir rapidamente qual levar para casa.

=== PRODUTO A ===
${formatProductSummary(productA)}

=== PRODUTO B ===
${formatProductSummary(productB)}

Regras obrigatórias:
1. NÃO crie notas numéricas arbitrárias (nada de "8,7 vs 8,4" ou "92 pontos"). A decisão deve ser 100% orientada a PERFIL DE USO.
2. No campo "winner_slug", use APENAS um destes valores exatos: "${productA.slug}", "${productB.slug}" ou "empate".
3. Escreva em português do Brasil claro, humano e prático, explicando diferenças reais que o comprador vai sentir usando no dia a dia.
4. Destaque quando a diferença técnica no papel quase não importa na prática.
5. Preencha exatamente o schema JSON solicitado.
`.trim();

  const parsed = await generateStructuredJsonWithFallback<AiVerdict>({
    taskLabel: "ai_verdict",
    prompt,
    geminiSchema: aiVerdictSchema,
    jsonSchema: aiVerdictJsonSchema,
    temperature: 0.35,
    maxTokens: 1500,
  });

  const allowedSlugs = new Set([productA.slug, productB.slug, "empate"]);

  const sanitizedWinners = (parsed.winners_by_profile ?? []).map((item) => ({
    profile: item.profile,
    winner_slug: allowedSlugs.has(item.winner_slug)
      ? item.winner_slug
      : "empate",
    reason: item.reason,
  }));

  return {
    quick_decision: parsed.quick_decision?.trim() || "",
    winners_by_profile: sanitizedWinners,
    key_differences: Array.isArray(parsed.key_differences)
      ? parsed.key_differences
      : [],
  };
}

export interface ResearchedProductData {
  name: string;
  brand: string;
  category: string;
  price: number | null;
  attributes: MercadoLivreRawAttribute[];
}

const researchedProductSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    name: {
      type: Type.STRING,
      description:
        "Nome comercial limpo e oficial do produto no Brasil (ex: 'Samsung Galaxy A55 5G 256GB').",
    },
    brand: {
      type: Type.STRING,
      description: "Marca oficial do produto (ex: 'Samsung', 'Motorola', 'Apple').",
    },
    category: {
      type: Type.STRING,
      description:
        "Categoria em slug simples em português (ex: 'smartphones', 'notebooks', 'fones-de-ouvido', 'smartwatches', 'tablets', 'monitores', 'smart-tvs').",
    },
    estimated_price_brl: {
      type: Type.NUMBER,
      description:
        "Preço médio aproximado em Reais (BRL) no mercado brasileiro, ou 0 se incerto.",
    },
    attributes: {
      type: Type.ARRAY,
      description:
        "Lista de 10 a 18 especificações técnicas reais e verificáveis do produto.",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description:
              "Nome da especificação (ex: 'Tela', 'Bateria', 'Processador', 'Memória RAM').",
          },
          value_name: {
            type: Type.STRING,
            description:
              "Valor técnico claro (ex: '6,6 polegadas Super AMOLED 120 Hz', '5000 mAh').",
          },
        },
        required: ["name", "value_name"],
      },
    },
  },
  required: ["name", "brand", "category", "attributes"],
};

const researchedProductJsonSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    name: { type: "string" },
    brand: { type: "string" },
    category: { type: "string" },
    estimated_price_brl: { type: "number" },
    attributes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          value_name: { type: "string" },
        },
        required: ["name", "value_name"],
      },
    },
  },
  required: ["name", "brand", "category", "attributes"],
};

interface RawResearchedProductResponse {
  name?: string;
  brand?: string;
  category?: string;
  estimated_price_brl?: number;
  attributes?: Array<{ name?: string; value_name?: string }>;
}

/**
 * Fallback inteligente quando a URL falha/bloqueia ou quando o produto é
 * informado apenas pelo nome: pesquisa especificações reais via Gemini
 * (com Google Search Grounding quando disponível) e, se o Gemini falhar,
 * cai automaticamente na Groq (gratuita).
 */
export async function researchProductWithGemini(input: {
  query: string;
  categoryHint?: string;
}): Promise<ResearchedProductData> {
  let groundedNotes = "";

  if (shouldTryGeminiForSearch()) {
    const model = getGeminiModel();
    try {
      const ai = getGeminiClient();
      const searchResponse = await withTimeout(
        ai.models.generateContent({
          model,
          contents: `Pesquise a ficha técnica oficial e atualizada no Brasil do produto "${input.query}"${
            input.categoryHint ? ` (categoria sugerida: ${input.categoryHint})` : ""
          }. Liste nome comercial exato, marca, categoria, faixa de preço aproximada em BRL e as principais especificações técnicas reais (tela, processador, RAM, armazenamento, bateria, câmeras, conectividade, peso, diferenciais). Seja factual e objetivo.`,
          config: {
            tools: [{ googleSearch: {} }],
            temperature: 0.2,
          },
        }),
        GEMINI_TIMEOUT_MS,
        `Gemini Search (${model})`
      );
      groundedNotes = searchResponse.text?.trim() || "";
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (shouldTripGeminiCooldown(errMsg)) {
        geminiCooldownUntil = Date.now() + GEMINI_COOLDOWN_MS;
      }
      console.warn(
        `[AI] Google Search Grounding no Gemini (${model}) indisponível; seguindo sem grounding:`,
        errMsg
      );
    }
  }

  const normalizePrompt = `
Você é um catalogador técnico preciso. Estruture os dados reais do produto de tecnologia abaixo para o mercado brasileiro.

Entrada solicitada: ${input.query}
${input.categoryHint ? `Categoria sugerida: ${input.categoryHint}` : ""}
${groundedNotes ? `\nDados pesquisados na web:\n${groundedNotes.slice(0, 6000)}` : ""}

Regras obrigatórias:
1. Não invente especificações. Use apenas dados reais e reconhecidos do modelo.
2. Padronize o nome oficial do produto de forma limpa e amigável para SEO.
3. Forneça entre 10 e 18 atributos técnicos objetivos em português.
4. Em "estimated_price_brl", informe um número aproximado em BRL ou 0 se não houver referência confiável.
5. Preencha exatamente o schema JSON solicitado.
`.trim();

  const parsed =
    await generateStructuredJsonWithFallback<RawResearchedProductResponse>({
      taskLabel: "product_research",
      prompt: normalizePrompt,
      geminiSchema: researchedProductSchema,
      jsonSchema: researchedProductJsonSchema,
      temperature: 0.2,
    });

  const cleanAttributes: MercadoLivreRawAttribute[] = (parsed.attributes ?? [])
    .filter((attr) => Boolean(attr.name && attr.value_name))
    .map((attr, idx) => ({
      id: `AI_SPEC_${idx + 1}`,
      name: String(attr.name).trim(),
      value_name: String(attr.value_name).trim(),
    }));

  const price =
    typeof parsed.estimated_price_brl === "number" &&
    parsed.estimated_price_brl > 0
      ? Math.round(parsed.estimated_price_brl)
      : null;

  return {
    name: parsed.name?.trim() || input.query.trim(),
    brand: parsed.brand?.trim() || input.query.trim().split(" ")[0] || "Genérica",
    category: parsed.category?.trim() || input.categoryHint || "tecnologia",
    price,
    attributes: cleanAttributes,
  };
}

export interface CompleteAiProductResult {
  name: string;
  brand: string;
  category: string;
  price: number | null;
  attributes: MercadoLivreRawAttribute[];
  aiProfile: AiProfile;
}

const completeProductSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    ...(researchedProductSchema.properties ?? {}),
    ai_profile: aiProfileSchema,
  },
  required: ["name", "brand", "category", "attributes", "ai_profile"],
};

const completeProductJsonSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    name: { type: "string" },
    brand: { type: "string" },
    category: { type: "string" },
    estimated_price_brl: { type: "number" },
    attributes: researchedProductJsonSchema.properties.attributes,
    ai_profile: aiProfileJsonSchema,
  },
  required: ["name", "brand", "category", "attributes", "ai_profile"],
};

interface RawCompleteProductResponse extends RawResearchedProductResponse {
  ai_profile?: Partial<AiProfile>;
  one_liner?: string;
  best_for?: string[];
  avoid_if?: string[];
  translated_specs?: AiProfile["translated_specs"];
  real_world_feedback?: AiProfile["real_world_feedback"];
}

/**
 * Gera ficha técnica bruta + perfil traduzido para compradores iniciantes em
 * UMA ÚNICA chamada de IA (2x mais rápido e metade do consumo de tokens no lote).
 */
export async function generateCompleteProductWithAi(input: {
  query: string;
  categoryHint?: string;
}): Promise<CompleteAiProductResult> {
  const prompt = `
Você é um especialista em tecnologia escrevendo para COMPRADORES INICIANTES no Brasil.
Para o produto "${input.query}"${
    input.categoryHint ? ` (categoria: ${input.categoryHint})` : ""
  }, devolva em UM ÚNICO JSON:
1. Os dados reais de catálogo (name, brand, category, estimated_price_brl em BRL ou 0 se incerto, e 8 a 14 attributes técnicos verificáveis).
2. O perfil traduzido completo em "ai_profile" (one_liner curto, 3 a 4 best_for, 3 a 4 avoid_if, 6 a 8 translated_specs explicando o impacto real sem jargão solto, e real_world_feedback com 3 praised e 2 a 3 complained honestos).

Regras obrigatórias:
- Escreva em português do Brasil natural, direto e confiável — sem tom robótico nem propaganda exagerada.
- Não invente especificações; use apenas dados reais e reconhecidos do modelo.
- Nunca jogue siglas (Hz, mAh, IPS, OLED, ANC, SSD, NVMe, DPI, etc.) sem traduzir o impacto prático.
- Preencha exatamente o schema JSON solicitado.
`.trim();

  const parsed =
    await generateStructuredJsonWithFallback<RawCompleteProductResponse>({
      taskLabel: "complete_product",
      prompt,
      geminiSchema: completeProductSchema,
      jsonSchema: completeProductJsonSchema,
      temperature: 0.35,
      maxTokens: 2048,
    });

  const name = parsed.name?.trim() || input.query.trim();
  const brand =
    parsed.brand?.trim() || input.query.trim().split(" ")[0] || "Genérica";
  const category = parsed.category?.trim() || input.categoryHint || "tecnologia";

  const cleanAttributes: MercadoLivreRawAttribute[] = (parsed.attributes ?? [])
    .filter((attr) => Boolean(attr.name && attr.value_name))
    .map((attr, idx) => ({
      id: `AI_SPEC_${idx + 1}`,
      name: String(attr.name).trim(),
      value_name: String(attr.value_name).trim(),
    }));

  const price =
    typeof parsed.estimated_price_brl === "number" &&
    parsed.estimated_price_brl > 0
      ? Math.round(parsed.estimated_price_brl)
      : null;

  // Aceita tanto resposta aninhada em `ai_profile` quanto plana na raiz
  const rawProfile: Partial<AiProfile> = parsed.ai_profile ?? {
    one_liner: parsed.one_liner,
    best_for: parsed.best_for,
    avoid_if: parsed.avoid_if,
    translated_specs: parsed.translated_specs,
    real_world_feedback: parsed.real_world_feedback,
  };

  let aiProfile: AiProfile = {
    one_liner: rawProfile.one_liner?.trim() || `${name} da ${brand}.`,
    best_for: Array.isArray(rawProfile.best_for) ? rawProfile.best_for : [],
    avoid_if: Array.isArray(rawProfile.avoid_if) ? rawProfile.avoid_if : [],
    translated_specs: Array.isArray(rawProfile.translated_specs)
      ? rawProfile.translated_specs
      : [],
    real_world_feedback: {
      praised: Array.isArray(rawProfile.real_world_feedback?.praised)
        ? rawProfile.real_world_feedback.praised
        : [],
      complained: Array.isArray(rawProfile.real_world_feedback?.complained)
        ? rawProfile.real_world_feedback.complained
        : [],
    },
  };

  // Se o modelo devolveu um ai_profile incompleto na chamada única, faz uma chamada focada para garantir análise completa
  const audit = auditAiProfile(aiProfile, name, brand);
  if (!audit.isComplete) {
    console.warn(
      `[AI] Perfil incompleto na chamada única (${audit.missingReasons.join(", ")}). Gerando ai_profile dedicado...`
    );
    aiProfile = await generateProductAiProfile({
      name,
      brand,
      category,
      specsRaw: {
        source: "gemini_fallback",
        price,
        currency_id: "BRL",
        attributes: cleanAttributes,
      },
    });

    const retryAudit = auditAiProfile(aiProfile, name, brand);
    if (!retryAudit.isComplete) {
      throw new Error(
        `A IA não gerou uma análise completa para "${name}": ${retryAudit.missingReasons.join(", ")}`
      );
    }
  }

  return {
    name,
    brand,
    category,
    price,
    attributes: cleanAttributes,
    aiProfile,
  };
}
