import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Scale,
  Sparkles,
  Trophy,
} from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { ProductVisual } from "@/components/ProductVisual";
import { buildInstantComparisonVerdict } from "@/lib/compare/instant-verdict";
import {
  getAllSlugsForSitemap,
  getComparisonBySlug,
  getProductsBySlugs,
  saveComparisonVerdict,
} from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  formatCategoryLabel,
  parseComparisonSlug,
} from "@/lib/utils";
import type { AiVerdict, Product } from "@/types/database";

export const revalidate = 86400;

interface ComparePageProps {
  params: Promise<{ slug: string }>;
}

const resolveComparisonData = cache(
  async (
    canonicalSlug: string,
    sortedSlugA: string,
    sortedSlugB: string
  ): Promise<{
    productA: Product;
    productB: Product;
    verdict: AiVerdict;
    isPersisted: boolean;
  } | null> => {
    const existing = await getComparisonBySlug(canonicalSlug);
    if (existing) {
      return {
        productA: existing.product_a,
        productB: existing.product_b,
        verdict: existing.ai_verdict,
        isPersisted: true,
      };
    }

    const products = await getProductsBySlugs([sortedSlugA, sortedSlugB]);
    const productA = products.find((p) => p.slug === sortedSlugA);
    const productB = products.find((p) => p.slug === sortedSlugB);

    if (!productA || !productB) {
      return null;
    }

    // Monta o veredito instantaneamente (< 1ms) a partir dos dados já traduzidos no banco
    const verdict = buildInstantComparisonVerdict(productA, productB);

    return {
      productA,
      productB,
      verdict,
      isPersisted: false,
    };
  }
);

export async function generateStaticParams() {
  const { comparisons } = await getAllSlugsForSitemap();
  return comparisons.map((comparison) => ({
    slug: comparison.slug,
  }));
}

export async function generateMetadata({
  params,
}: ComparePageProps): Promise<Metadata> {
  const { slug } = await params;
  const parsed = parseComparisonSlug(slug);

  if (!parsed) {
    return {
      title: "Comparação inválida",
      robots: { index: false, follow: false },
    };
  }

  const resolved = await resolveComparisonData(
    parsed.canonicalSlug,
    parsed.sortedSlugA,
    parsed.sortedSlugB
  );

  if (!resolved) {
    return {
      title: "Comparação não encontrada",
      robots: { index: false, follow: false },
    };
  }

  const canonicalUrl = buildCanonicalUrl(`/comparar/${parsed.canonicalSlug}`);
  const { productA, productB, verdict } = resolved;

  return {
    title: `${productA.name} vs ${productB.name}: qual comprar?`,
    description:
      verdict.quick_decision ||
      `Compare ${productA.name} e ${productB.name} por perfil de uso no ${SITE_NAME}.`,
    alternates: {
      canonical: canonicalUrl,
    },
  };
}

function ProductHeaderCard({
  product,
  side,
  priority = false,
}: {
  product: Product;
  side: "A" | "B";
  priority?: boolean;
}) {
  const isSideA = side === "A";

  return (
    <div
      className={`group flex flex-col justify-between overflow-hidden rounded-3xl border bg-white shadow-card transition-shadow hover:shadow-card-hover ${
        isSideA
          ? "border-brand-200/90 border-t-4 border-t-brand-600"
          : "border-violet-200/90 border-t-4 border-t-violet-600"
      }`}
    >
      <div>
        <Link
          href={`/produto/${product.slug}`}
          className="block aspect-[16/10] w-full overflow-hidden"
        >
          <ProductVisual
            product={product}
            size="md"
            priority={priority}
            className="h-full"
          />
        </Link>

        <div className="p-5 pb-0">
          <div className="flex items-center justify-between text-xs">
            <span
              className={`rounded-full px-3 py-0.5 font-bold ${
                isSideA
                  ? "bg-brand-50 text-brand-700"
                  : "bg-violet-50 text-violet-700"
              }`}
            >
              Opção {side}
            </span>
            <span className="font-semibold text-slate-400">{product.brand}</span>
          </div>

          <h2 className="mt-3 text-lg font-extrabold leading-snug text-slate-900">
            <Link
              href={`/produto/${product.slug}`}
              className="transition-colors hover:text-brand-600"
            >
              {product.name}
            </Link>
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {product.ai_profile?.one_liner}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 p-5 pt-0">
        {product.affiliate_url ? (
          <a
            href={product.affiliate_url}
            target="_blank"
            rel="nofollow sponsored noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-700"
          >
            <span>Ver preço</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        ) : null}

        <Link
          href={`/produto/${product.slug}`}
          className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          Ver review completo
        </Link>
      </div>
    </div>
  );
}

export default async function ComparePage({ params }: ComparePageProps) {
  const { slug } = await params;
  const parsed = parseComparisonSlug(slug);

  if (!parsed) {
    notFound();
  }

  // Fallback de redirecionamento permanente caso a requisição passe sem o middleware
  if (!parsed.isCanonical) {
    permanentRedirect(`/comparar/${parsed.canonicalSlug}`);
  }

  const resolved = await resolveComparisonData(
    parsed.canonicalSlug,
    parsed.sortedSlugA,
    parsed.sortedSlugB
  );

  if (!resolved) {
    notFound();
  }

  const { productA, productB, verdict, isPersisted } = resolved;

  // Persiste no Supabase em background após enviar o HTML (0ms de impacto no TTFB)
  if (!isPersisted) {
    try {
      after(async () => {
        try {
          await saveComparisonVerdict({
            slug: parsed.canonicalSlug,
            productA,
            productB,
            aiVerdict: verdict,
          });
        } catch (err) {
          console.error(
            "[Comparação] Falha ao salvar comparativo em background:",
            err instanceof Error ? err.message : err
          );
        }
      });
    } catch {
      // Ignora caso seja executado fora de escopo de requisição (ex.: pré-render estático)
    }
  }

  const maxSpecsRows = Math.max(
    productA.ai_profile?.translated_specs?.length ?? 0,
    productB.ai_profile?.translated_specs?.length ?? 0
  );

  return (
    <article className="space-y-10">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500"
      >
        <Link href="/" className="transition-colors hover:text-brand-600">
          Início
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <Link
          href={`/categoria/${productA.category}`}
          className="transition-colors hover:text-brand-600"
        >
          {formatCategoryLabel(productA.category)}
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="font-semibold text-slate-900">
          {productA.name} vs {productB.name}
        </span>
      </nav>

      {/* Título principal */}
      <header className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white px-6 py-8 text-center shadow-card sm:px-10">
        <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3.5 py-1 text-xs font-bold text-brand-700">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Comparativo por perfil de uso</span>
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            <span className="text-brand-700">{productA.name}</span>{" "}
            <span className="mx-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-violet-600 align-middle text-xs font-extrabold uppercase text-white shadow-sm">
              vs
            </span>{" "}
            <span className="text-violet-700">{productB.name}</span>
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
            Qual faz mais sentido para o seu bolso e rotina? Sem notas
            arbitrárias — apenas o que muda na prática.
          </p>
        </div>
      </header>

      {/* Cards dos dois produtos */}
      <section className="grid gap-6 md:grid-cols-2">
        <ProductHeaderCard product={productA} side="A" priority />
        <ProductHeaderCard product={productB} side="B" />
      </section>

      <AdSlot variant="leaderboard" />

      {/* Decisão Rápida */}
      <section
        aria-labelledby="decisao-rapida-heading"
        className="rounded-3xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-violet-50/70 p-6 shadow-card sm:p-8"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2
            id="decisao-rapida-heading"
            className="text-lg font-extrabold text-slate-900 sm:text-xl"
          >
            Resumo da decisão
          </h2>
        </div>
        <p className="mt-4 text-base leading-relaxed text-slate-800">
          {verdict.quick_decision}
        </p>
      </section>

      {/* Veredito por Perfil de Uso */}
      <section
        aria-labelledby="veredito-perfil-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="veredito-perfil-heading"
              className="text-xl font-extrabold text-slate-900 sm:text-2xl"
            >
              Veredito por Perfil de Uso
            </h2>
            <p className="text-sm text-slate-500">
              Encontre o cenário mais parecido com o seu para descobrir o
              vencedor imediato.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {(verdict.winners_by_profile ?? []).map((item, idx) => {
            const isWinnerA = item.winner_slug === productA.slug;
            const isWinnerB = item.winner_slug === productB.slug;
            const winnerLabel = isWinnerA
              ? productA.name
              : isWinnerB
                ? productB.name
                : "Empate técnico";

            const cardBorder = isWinnerA
              ? "border-l-brand-600"
              : isWinnerB
                ? "border-l-violet-600"
                : "border-l-slate-400";

            const badgeColor = isWinnerA
              ? "bg-brand-100 text-brand-800"
              : isWinnerB
                ? "bg-violet-100 text-violet-800"
                : "bg-slate-200 text-slate-700";

            return (
              <div
                key={idx}
                className={`flex flex-col justify-between rounded-2xl border border-slate-200 border-l-4 ${cardBorder} bg-slate-50/70 p-5`}
              >
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    {item.profile}
                  </p>
                  <div
                    className={`mt-2.5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${badgeColor}`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Vencedor: {winnerLabel}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-700">
                    {item.reason}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Principais diferenças */}
      {(verdict.key_differences?.length ?? 0) > 0 ? (
        <section
          aria-labelledby="principais-diferencas-heading"
          className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
        >
          <h2
            id="principais-diferencas-heading"
            className="text-xl font-extrabold text-slate-900 sm:text-2xl"
          >
            Principais diferenças na prática
          </h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {verdict.key_differences.map((diff, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                  {idx + 1}
                </span>
                <span>{diff}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AdSlot variant="in-article" />

      {/* Tabela Comparativa Lado a Lado */}
      <section
        aria-labelledby="tabela-comparativa-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
      >
        <h2
          id="tabela-comparativa-heading"
          className="text-xl font-extrabold text-slate-900 sm:text-2xl"
        >
          Tabela Comparativa Lado a Lado
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Destaques da ficha técnica traduzida de cada modelo para comparação
          direta.
        </p>

        <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="w-1/2 bg-brand-50/80 px-5 py-4 font-extrabold text-brand-900">
                  {productA.name}
                </th>
                <th className="w-1/2 border-l border-slate-200 bg-violet-50/80 px-5 py-4 font-extrabold text-violet-950">
                  {productB.name}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {/* Marca */}
              <tr>
                <td className="px-5 py-3.5">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                    Marca
                  </span>
                  <span className="font-semibold text-slate-900">
                    {productA.brand}
                  </span>
                </td>
                <td className="border-l border-slate-200 px-5 py-3.5">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                    Marca
                  </span>
                  <span className="font-semibold text-slate-900">
                    {productB.brand}
                  </span>
                </td>
              </tr>

              {/* Ficha técnica traduzida lado a lado */}
              {Array.from({ length: maxSpecsRows }).map((_, idx) => {
                const specA = productA.ai_profile?.translated_specs?.[idx];
                const specB = productB.ai_profile?.translated_specs?.[idx];
                return (
                  <tr
                    key={idx}
                    className={`align-top ${
                      idx % 2 === 1 ? "bg-slate-50/50" : "bg-white"
                    }`}
                  >
                    <td className="px-5 py-4">
                      {specA ? (
                        <>
                          <p className="font-bold text-slate-900">
                            {specA.label}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {specA.meaning}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="border-l border-slate-200 px-5 py-4">
                      {specB ? (
                        <>
                          <p className="font-bold text-slate-900">
                            {specB.label}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {specB.meaning}
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {/* Para quem é */}
              <tr className="align-top bg-emerald-50/35">
                <td className="px-5 py-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                    Ideal para
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productA.ai_profile?.best_for ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
                <td className="border-l border-slate-200 px-5 py-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                    Ideal para
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productB.ai_profile?.best_for ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
              </tr>

              {/* Evite se */}
              <tr className="align-top bg-rose-50/35">
                <td className="px-5 py-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Evite se
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productA.ai_profile?.avoid_if ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
                <td className="border-l border-slate-200 px-5 py-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
                    Evite se
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productB.ai_profile?.avoid_if ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </article>
  );
}
