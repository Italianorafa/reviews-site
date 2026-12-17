import { Suspense, cache } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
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
import { generateComparisonAiVerdict } from "@/lib/gemini/service";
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

const getCachedComparison = cache(async (canonicalSlug: string) => {
  return getComparisonBySlug(canonicalSlug);
});

const getCachedProductsPair = cache(async (slugA: string, slugB: string) => {
  const products = await getProductsBySlugs([slugA, slugB]);
  const productA = products.find((p) => p.slug === slugA) ?? null;
  const productB = products.find((p) => p.slug === slugB) ?? null;
  return { productA, productB };
});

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

  const canonicalUrl = buildCanonicalUrl(`/comparar/${parsed.canonicalSlug}`);
  const existing = await getCachedComparison(parsed.canonicalSlug);

  if (existing) {
    return {
      title: `${existing.product_a.name} vs ${existing.product_b.name}: qual comprar?`,
      description:
        existing.ai_verdict?.quick_decision ||
        `Compare ${existing.product_a.name} e ${existing.product_b.name} por perfil de uso no ${SITE_NAME}.`,
      alternates: {
        canonical: canonicalUrl,
      },
    };
  }

  const { productA, productB } = await getCachedProductsPair(
    parsed.sortedSlugA,
    parsed.sortedSlugB
  );

  if (!productA || !productB) {
    return {
      title: "Comparação não encontrada",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `${productA.name} vs ${productB.name}: qual escolher?`,
    description: `Comparativo completo entre ${productA.name} e ${productB.name} focado no seu perfil de uso, sem notas arbitrárias.`,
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

function VerdictContent({
  verdict,
  productA,
  productB,
}: {
  verdict: AiVerdict;
  productA: Product;
  productB: Product;
}) {
  return (
    <div className="space-y-10">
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
    </div>
  );
}

function VerdictSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Gerando veredito comparativo por perfil de uso"
      className="space-y-6"
    >
      <div className="rounded-3xl border border-brand-200 bg-brand-50/60 p-6 sm:p-8">
        <div className="flex items-center gap-2 text-brand-700">
          <Sparkles className="h-5 w-5 animate-pulse" aria-hidden="true" />
          <p className="text-base font-bold">
            Gerando veredito por perfil de uso (apenas no 1º acesso)...
          </p>
        </div>
        <div className="mt-4 space-y-2.5">
          <div className="h-4 w-full animate-pulse rounded bg-brand-200/70" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-brand-200/70" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Lazy Generation via Streaming:
 * Só roda quando o par ainda não existe em `comparisons`.
 * O restante da página (H1, cards e tabela comparativa) já chegou no navegador.
 */
async function LazyVerdictStream({
  canonicalSlug,
  productA,
  productB,
}: {
  canonicalSlug: string;
  productA: Product;
  productB: Product;
}) {
  try {
    const aiVerdict = await generateComparisonAiVerdict(productA, productB);

    await saveComparisonVerdict({
      slug: canonicalSlug,
      productA,
      productB,
      aiVerdict,
    });

    return (
      <VerdictContent
        verdict={aiVerdict}
        productA={productA}
        productB={productB}
      />
    );
  } catch (err) {
    console.error(
      "[Comparação] Erro ao gerar veredito sob demanda:",
      err instanceof Error ? err.message : err
    );
    return (
      <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-6 text-sm text-amber-950">
        <p className="font-bold">
          Veredito por perfil temporariamente indisponível
        </p>
        <p className="mt-1 leading-relaxed">
          Enquanto nossa IA recarrega a cota, você já pode conferir todos os
          detalhes e diferenças na tabela comparativa lado a lado abaixo.
        </p>
      </section>
    );
  }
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

  const existing = await getCachedComparison(parsed.canonicalSlug);

  let productA: Product;
  let productB: Product;

  if (existing) {
    productA = existing.product_a;
    productB = existing.product_b;
  } else {
    const pair = await getCachedProductsPair(
      parsed.sortedSlugA,
      parsed.sortedSlugB
    );
    if (!pair.productA || !pair.productB) {
      notFound();
    }
    productA = pair.productA;
    productB = pair.productB;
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

      {/* Veredito: instantâneo se já salvo no Supabase; streaming via Suspense se inédito */}
      {existing ? (
        <VerdictContent
          verdict={existing.ai_verdict}
          productA={productA}
          productB={productB}
        />
      ) : (
        <Suspense fallback={<VerdictSkeleton />}>
          <LazyVerdictStream
            canonicalSlug={parsed.canonicalSlug}
            productA={productA}
            productB={productB}
          />
        </Suspense>
      )}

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
