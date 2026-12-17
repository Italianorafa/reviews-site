import type { AiProfile, AiVerdict, Product } from "@/types/database";

export interface ProfileAuditResult {
  isComplete: boolean;
  missingReasons: string[];
}

function countValidStrings(list: unknown): number {
  if (!Array.isArray(list)) return 0;
  return list.filter(
    (item) => typeof item === "string" && item.trim().length >= 5
  ).length;
}

function countValidSpecs(list: unknown): number {
  if (!Array.isArray(list)) return 0;
  return list.filter((item) => {
    if (typeof item !== "object" || item === null) return false;
    const spec = item as { label?: unknown; meaning?: unknown };
    return (
      typeof spec.label === "string" &&
      spec.label.trim().length >= 2 &&
      typeof spec.meaning === "string" &&
      spec.meaning.trim().length >= 10
    );
  }).length;
}

/**
 * Audita se um `ai_profile` possui todos os blocos necessários para
 * exibir um review completo e alimentar o motor instantâneo de comparações.
 */
export function auditAiProfile(
  profile: Partial<AiProfile> | null | undefined,
  productName?: string,
  productBrand?: string
): ProfileAuditResult {
  const missingReasons: string[] = [];

  if (!profile || typeof profile !== "object") {
    return {
      isComplete: false,
      missingReasons: ["ai_profile ausente ou vazio"],
    };
  }

  const oneLiner =
    typeof profile.one_liner === "string" ? profile.one_liner.trim() : "";
  const genericFallback =
    productName && productBrand
      ? `${productName.trim()} da ${productBrand.trim()}.`
      : "";

  if (oneLiner.length < 20 || (genericFallback && oneLiner === genericFallback)) {
    missingReasons.push("one_liner ausente ou genérico");
  }

  if (countValidStrings(profile.best_for) < 2) {
    missingReasons.push("best_for (< 2 itens)");
  }

  if (countValidStrings(profile.avoid_if) < 2) {
    missingReasons.push("avoid_if (< 2 itens)");
  }

  if (countValidSpecs(profile.translated_specs) < 4) {
    missingReasons.push("translated_specs (< 4 specs)");
  }

  if (countValidStrings(profile.real_world_feedback?.praised) < 2) {
    missingReasons.push("real_world_feedback.praised (< 2 itens)");
  }

  if (countValidStrings(profile.real_world_feedback?.complained) < 1) {
    missingReasons.push("real_world_feedback.complained vazio");
  }

  return {
    isComplete: missingReasons.length === 0,
    missingReasons,
  };
}

export function auditProduct(product: Product): ProfileAuditResult {
  return auditAiProfile(product.ai_profile, product.name, product.brand);
}

export function isAiVerdictComplete(
  verdict: Partial<AiVerdict> | null | undefined
): boolean {
  if (!verdict || typeof verdict !== "object") return false;
  const hasDecision =
    typeof verdict.quick_decision === "string" &&
    verdict.quick_decision.trim().length >= 25;
  const hasWinners =
    Array.isArray(verdict.winners_by_profile) &&
    verdict.winners_by_profile.length >= 2;
  const hasDiffs =
    Array.isArray(verdict.key_differences) && verdict.key_differences.length >= 2;

  return hasDecision && hasWinners && hasDiffs;
}
