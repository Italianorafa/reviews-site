import { config as loadEnv } from "dotenv";
import path from "node:path";
import {
  generateStructuredWithOpenAiCompatProvider,
  getOpenAiCompatProviderLabel,
  getOpenAiCompatProviderModel,
  hasOpenAiCompatProviderKey,
  listActiveProviderModels,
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

async function testProvider(id: OpenAiCompatProviderId) {
  const label = getOpenAiCompatProviderLabel(id).padEnd(8, " ");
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
  console.log("DIAGNÓSTICO DOS PROVEDORES DE IA (NVIDIA + GROQ)");
  console.log("==================================================");
  await testProvider("nvidia");
  await testProvider("groq");

  const [nvidiaModels, groqModels] = await Promise.all([
    listActiveProviderModels("nvidia"),
    listActiveProviderModels("groq"),
  ]);

  if (nvidiaModels.length > 0) {
    console.log(
      `\n  Top modelos ativos na NVIDIA (${nvidiaModels.length} no catálogo):`
    );
    console.log(`  ${nvidiaModels.slice(0, 8).join(", ")}`);
  }

  if (groqModels.length > 0) {
    console.log(
      `\n  Pool de modelos de chat ativos na Groq (${groqModels.length} disponíveis para rotação):`
    );
    console.log(`  ${groqModels.slice(0, 12).join(", ")}`);
  }
  console.log("==================================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
