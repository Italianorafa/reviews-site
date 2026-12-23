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

const DEFAULT_PROVIDER_ORDER: OpenAiCompatProviderId[] = ["nvidia", "groq"];

function getConfiguredProviderOrder(): OpenAiCompatProviderId[] {
  const rawOrder = process.env.AI_PROVIDER_ORDER?.trim();
  const validIds = new Set<OpenAiCompatProviderId>(["nvidia", "groq"]);

  if (rawOrder) {
    const parsed = rawOrder
      .split(",")
      .map((item) => item.trim().toLowerCase() as OpenAiCompatProviderId)
      .filter((item) => validIds.has(item));

    if (parsed.length > 0) {
      return Array.from(new Set([...parsed, ...DEFAULT_PROVIDER_ORDER]));
    }
  }

  return DEFAULT_PROVIDER_ORDER;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Dispara todos os provedores prontos em paralelo e retorna assim que o primeiro
 * responder com JSON válido, cancelando imediatamente a requisição do(s) outro(s).
 */
function raceProviders<T>(
  providers: OpenAiCompatProviderId[],
  options: {
    taskLabel: string;
    prompt: string;
    jsonSchema: JsonSchemaDefinition;
    temperature?: number;
    maxTokens?: number;
  }
): Promise<T> {
  const raceController = new AbortController();
  const startedAt = Date.now();
  const labels = providers.map((p) => getOpenAiCompatProviderLabel(p)).join(" + ");
  console.log(`[AI Race] Disparando em paralelo: ${labels} (${options.taskLabel})...`);

  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let remaining = providers.length;
    const errors: string[] = [];

    for (const providerId of providers) {
      generateStructuredWithOpenAiCompatProvider<T>(providerId, {
        prompt: options.prompt,
        schema: options.jsonSchema,
        temperature: options.temperature ?? 0.35,
        maxTokens: options.maxTokens,
        signal: raceController.signal,
      })
        .then((result) => {
          if (settled) return;
          settled = true;
          // Cancela imediatamente o(s) outro(s) provedor(es) ainda em processamento
          raceController.abort("WINNER_FOUND");
          const label = getOpenAiCompatProviderLabel(providerId);
          const model = getOpenAiCompatProviderModel(providerId);
          if (providers.length > 1) {
            console.log(
              `[AI Race] Vencedor: ${label} (${model}) em ${
                Date.now() - startedAt
              }ms — demais requisições canceladas.`
            );
          }
          resolve(result);
        })
        .catch((err) => {
          remaining -= 1;
          if (settled || raceController.signal.aborted) {
            return;
          }
          const errMsg = err instanceof Error ? err.message : String(err);
          const label = getOpenAiCompatProviderLabel(providerId);
          errors.push(`${label}: ${errMsg}`);
          console.warn(
            `[AI Race] ${label} falhou em ${options.taskLabel}: ${errMsg}`
          );
          if (remaining === 0) {
            reject(new Error(errors.join(" | ")));
          }
        });
    }
  });
}

/**
 * Orquestrador paralelo NVIDIA + Groq:
 * Dispara ambos em paralelo; quem responder primeiro vence e cancela o outro.
 */
async function generateStructuredJsonWithFallback<T>(options: {
  taskLabel: string;
  prompt: string;
  jsonSchema: JsonSchemaDefinition;
  temperature?: number;
  maxTokens?: number;
}): Promise<T> {
  const configuredProviders = getConfiguredProviderOrder().filter((id) =>
    hasOpenAiCompatProviderKey(id)
  );

  if (configuredProviders.length === 0) {
    throw new Error(
      "Nenhuma chave de IA configurada. Defina NVIDIA_API_KEY e/ou GROQ_API_KEY no .env.local."
    );
  }

  let lastError = "Nenhum provedor respondeu.";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let queue = configuredProviders.filter((id) => !isProviderInCooldown(id));

    // Se todos estiverem em cooldown curto de rate-limit (429), aguarda o menor cooldown (até 25s)
    if (queue.length === 0) {
      const retryableProviders = configuredProviders.filter(
        (id) => getProviderCooldownRemainingMs(id) <= 120000
      );
      if (retryableProviders.length === 0) {
        break;
      }
      const waitMs = Math.min(
        ...retryableProviders.map((id) => getProviderCooldownRemainingMs(id))
      );
      if (attempt === 1 && waitMs > 0 && waitMs <= 25000) {
        console.warn(
          `[AI] Todos os provedores em cooldown temporário. Aguardando ${Math.ceil(
            waitMs / 1000
          )}s para nova tentativa...`
        );
        await sleep(waitMs);
      }
      queue = retryableProviders;
    }

    try {
      return await raceProviders<T>(queue, options);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(
    `Todos os provedores de IA falharam em ${options.taskLabel}: ${lastError}`
  );
}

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
 * Pesquisa e estrutura especificações técnicas reais do produto usando a
 * cadeia de provedores gratuitos (NVIDIA -> OpenRouter -> Groq -> SambaNova).
 */
export async function researchProductWithGemini(input: {
  query: string;
  categoryHint?: string;
}): Promise<ResearchedProductData> {
  const normalizePrompt = `
Você é um catalogador técnico preciso. Estruture os dados reais do produto de tecnologia abaixo para o mercado brasileiro.

Entrada solicitada: ${input.query}
${input.categoryHint ? `Categoria sugerida: ${input.categoryHint}` : ""}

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
    brand:
      parsed.brand?.trim() || input.query.trim().split(" ")[0] || "Genérica",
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

export interface AiSuggestedModel {
  name: string;
  brand: string;
  category: string;
  short_hint: string;
}

const modelSuggestionsJsonSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    suggestions: {
      type: "array",
      description:
        "Lista de 4 a 5 modelos reais e populares no Brasil que correspondem à busca incompleta do usuário.",
      items: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description:
              "Nome completo oficial do modelo (marca + linha + versão, ex.: Logitech G502 HERO, Samsung Galaxy A55 5G 256GB).",
          },
          brand: { type: "string" },
          category: { type: "string" },
          short_hint: {
            type: "string",
            description:
              "Frase bem curta (máximo 90 caracteres) explicando o diferencial deste modelo em linguagem simples.",
          },
        },
        required: ["name", "brand", "category", "short_hint"],
      },
    },
  },
  required: ["suggestions"],
};

interface RawSuggestionsResponse {
  suggestions?: Array<Partial<AiSuggestedModel>>;
}

/**
 * Quando o usuário não sabe o nome completo do produto (ex.: "mouse vertical",
 * "g502", "iphone 16", "celular bom para fotos"), sugere 4 a 5 modelos reais
 * específicos vendidos no Brasil para o usuário escolher com 1 clique.
 */
export async function suggestProductModelsWithAi(
  rawQuery: string
): Promise<AiSuggestedModel[]> {
  const prompt = `
Você é um assistente de compras de tecnologia no Brasil.
Um usuário pesquisou "${rawQuery}" mas pode não saber o nome completo ou exato do modelo.

Devolva entre 4 e 5 modelos REAIS, específicos e populares no Brasil que correspondem melhor a essa busca.
Regras:
1. Cada item deve ter o nome completo oficial com Marca + Modelo exato (ex.: "Logitech MX Vertical", "Samsung Galaxy S24 FE 128GB", "Sony WH-1000XM4").
2. Não invente modelos que não existem; priorize modelos reais amplamente vendidos no Brasil.
3. Em "short_hint", escreva uma frase curtíssima (máx. 85 caracteres) em português simples dizendo o destaque daquele modelo para ajudar a pessoa a reconhecer qual é o certo.
4. Em "category", use uma das categorias: smartphones, notebooks, fones-de-ouvido, smartwatches, tablets, monitores, smart-tvs, caixas-de-som, teclados, mouses, consoles, controles-e-acessorios, cameras.
5. Responda apenas no schema JSON solicitado.
`.trim();

  const parsed = await generateStructuredJsonWithFallback<RawSuggestionsResponse>(
    {
      taskLabel: "suggest_models",
      prompt,
      jsonSchema: modelSuggestionsJsonSchema,
      temperature: 0.3,
      maxTokens: 700,
    }
  );

  const seen = new Set<string>();
  const cleaned: AiSuggestedModel[] = [];

  for (const item of parsed.suggestions ?? []) {
    const name = item.name?.trim();
    const brand = item.brand?.trim();
    const category = item.category?.trim() || "tecnologia";
    const shortHint = item.short_hint?.trim();

    if (!name || !brand || name.length < 3) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    cleaned.push({
      name,
      brand,
      category,
      short_hint: shortHint || `Modelo oficial da ${brand}.`,
    });

    if (cleaned.length >= 5) break;
  }

  return cleaned;
}
