export const SITE_NAME =
  process.env.NEXT_PUBLIC_SITE_NAME?.trim() || "DecidaTech";

export const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "comparatech.contato@gmail.com";

function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    "http://localhost:3000";

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProtocol.replace(/\/+$/, "");
}

export const SITE_URL = resolveSiteUrl();

export function buildCanonicalUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalizedPath}`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

/**
 * Regra obrigatória do projeto:
 * Slugs de comparação são sempre ordenados alfabeticamente para evitar
 * páginas duplicadas e diluição de SEO.
 */
export function buildComparisonSlug(slugA: string, slugB: string): string {
  return [slugA.trim().toLowerCase(), slugB.trim().toLowerCase()]
    .sort((a, b) => a.localeCompare(b))
    .join("-vs-");
}

export interface ParsedComparisonSlug {
  rawSlugA: string;
  rawSlugB: string;
  sortedSlugA: string;
  sortedSlugB: string;
  canonicalSlug: string;
  isCanonical: boolean;
}

export function parseComparisonSlug(
  rawSlug: string
): ParsedComparisonSlug | null {
  const decoded = decodeURIComponent(rawSlug).trim().toLowerCase();
  const parts = decoded.split("-vs-");

  if (parts.length !== 2) {
    return null;
  }

  const [rawSlugA, rawSlugB] = parts;
  if (!rawSlugA || !rawSlugB || rawSlugA === rawSlugB) {
    return null;
  }

  const [sortedSlugA, sortedSlugB] = [rawSlugA, rawSlugB].sort((a, b) =>
    a.localeCompare(b)
  );
  const canonicalSlug = `${sortedSlugA}-vs-${sortedSlugB}`;

  return {
    rawSlugA,
    rawSlugB,
    sortedSlugA,
    sortedSlugB,
    canonicalSlug,
    isCanonical: decoded === canonicalSlug,
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  smartphones: "Smartphones",
  celulares: "Celulares",
  notebooks: "Notebooks",
  "fones-de-ouvido": "Fones de Ouvido",
  fones: "Fones de Ouvido",
  smartwatches: "Smartwatches",
  tablets: "Tablets",
  monitores: "Monitores",
  tvs: "Smart TVs",
  "smart-tvs": "Smart TVs",
  "caixas-de-som": "Caixas de Som",
  teclados: "Teclados",
  mouses: "Mouses",
  cameras: "Câmeras",
  consoles: "Consoles",
  "controles-e-acessorios": "Controles e Acessórios",
  perifericos: "Periféricos",
  tecnologia: "Tecnologia",
};

export function formatCategoryLabel(categorySlug: string): string {
  const normalized = slugify(categorySlug);
  if (CATEGORY_LABELS[normalized]) {
    return CATEGORY_LABELS[normalized];
  }

  return normalized
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function formatDatePtBr(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
