import type { AiVerdict, Product, WinnerByProfile } from "@/types/database";

function formatPriceBrl(price: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(price);
}

function getNumericPrice(product: Product): number | null {
  const raw = product.specs_raw?.price;
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0
    ? raw
    : null;
}

function collectSpecTexts(product: Product): string[] {
  const lines: string[] = [];

  for (const spec of product.ai_profile?.translated_specs ?? []) {
    lines.push(`${spec.label} ${spec.meaning}`);
  }
  for (const attr of product.specs_raw?.attributes ?? []) {
    if (attr.value_name) {
      lines.push(`${attr.name}: ${attr.value_name}`);
    }
  }

  return lines;
}

function extractMaxMetric(
  lines: string[],
  contextRegex: RegExp,
  valueRegex: RegExp
): number | null {
  let maxVal: number | null = null;

  for (const line of lines) {
    if (!contextRegex.test(line)) continue;
    const matches = line.matchAll(valueRegex);
    for (const match of matches) {
      const rawNum = match[1]?.replace(",", ".");
      const num = rawNum ? Number.parseFloat(rawNum) : Number.NaN;
      if (Number.isFinite(num) && (maxVal === null || num > maxVal)) {
        maxVal = num;
      }
    }
  }

  return maxVal;
}

function extractStorageGb(lines: string[]): number | null {
  let maxGb: number | null = null;

  for (const line of lines) {
    if (!/armazenamento|mem[oó]ria interna|ssd|espa[cç]o|rom/i.test(line)) {
      continue;
    }
    for (const match of line.matchAll(/(\d+(?:[.,]\d+)?)\s*(tb|gb)/gi)) {
      const val = Number.parseFloat(match[1].replace(",", "."));
      const unit = match[2].toLowerCase();
      if (!Number.isFinite(val)) continue;
      const gb = unit === "tb" ? val * 1024 : val;
      // Filtra valores pequenos que normalmente são RAM
      if (gb >= 32 && (maxGb === null || gb > maxGb)) {
        maxGb = gb;
      }
    }
  }

  return maxGb;
}

function extractRamGb(lines: string[]): number | null {
  let maxRam: number | null = null;

  for (const line of lines) {
    if (!/\bram\b|mem[oó]ria ram/i.test(line)) continue;
    for (const match of line.matchAll(/(\d+)\s*gb/gi)) {
      const val = Number.parseInt(match[1], 10);
      if (Number.isFinite(val) && val >= 2 && val <= 128) {
        if (maxRam === null || val > maxRam) {
          maxRam = val;
        }
      }
    }
  }

  return maxRam;
}

function detectPanelTier(lines: string[]): { score: number; label: string } | null {
  const joined = lines.join(" ");
  if (/ltpo|super amoled|dynamic amoled|p-oled|poled|oled/i.test(joined)) {
    return { score: 3, label: "OLED/AMOLED" };
  }
  if (/mini[\s-]?led|qled/i.test(joined)) {
    return { score: 2, label: "QLED/Mini-LED" };
  }
  if (/\bips\b|\blcd\b|\btft\b/i.test(joined)) {
    return { score: 1, label: "IPS/LCD" };
  }
  return null;
}

function cleanSentence(text: string | undefined): string {
  if (!text) return "";
  return text.trim().replace(/\.+$/, "");
}

/**
 * Gera um veredito comparativo completo de forma determinística (< 1ms)
 * a partir dos perfis traduzidos (`ai_profile`) e fichas (`specs_raw`)
 * já salvos no Supabase — sem chamadas externas de IA durante o acesso.
 */
export function buildInstantComparisonVerdict(
  productA: Product,
  productB: Product
): AiVerdict {
  const linesA = collectSpecTexts(productA);
  const linesB = collectSpecTexts(productB);

  const priceA = getNumericPrice(productA);
  const priceB = getNumericPrice(productB);

  const batteryA = extractMaxMetric(linesA, /bateria|autonomia|mah/i, /(\d{3,5})\s*mah/gi);
  const batteryB = extractMaxMetric(linesB, /bateria|autonomia|mah/i, /(\d{3,5})\s*mah/gi);

  const hzA = extractMaxMetric(linesA, /tela|display|taxa|atualiza|hz/i, /(\d{2,3})\s*hz/gi);
  const hzB = extractMaxMetric(linesB, /tela|display|taxa|atualiza|hz/i, /(\d{2,3})\s*hz/gi);
  const panelA = detectPanelTier(linesA);
  const panelB = detectPanelTier(linesB);

  const ramA = extractRamGb(linesA);
  const ramB = extractRamGb(linesB);

  const storageA = extractStorageGb(linesA);
  const storageB = extractStorageGb(linesB);

  const cameraA = extractMaxMetric(linesA, /c[aâ]mera|foto|megapixel|mp\b/i, /(\d{2,3})\s*mp/gi);
  const cameraB = extractMaxMetric(linesB, /c[aâ]mera|foto|megapixel|mp\b/i, /(\d{2,3})\s*mp/gi);

  const winners: WinnerByProfile[] = [];
  const differences: string[] = [];

  // 1. Preço / Custo-benefício
  if (priceA !== null && priceB !== null) {
    const diff = Math.abs(priceA - priceB);
    const pct = diff / Math.max(priceA, priceB);

    if (pct < 0.05) {
      winners.push({
        profile: "Para economizar no preço",
        winner_slug: "empate",
        reason: `Os dois estão na mesma faixa de preço (por volta de ${formatPriceBrl(
          Math.min(priceA, priceB)
        )}), então vale escolher pelos recursos que fazem mais diferença no seu uso.`,
      });
    } else if (priceA < priceB) {
      winners.push({
        profile: "Para economizar no preço",
        winner_slug: productA.slug,
        reason: `O ${productA.name} costuma custar menos (referência de ${formatPriceBrl(
          priceA
        )} contra ${formatPriceBrl(priceB)}), deixando sobrar cerca de ${formatPriceBrl(
          diff
        )} no bolso.`,
      });
      differences.push(
        `Preço médio: ${productA.name} aparece mais em conta (${formatPriceBrl(
          priceA
        )} vs ${formatPriceBrl(priceB)}).`
      );
    } else {
      winners.push({
        profile: "Para economizar no preço",
        winner_slug: productB.slug,
        reason: `O ${productB.name} costuma custar menos (referência de ${formatPriceBrl(
          priceB
        )} contra ${formatPriceBrl(priceA)}), economizando cerca de ${formatPriceBrl(
          diff
        )}.`,
      });
      differences.push(
        `Preço médio: ${productB.name} aparece mais em conta (${formatPriceBrl(
          priceB
        )} vs ${formatPriceBrl(priceA)}).`
      );
    }
  }

  // 2. Bateria
  if (batteryA !== null && batteryB !== null) {
    if (Math.abs(batteryA - batteryB) <= 200) {
      winners.push({
        profile: "Para passar o dia longe da tomada",
        winner_slug: "empate",
        reason: `Ambos entregam capacidade muito parecida (${batteryA} mAh vs ${batteryB} mAh), então a autonomia no dia a dia tende a ser equivalente.`,
      });
    } else if (batteryA > batteryB) {
      winners.push({
        profile: "Para passar o dia longe da tomada",
        winner_slug: productA.slug,
        reason: `Traz bateria maior (${batteryA} mAh contra ${batteryB} mAh), dando mais folga para quem fica muitas horas fora de casa.`,
      });
      differences.push(
        `Bateria: ${productA.name} tem ${batteryA} mAh, acima dos ${batteryB} mAh do ${productB.name}.`
      );
    } else {
      winners.push({
        profile: "Para passar o dia longe da tomada",
        winner_slug: productB.slug,
        reason: `Traz bateria maior (${batteryB} mAh contra ${batteryA} mAh), dando mais folga para quem fica muitas horas fora de casa.`,
      });
      differences.push(
        `Bateria: ${productB.name} tem ${batteryB} mAh, acima dos ${batteryA} mAh do ${productA.name}.`
      );
    }
  }

  // 3. Tela e fluidez
  if ((hzA !== null && hzB !== null) || (panelA && panelB)) {
    const scoreA = (panelA?.score ?? 0) * 10 + (hzA ?? 60) / 30;
    const scoreB = (panelB?.score ?? 0) * 10 + (hzB ?? 60) / 30;

    if (Math.abs(scoreA - scoreB) < 0.8) {
      winners.push({
        profile: "Para vídeos, leitura e fluidez de tela",
        winner_slug: "empate",
        reason: `A experiência visual é muito próxima entre os dois${
          hzA ? ` (ambos com foco em tela suave de ${hzA} Hz)` : ""
        }.`,
      });
    } else if (scoreA > scoreB) {
      winners.push({
        profile: "Para vídeos, leitura e fluidez de tela",
        winner_slug: productA.slug,
        reason: `Leva vantagem na tela${
          panelA ? ` com painel ${panelA.label}` : ""
        }${hzA ? ` de ${hzA} Hz` : ""}, entregando cores mais vivas e rolagem mais fluida.`,
      });
      differences.push(
        `Tela: ${productA.name} se destaca${panelA ? ` (${panelA.label}` : ""}${
          hzA ? `${panelA ? ", " : " ("}${hzA} Hz)` : panelA ? ")" : ""
        } frente ao ${productB.name}.`
      );
    } else {
      winners.push({
        profile: "Para vídeos, leitura e fluidez de tela",
        winner_slug: productB.slug,
        reason: `Leva vantagem na tela${
          panelB ? ` com painel ${panelB.label}` : ""
        }${hzB ? ` de ${hzB} Hz` : ""}, entregando cores mais vivas e rolagem mais fluida.`,
      });
      differences.push(
        `Tela: ${productB.name} se destaca${panelB ? ` (${panelB.label}` : ""}${
          hzB ? `${panelB ? ", " : " ("}${hzB} Hz)` : panelB ? ")" : ""
        } frente ao ${productA.name}.`
      );
    }
  }

  // 4. Multitarefa (RAM) e Espaço (Armazenamento)
  if (ramA !== null && ramB !== null && ramA !== ramB) {
    const winner = ramA > ramB ? productA : productB;
    const high = Math.max(ramA, ramB);
    const low = Math.min(ramA, ramB);
    winners.push({
      profile: "Para usar vários apps sem engasgar",
      winner_slug: winner.slug,
      reason: `Oferece mais memória RAM (${high} GB contra ${low} GB), mantendo mais aplicativos abertos ao mesmo tempo sem recarregar.`,
    });
    differences.push(
      `Memória RAM: ${winner.name} oferece ${high} GB contra ${low} GB do rival.`
    );
  }

  if (storageA !== null && storageB !== null && storageA !== storageB) {
    const winner = storageA > storageB ? productA : productB;
    const formatGb = (gb: number) =>
      gb >= 1024 ? `${(gb / 1024).toFixed(gb % 1024 === 0 ? 0 : 1)} TB` : `${gb} GB`;
    differences.push(
      `Armazenamento: ${winner.name} tem mais espaço interno (${formatGb(
        Math.max(storageA, storageB)
      )} vs ${formatGb(Math.min(storageA, storageB))}).`
    );
  }

  // 5. Câmeras (quando aplicável)
  if (cameraA !== null && cameraB !== null && Math.abs(cameraA - cameraB) >= 12) {
    const winner = cameraA > cameraB ? productA : productB;
    const high = Math.max(cameraA, cameraB);
    const low = Math.min(cameraA, cameraB);
    differences.push(
      `Sensor principal de câmera: ${winner.name} traz ${high} MP contra ${low} MP (lembrando que qualidade final também depende do processamento de imagem).`
    );
  }

  // 6. Perfis dedicados direto do ai_profile de cada produto (sempre garante contexto rico)
  const bestForA = cleanSentence(productA.ai_profile?.best_for?.[0]);
  const praisedA = cleanSentence(productA.ai_profile?.real_world_feedback?.praised?.[0]);
  winners.push({
    profile: `Quando o ${productA.name} faz mais sentido`,
    winner_slug: productA.slug,
    reason: bestForA
      ? `Ideal para ${bestForA.charAt(0).toLowerCase()}${bestForA.slice(1)}${
          praisedA ? `. Quem compra destaca: ${praisedA.charAt(0).toLowerCase()}${praisedA.slice(1)}.` : "."
        }`
      : cleanSentence(productA.ai_profile?.one_liner) + ".",
  });

  const bestForB = cleanSentence(productB.ai_profile?.best_for?.[0]);
  const praisedB = cleanSentence(productB.ai_profile?.real_world_feedback?.praised?.[0]);
  winners.push({
    profile: `Quando o ${productB.name} faz mais sentido`,
    winner_slug: productB.slug,
    reason: bestForB
      ? `Ideal para ${bestForB.charAt(0).toLowerCase()}${bestForB.slice(1)}${
          praisedB ? `. Quem compra destaca: ${praisedB.charAt(0).toLowerCase()}${praisedB.slice(1)}.` : "."
        }`
      : cleanSentence(productB.ai_profile?.one_liner) + ".",
  });

  // Garante diferenças práticas úteis com base nos elogios e alertas de cada modelo
  if (praisedA) {
    differences.push(`Ponto forte do ${productA.name}: ${praisedA}.`);
  }
  if (praisedB) {
    differences.push(`Ponto forte do ${productB.name}: ${praisedB}.`);
  }

  const avoidA = cleanSentence(productA.ai_profile?.avoid_if?.[0]);
  const avoidB = cleanSentence(productB.ai_profile?.avoid_if?.[0]);
  if (avoidA && differences.length < 6) {
    differences.push(`Atenção no ${productA.name}: evite se ${avoidA.charAt(0).toLowerCase()}${avoidA.slice(1)}.`);
  }
  if (avoidB && differences.length < 6) {
    differences.push(`Atenção no ${productB.name}: evite se ${avoidB.charAt(0).toLowerCase()}${avoidB.slice(1)}.`);
  }

  // Resumo objetivo da decisão
  const summaryA = cleanSentence(productA.ai_profile?.one_liner);
  const summaryB = cleanSentence(productB.ai_profile?.one_liner);
  const priceNote =
    priceA !== null && priceB !== null && Math.abs(priceA - priceB) / Math.max(priceA, priceB) >= 0.05
      ? priceA < priceB
        ? ` No preço, o ${productA.name} tende a sair mais barato.`
        : ` No preço, o ${productB.name} tende a sair mais barato.`
      : "";

  const quickDecision = `Escolha o ${productA.name} se você busca: ${
    summaryA || `os pontos fortes da ${productA.brand}`
  }. Já o ${productB.name} faz mais sentido se você prefere: ${
    summaryB || `o conjunto oferecido pela ${productB.brand}`
  }.${priceNote}`;

  return {
    quick_decision: quickDecision,
    winners_by_profile: winners.slice(0, 6),
    key_differences: differences.slice(0, 6),
  };
}
