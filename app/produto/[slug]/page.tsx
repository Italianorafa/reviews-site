import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  MessageSquareQuote,
  Scale,
  Tag,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { getCategoryTheme } from "@/components/CategoryIcon";
import { ProductJsonLd } from "@/components/ProductJsonLd";
import {
  ProductVisual,
  formatProductRefPrice,
} from "@/components/ProductVisual";
import {
  getAllSlugsForSitemap,
  getProductBySlug,
  getRelatedProductsInCategory,
} from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  buildComparisonSlug,
  formatCategoryLabel,
  formatDatePtBr,
} from "@/lib/utils";

// Cache ISR de 24 horas para reduzir consultas ao Supabase e maximizar velocidade
export const revalidate = 86400;

const getCachedProduct = cache(async (slug: string) => {
  return getProductBySlug(slug);
});

export async function generateStaticParams() {
  const { products } = await getAllSlugsForSitemap();
  return products.map((product) => ({
    slug: product.slug,
  }));
}

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCachedProduct(slug);

  if (!product) {
    return {
      title: "Produto não encontrado",
      robots: { index: false, follow: false },
    };
  }

  const canonicalUrl = buildCanonicalUrl(`/produto/${product.slug}`);
  const description =
    product.ai_profile?.one_liner ||
    `Vale a pena comprar o ${product.name}? Veja para quem é, ficha técnica traduzida e pontos fortes e fracos no ${SITE_NAME}.`;

  return {
    title: `${product.name} vale a pena? Análise e ficha traduzida`,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${product.name} — Análise Simples e Direta`,
      description,
      url: canonicalUrl,
      type: "article",
      images: product.image_url
        ? [{ url: product.image_url, alt: product.name }]
        : undefined,
    },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getCachedProduct(slug);

  if (!product) {
    notFound();
  }

  const relatedProducts = await getRelatedProductsInCategory(
    product.category,
    product.slug,
    6
  );

  const profile = product.ai_profile;
  const categoryLabel = formatCategoryLabel(product.category);
  const theme = getCategoryTheme(product.category);
  const updatedLabel = formatDatePtBr(product.updated_at);
  const refPrice = formatProductRefPrice(product);

  return (
    <article className="space-y-10">
      <ProductJsonLd product={product} />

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
          href={`/categoria/${product.category}`}
          className="transition-colors hover:text-brand-600"
        >
          {categoryLabel}
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="font-semibold text-slate-900">{product.name}</span>
      </nav>

      {/* Hero focado em decisão rápida */}
      <section className="grid gap-8 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card md:grid-cols-[360px_1fr] md:p-8">
        <div className="aspect-square w-full overflow-hidden rounded-2xl">
          <ProductVisual
            product={product}
            size="lg"
            priority
            className="h-full rounded-2xl"
          />
        </div>

        <div className="flex flex-col justify-center">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href={`/categoria/${product.category}`}
              className={`rounded-full px-3 py-1 font-bold transition-opacity hover:opacity-80 ${theme.badgeBg} ${theme.badgeText}`}
            >
              {categoryLabel}
            </Link>
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">
              {product.brand}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
                product.in_stock
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  product.in_stock ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {product.in_stock ? "Em estoque" : "Disponibilidade limitada"}
            </span>
          </div>

          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {product.name}
          </h1>

          {/* Resumo de 1 linha */}
          <p className="mt-4 rounded-2xl border border-brand-100 bg-gradient-to-r from-brand-50/80 to-slate-50 p-4 text-base font-medium leading-relaxed text-slate-800">
            {profile?.one_liner ||
              "Análise traduzida para ajudar você a decidir se este modelo entrega o que você precisa."}
          </p>

          {refPrice ? (
            <div className="mt-4 inline-flex w-fit items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700">
              <Tag className="h-4 w-4 text-brand-600" aria-hidden="true" />
              <span>
                Faixa média de referência:{" "}
                <strong className="font-extrabold text-slate-900">
                  {refPrice}
                </strong>
              </span>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {product.affiliate_url ? (
              <a
                href={product.affiliate_url}
                target="_blank"
                rel="nofollow sponsored noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-emerald-700 sm:text-base"
              >
                <span>Ver preço e ofertas</span>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}

            <Link
              href="#comparacoes-sugeridas"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-800 shadow-sm transition-colors hover:border-brand-300 hover:bg-brand-50/40 hover:text-brand-700"
            >
              <Scale className="h-4 w-4" aria-hidden="true" />
              <span>Comparar com rivais</span>
            </Link>
          </div>

          {updatedLabel ? (
            <p className="mt-4 text-xs text-slate-400">
              Atualizado em {updatedLabel} • Link parceiro pode gerar comissão
              sem custo extra para você.
            </p>
          ) : null}
        </div>
      </section>

      <AdSlot variant="leaderboard" />

      {/* Blocos visuais: Para quem é vs Evite se */}
      <section
        aria-label="Decisão rápida: Para quem é e Evite se"
        className="grid gap-6 md:grid-cols-2"
      >
        <div className="overflow-hidden rounded-3xl border border-emerald-200/90 bg-white shadow-card">
          <div className="flex items-center gap-2.5 border-b border-emerald-100 bg-emerald-50/70 px-6 py-4">
            <CheckCircle2
              className="h-6 w-6 text-emerald-600"
              aria-hidden="true"
            />
            <h2 className="text-lg font-extrabold text-emerald-950">
              Para quem é
            </h2>
          </div>

          <ul className="space-y-3 p-6">
            {(profile?.best_for ?? []).map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 text-sm leading-relaxed text-slate-700"
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="overflow-hidden rounded-3xl border border-rose-200/90 bg-white shadow-card">
          <div className="flex items-center gap-2.5 border-b border-rose-100 bg-rose-50/70 px-6 py-4">
            <XCircle className="h-6 w-6 text-rose-600" aria-hidden="true" />
            <h2 className="text-lg font-extrabold text-rose-950">Evite se</h2>
          </div>

          <ul className="space-y-3 p-6">
            {(profile?.avoid_if ?? []).map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 text-sm leading-relaxed text-slate-700"
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Tabela de Ficha Técnica Traduzida */}
      <section
        aria-labelledby="ficha-traduzida-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
      >
        <h2
          id="ficha-traduzida-heading"
          className="text-xl font-extrabold text-slate-900 sm:text-2xl"
        >
          Ficha Técnica Traduzida
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          O que cada especificação realmente muda no seu uso diário, sem
          tecniquês.
        </p>

        {/* Mobile: cards empilhados */}
        <div className="mt-6 space-y-3 sm:hidden">
          {(profile?.translated_specs ?? []).map((spec, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <p className="text-sm font-bold text-slate-900">{spec.label}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {spec.meaning}
              </p>
            </div>
          ))}
        </div>

        {/* Desktop/Tablet: tabela limpa */}
        <div className="mt-6 hidden overflow-hidden rounded-2xl border border-slate-200 sm:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="w-1/3 px-6 py-4 font-bold text-slate-700">
                  Especificação
                </th>
                <th className="px-6 py-4 font-bold text-slate-700">
                  O que isso significa na prática
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {(profile?.translated_specs ?? []).map((spec, idx) => (
                <tr
                  key={idx}
                  className={
                    idx % 2 === 1 ? "bg-slate-50/50" : "bg-white"
                  }
                >
                  <td className="px-6 py-4 align-top font-bold text-slate-900">
                    {spec.label}
                  </td>
                  <td className="px-6 py-4 align-top leading-relaxed text-slate-700">
                    {spec.meaning}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AdSlot variant="in-article" />

      {/* Bloco "O que ninguém te conta" */}
      <section
        aria-labelledby="real-world-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <MessageSquareQuote className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="real-world-heading"
              className="text-xl font-extrabold text-slate-900 sm:text-2xl"
            >
              O que ninguém te conta
            </h2>
            <p className="text-sm text-slate-500">
              O que quem compra elogia e onde costumam surgir as frustrações no
              uso real.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-5">
            <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              <ThumbsUp className="h-4 w-4" aria-hidden="true" />
              <span>Mais elogiado no uso real</span>
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm leading-relaxed text-slate-700">
              {(profile?.real_world_feedback?.praised ?? []).map(
                (item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-extrabold text-emerald-700">
                      +
                    </span>
                    <span>{item}</span>
                  </li>
                )
              )}
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-200/70 bg-amber-50/40 p-5">
            <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-800">
              <ThumbsDown className="h-4 w-4" aria-hidden="true" />
              <span>Pontos de atenção e reclamações</span>
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm leading-relaxed text-slate-700">
              {(profile?.real_world_feedback?.complained ?? []).map(
                (item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                )
              )}
            </ul>
          </div>
        </div>
      </section>

      {/* Seção de comparações sugeridas com outros produtos da mesma categoria */}
      <section
        id="comparacoes-sugeridas"
        aria-labelledby="comparacoes-sugeridas-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-8"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-100 text-brand-600">
            <Scale className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2
              id="comparacoes-sugeridas-heading"
              className="text-xl font-extrabold text-slate-900 sm:text-2xl"
            >
              Comparações sugeridas em {categoryLabel}
            </h2>
            <p className="text-sm text-slate-500">
              Veja este modelo lado a lado com seus principais concorrentes.
            </p>
          </div>
        </div>

        {relatedProducts.length > 0 ? (
          <div className="mt-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {relatedProducts.map((other) => {
              const comparisonSlug = buildComparisonSlug(
                product.slug,
                other.slug
              );
              return (
                <Link
                  key={other.id}
                  href={`/comparar/${comparisonSlug}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:bg-white hover:shadow-card"
                >
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
                      Comparativo direto
                    </span>
                    <p className="mt-2 text-sm font-bold leading-snug text-slate-900 group-hover:text-brand-600">
                      {product.name}{" "}
                      <span className="mx-1 inline-block rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                        vs
                      </span>{" "}
                      {other.name}
                    </p>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-600">
            Assim que houver outros produtos cadastrados em {categoryLabel}, as
            comparações diretas aparecerão aqui automaticamente.
          </p>
        )}
      </section>
    </article>
  );
}
