import { cache } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import {
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Package,
  Scale,
  Sparkles,
  Trophy,
} from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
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
  badge,
  priority = false,
}: {
  product: Product;
  badge: string;
  priority?: boolean;
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold text-brand-700">
            {badge}
          </span>
          <span className="font-medium text-slate-400">{product.brand}</span>
        </div>

        <Link
          href={`/produto/${product.slug}`}
          className="relative mt-4 flex aspect-[4/3] w-full items-center justify-center rounded-xl bg-slate-50 p-4"
        >
          {product.image_url ? (
            <Image
              src={product.image_url}
              alt={product.name}
              fill
              priority={priority}
              sizes="(max-width: 768px) 100vw, 45vw"
              className="object-contain p-3"
            />
          ) : (
            <Package className="h-12 w-12 text-slate-300" aria-hidden="true" />
          )}
        </Link>

        <h2 className="mt-4 text-lg font-bold leading-snug text-slate-900">
          <Link
            href={`/produto/${product.slug}`}
            className="hover:text-brand-600"
          >
            {product.name}
          </Link>
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {product.ai_profile?.one_liner}
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {product.affiliate_url ? (
          <a
            href={product.affiliate_url}
            target="_blank"
            rel="nofollow sponsored noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
          >
            <span>Ver preço</span>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        ) : null}

        <Link
          href={`/produto/${product.slug}`}
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Ver review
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
        <Link href="/" className="hover:text-brand-600">
          Início
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <Link
          href={`/categoria/${productA.category}`}
          className="hover:text-brand-600"
        >
          {formatCategoryLabel(productA.category)}
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="font-medium text-slate-900">
          {productA.name} vs {productB.name}
        </span>
      </nav>

      {/* Título principal */}
      <header className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Comparativo por perfil de uso</span>
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          {productA.name} <span className="text-brand-600">vs</span>{" "}
          {productB.name}
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Qual faz mais sentido para o seu bolso e rotina? Sem notas arbitrárias
          — apenas o que muda na prática.
        </p>
      </header>

      {/* Cards dos dois produtos */}
      <section className="grid gap-6 md:grid-cols-2">
        <ProductHeaderCard product={productA} badge="Opção A" priority />
        <ProductHeaderCard product={productB} badge="Opção B" />
      </section>

      <AdSlot variant="leaderboard" />

      {/* Decisão Rápida */}
      <section
        aria-labelledby="decisao-rapida-heading"
        className="rounded-3xl border border-brand-200 bg-brand-50/70 p-6 sm:p-8"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-brand-600" aria-hidden="true" />
          <h2
            id="decisao-rapida-heading"
            className="text-lg font-bold text-slate-900 sm:text-xl"
          >
            Resumo da decisão
          </h2>
        </div>
        <p className="mt-3 text-base leading-relaxed text-slate-800">
          {verdict.quick_decision}
        </p>
      </section>

      {/* Veredito por Perfil de Uso */}
      <section
        aria-labelledby="veredito-perfil-heading"
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2.5">
          <Trophy className="h-6 w-6 text-amber-500" aria-hidden="true" />
          <h2
            id="veredito-perfil-heading"
            className="text-xl font-bold text-slate-900 sm:text-2xl"
          >
            Veredito por Perfil de Uso
          </h2>
        </div>
        <p className="mt-1.5 text-sm text-slate-600">
          Encontre o cenário mais parecido com o seu para descobrir o vencedor
          imediato.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {(verdict.winners_by_profile ?? []).map((item, idx) => {
            const isWinnerA = item.winner_slug === productA.slug;
            const isWinnerB = item.winner_slug === productB.slug;
            const winnerLabel = isWinnerA
              ? productA.name
              : isWinnerB
                ? productB.name
                : "Empate técnico";

            return (
              <div
                key={idx}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5"
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    {item.profile}
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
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
          className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <h2
            id="principais-diferencas-heading"
            className="text-xl font-bold text-slate-900 sm:text-2xl"
          >
            Principais diferenças na prática
          </h2>
          <ul className="mt-4 space-y-3">
            {verdict.key_differences.map((diff, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-800"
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
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <h2
          id="tabela-comparativa-heading"
          className="text-xl font-bold text-slate-900 sm:text-2xl"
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
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="w-1/2 px-5 py-4 font-bold text-slate-900">
                  {productA.name}
                </th>
                <th className="w-1/2 border-l border-slate-200 px-5 py-4 font-bold text-slate-900">
                  {productB.name}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {/* Marca */}
              <tr>
                <td className="px-5 py-3.5">
                  <span className="block text-xs font-semibold uppercase text-slate-400">
                    Marca
                  </span>
                  <span className="font-medium text-slate-900">
                    {productA.brand}
                  </span>
                </td>
                <td className="border-l border-slate-200 px-5 py-3.5">
                  <span className="block text-xs font-semibold uppercase text-slate-400">
                    Marca
                  </span>
                  <span className="font-medium text-slate-900">
                    {productB.brand}
                  </span>
                </td>
              </tr>

              {/* Ficha técnica traduzida lado a lado */}
              {Array.from({ length: maxSpecsRows }).map((_, idx) => {
                const specA = productA.ai_profile?.translated_specs?.[idx];
                const specB = productB.ai_profile?.translated_specs?.[idx];
                return (
                  <tr key={idx} className="align-top hover:bg-slate-50/60">
                    <td className="px-5 py-4">
                      {specA ? (
                        <>
                          <p className="font-semibold text-slate-900">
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
                          <p className="font-semibold text-slate-900">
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
              <tr className="align-top bg-emerald-50/30">
                <td className="px-5 py-4">
                  <p className="text-xs font-bold uppercase text-emerald-700">
                    Ideal para
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productA.ai_profile?.best_for ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
                <td className="border-l border-slate-200 px-5 py-4">
                  <p className="text-xs font-bold uppercase text-emerald-700">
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
              <tr className="align-top bg-rose-50/30">
                <td className="px-5 py-4">
                  <p className="text-xs font-bold uppercase text-rose-700">
                    Evite se
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-700">
                    {(productA.ai_profile?.avoid_if ?? []).map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </td>
                <td className="border-l border-slate-200 px-5 py-4">
                  <p className="text-xs font-bold uppercase text-rose-700">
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
