import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type { AiProfile, AiVerdict, Product, SpecsRaw } from "@/types/database";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Variável GEMINI_API_KEY não configurada. Adicione sua chave da API do Google Gemini no .env.local."
    );
  }
  return new GoogleGenAI({ apiKey });
}

function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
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

export async function generateProductAiProfile(input: {
  name: string;
  brand: string;
  category: string;
  specsRaw: SpecsRaw;
}): Promise<AiProfile> {
  const ai = getGeminiClient();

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

  const response = await ai.models.generateContent({
    model: getGeminiModel(),
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: aiProfileSchema,
      temperature: 0.4,
    },
  });

  if (!response.text) {
    throw new Error("A API do Gemini retornou uma resposta vazia para ai_profile.");
  }

  const parsed = JSON.parse(response.text) as AiProfile;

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
  const ai = getGeminiClient();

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

  const response = await ai.models.generateContent({
    model: getGeminiModel(),
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: aiVerdictSchema,
      temperature: 0.35,
    },
  });

  if (!response.text) {
    throw new Error("A API do Gemini retornou uma resposta vazia para ai_verdict.");
  }

  const parsed = JSON.parse(response.text) as AiVerdict;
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
