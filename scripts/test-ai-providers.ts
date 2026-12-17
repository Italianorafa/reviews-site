import { config as loadEnv } from "dotenv";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import {
  generateStructuredWithOpenAiCompatProvider,
  getOpenAiCompatProviderLabel,
  getOpenAiCompatProviderModel,
  hasOpenAiCompatProviderKey,
  type JsonSchemaDefinition,
  type OpenAiCompatProviderId,
} from "../lib/ai/providers";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

const testSchema: JsonSchemaDefinition = {
  type: "object",
  properties: {
    status: { type: "string" },
    provider_ok: { type: "boolean" },
  },
  required: ["status", "provider_ok"],
};

const testPrompt =
  'Responda apenas o JSON com status="ok" e provider_ok=true.';

async function testGemini() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.log("  [Gemini]     NÃO CONFIGURADO (GEMINI_API_KEY vazia)");
    return;
  }

  const isVertexExpress = apiKey.startsWith("AQ.");
  const candidateModels = Array.from(
    new Set([
      process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-2.5-flash-lite",
    ])
  );

  const ai = isVertexExpress
    ? new GoogleGenAI({ vertexai: true, apiKey })
    : new GoogleGenAI({ apiKey });

  let lastErr = "";
  for (const model of candidateModels) {
    const start = Date.now();
    try {
      const res = await ai.models.generateContent({
        model,
        contents: testPrompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              status: { type: Type.STRING },
              provider_ok: { type: Type.BOOLEAN },
            },
            required: ["status", "provider_ok"],
          },
        },
      });

      console.log(
        `  [Gemini]     OK (${Date.now() - start}ms) | modelo=${model} | modo=${
          isVertexExpress ? "vertex-express" : "ai-studio"
        } | resp=${res.text?.slice(0, 60)}`
      );
      return;
    } catch (err) {
      lastErr = `${model}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  console.log(`  [Gemini]     FALHOU | ${lastErr}`);
}

async function testOpenAiCompat(id: OpenAiCompatProviderId) {
  const label = getOpenAiCompatProviderLabel(id).padEnd(10, " ");
  if (!hasOpenAiCompatProviderKey(id)) {
    console.log(`  [${label}] NÃO CONFIGURADO`);
    return;
  }

  const start = Date.now();
  try {
    const res = await generateStructuredWithOpenAiCompatProvider<{
      status: string;
      provider_ok: boolean;
    }>(id, {
      prompt: testPrompt,
      schema: testSchema,
      maxTokens: 128,
    });
    console.log(
      `  [${label}] OK (${Date.now() - start}ms) | modelo=${getOpenAiCompatProviderModel(
        id
      )} | resp=${JSON.stringify(res)}`
    );
  } catch (err) {
    console.log(
      `  [${label}] FALHOU (${Date.now() - start}ms) | ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}

async function main() {
  console.log("==================================================");
  console.log("DIAGNÓSTICO DOS PROVEDORES DE IA (.env.local)");
  console.log("==================================================");
  await testOpenAiCompat("openrouter");
  await testOpenAiCompat("groq");
  await testGemini();
  await testOpenAiCompat("mistral");
  console.log("==================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
