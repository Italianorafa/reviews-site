import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { CompareSelector } from "@/components/CompareSelector";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import { getProductsList } from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  formatCategoryLabel,
  slugify,
} from "@/lib/utils";

export const revalidate = 86400;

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
  const searchTerm = q?.trim() || "";

  const [filteredProducts, categoryProducts] = await Promise.all([
    getProductsList({
      category: normalizedCategory,
      search: searchTerm || undefined,
      limit: 40,
    }),
    getProductsList({
      category: normalizedCategory,
      limit: 40,
    }),
  ]);

  const compareOptions = categoryProducts.map((p) => ({
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    category: p.category,
  }));

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-sm text-slate-500"
      >
        <Link href="/" className="hover:text-brand-600">
          Início
        </Link>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
        <span className="font-medium text-slate-900">{categoryLabel}</span>
      </nav>

      {/* Cabeçalho da categoria */}
      <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {categoryLabel}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          Análises em linguagem simples e comparações diretas de{" "}
          {categoryLabel.toLowerCase()} para ajudar você a comprar sem
          arrependimento.
        </p>

        <div className="mt-5 max-w-xl">
          <SearchBar
            action={`/categoria/${normalizedCategory}`}
            defaultValue={searchTerm}
            placeholder={`Filtrar ${categoryLabel.toLowerCase()} por nome ou marca...`}
          />
        </div>
      </header>

      {/* Comparador filtrado para a categoria */}
      {compareOptions.length >= 2 ? (
        <CompareSelector
          products={compareOptions}
          title={`Comparar ${categoryLabel}`}
        />
      ) : null}

      <AdSlot variant="leaderboard" />

      {/* Grid de produtos */}
      {filteredProducts.length > 0 ? (
        <section aria-label={`Produtos na categoria ${categoryLabel}`}>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-900">
            Nenhum produto encontrado em {categoryLabel}
            {searchTerm ? ` para "${searchTerm}"` : ""}.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            <Link href="/" className="font-semibold text-brand-600 hover:underline">
              Voltar para todos os produtos
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
