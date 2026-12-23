import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { CategoryIcon, getCategoryTheme } from "@/components/CategoryIcon";
import { CompareSelector } from "@/components/CompareSelector";
import { OnDemandProductDiscovery } from "@/components/OnDemandProductDiscovery";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import { getCompareOptions, getProductsList } from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  formatCategoryLabel,
  slugify,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

interface CategoryPageProps {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ q?: string }>;
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { category } = await params;
  const normalizedCategory = slugify(decodeURIComponent(category));
  const label = formatCategoryLabel(normalizedCategory);

  return {
    title: `Melhores ${label} — Reviews e Comparações`,
    description: `Veja análises descomplicadas e compare modelos de ${label.toLowerCase()} para escolher a melhor opção para o seu dia a dia no ${SITE_NAME}.`,
    alternates: {
      canonical: buildCanonicalUrl(`/categoria/${normalizedCategory}`),
    },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: CategoryPageProps) {
  const [{ category }, { q }] = await Promise.all([params, searchParams]);
  const normalizedCategory = slugify(decodeURIComponent(category));
  const categoryLabel = formatCategoryLabel(normalizedCategory);
  const theme = getCategoryTheme(normalizedCategory);
  const searchTerm = q?.trim() || "";

  const [filteredProducts, compareOptions] = await Promise.all([
    getProductsList({
      category: normalizedCategory,
      search: searchTerm || undefined,
      limit: 60,
    }),
    getCompareOptions({
      category: normalizedCategory,
      limit: 100,
    }),
  ]);

  const productsSection = (
    <section
      id="resultados-busca"
      aria-label={`Produtos na categoria ${categoryLabel}`}
      className="scroll-mt-24"
    >
      {filteredProducts.length > 0 ? (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          {searchTerm ? (
            <OnDemandProductDiscovery query={searchTerm} variant="compact" />
          ) : null}
        </>
      ) : searchTerm ? (
        <OnDemandProductDiscovery query={searchTerm} variant="empty" />
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-card">
          <p className="text-base font-bold text-slate-900">
            Nenhum produto encontrado em {categoryLabel}.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            <Link
              href="/"
              className="font-semibold text-brand-600 hover:underline"
            >
              Voltar para a página inicial
            </Link>
          </p>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-9">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-sm text-slate-500"
      >
        <Link href="/" className="transition-colors hover:text-brand-600">
          Início
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="font-semibold text-slate-900">{categoryLabel}</span>
      </nav>

      {/* Cabeçalho temático da categoria */}
      <header
        data-category-header="true"
        className={`relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br ${theme.gradient} p-6 shadow-card sm:p-9`}
      >
        <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative z-10">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ${theme.ringColor} ${theme.iconColor}`}
            >
              <CategoryIcon category={normalizedCategory} className="h-6 w-6" />
            </span>
            <div>
              <span className="inline-block rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold text-slate-700 shadow-sm">
                {compareOptions.length}{" "}
                {compareOptions.length === 1
                  ? "modelo analisado"
                  : "modelos analisados"}
              </span>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                {categoryLabel}
              </h1>
            </div>
          </div>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-700 sm:text-base">
            Análises em linguagem simples e comparações diretas de{" "}
            {categoryLabel.toLowerCase()} para ajudar você a comprar sem
            arrependimento.
          </p>

          <div className="mt-6 max-w-xl">
            <SearchBar
              action={`/categoria/${normalizedCategory}`}
              defaultValue={searchTerm}
              placeholder={`Filtrar ${categoryLabel.toLowerCase()} por nome ou marca...`}
            />
          </div>
        </div>
      </header>

      {/* Quando há busca ativa na categoria, exibe resultados + busca sob demanda logo abaixo do cabeçalho */}
      {searchTerm ? productsSection : null}

      {/* Comparador filtrado para a categoria */}
      {compareOptions.length >= 2 ? (
        <CompareSelector
          products={compareOptions}
          title={`Comparar ${categoryLabel}`}
        />
      ) : null}

      <AdSlot variant="leaderboard" />

      {/* Grid de produtos (posição padrão quando não há filtro ativo) */}
      {!searchTerm ? productsSection : null}
    </div>
  );
}
