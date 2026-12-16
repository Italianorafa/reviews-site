import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FolderOpen, Scale, Sparkles } from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { CompareSelector } from "@/components/CompareSelector";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import {
  getCategoriesWithCount,
  getProductsList,
  getRecentComparisons,
} from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  formatCategoryLabel,
} from "@/lib/utils";

export const revalidate = 3600;

interface HomePageProps {
  searchParams: Promise<{ q?: string }>;
}

export async function generateMetadata({
  searchParams,
}: HomePageProps): Promise<Metadata> {
  const { q } = await searchParams;
  const trimmed = q?.trim();

  if (trimmed) {
    return {
      title: `Busca por "${trimmed}"`,
      description: `Resultados de produtos e análises traduzidas para "${trimmed}" no ${SITE_NAME}.`,
      alternates: {
        canonical: buildCanonicalUrl("/"),
      },
      robots: {
        index: false,
        follow: true,
      },
    };
  }

  return {
    title: `${SITE_NAME} — Escolha tecnologia sem decifrar siglas`,
    description:
      "Reviews diretos ao ponto e comparações lado a lado para compradores iniciantes. Descubra qual produto combina com o seu uso.",
    alternates: {
      canonical: buildCanonicalUrl("/"),
    },
  };
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const { q } = await searchParams;
  const searchTerm = q?.trim() || "";

  const [filteredProducts, allProductsForCompare, categories, recentComparisons] =
    await Promise.all([
      getProductsList({ search: searchTerm || undefined, limit: 12 }),
      getProductsList({ limit: 50 }),
      getCategoriesWithCount(),
      getRecentComparisons(6),
    ]);

  const compareOptions = allProductsForCompare.map((p) => ({
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    category: p.category,
  }));

  return (
    <div className="space-y-12">
      {/* Hero + Busca */}
      <section className="rounded-3xl border border-slate-200 bg-white px-6 py-10 shadow-sm sm:px-10 sm:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tecnologia traduzida para a vida real</span>
          </span>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Entenda qual produto comprar em menos de 2 minutos
          </h1>

          <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">
            Sem siglas confusas e sem notas inventadas. Traduzimos fichas
            técnicas para português claro para você decidir com segurança.
          </p>

          <div className="mt-7">
            <SearchBar defaultValue={searchTerm} />
          </div>

          {searchTerm ? (
            <div className="mt-3 flex items-center justify-center gap-3 text-sm text-slate-600">
              <span>
                Mostrando resultados para{" "}
                <strong className="text-slate-900">&ldquo;{searchTerm}&rdquo;</strong>
              </span>
              <Link
                href="/"
                className="font-semibold text-brand-600 hover:underline"
              >
                Limpar busca
              </Link>
            </div>
          ) : null}
        </div>
      </section>

      {/* Seletor Rápido: Compare dois produtos */}
      <CompareSelector products={compareOptions} />

      <AdSlot variant="leaderboard" />

      {/* Categorias */}
      <section aria-labelledby="categorias-heading">
        <div className="mb-5 flex items-center justify-between">
          <h2
            id="categorias-heading"
            className="text-xl font-bold text-slate-900 sm:text-2xl"
          >
            Navegar por categoria
          </h2>
        </div>

        {categories.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`/categoria/${cat.slug}`}
                className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition-all hover:border-brand-300 hover:shadow"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <FolderOpen className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">
                      {formatCategoryLabel(cat.slug)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {cat.count}{" "}
                      {cat.count === 1 ? "produto" : "produtos"}
                    </p>
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            As categorias aparecerão automaticamente assim que os primeiros
            produtos forem importados no Supabase.
          </div>
        )}
      </section>

      {/* Lista de Produtos */}
      <section aria-labelledby="produtos-heading">
        <div className="mb-5 flex items-center justify-between">
          <h2
            id="produtos-heading"
            className="text-xl font-bold text-slate-900 sm:text-2xl"
          >
            {searchTerm
              ? `Produtos encontrados (${filteredProducts.length})`
              : "Análises recentes"}
          </h2>
        </div>

        {filteredProducts.length > 0 ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              {searchTerm
                ? "Nenhum produto encontrado para essa busca."
                : "Nenhum produto cadastrado ainda."}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {searchTerm ? (
                <>
                  Tente outro termo ou{" "}
                  <Link href="/" className="font-semibold text-brand-600">
                    veja todos os produtos
                  </Link>
                  .
                </>
              ) : (
                <>
                  Configure o <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.local</code>, rode{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5">supabase/schema.sql</code> e execute{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5">
                    npm run ingest -- &quot;Samsung Galaxy A55&quot;
                  </code>{" "}
                  para adicionar seu primeiro review.
                </>
              )}
            </p>
          </div>
        )}
      </section>

      {/* Comparações Recentes */}
      {recentComparisons.length > 0 ? (
        <section aria-labelledby="comparacoes-recentes-heading">
          <div className="mb-5 flex items-center gap-2">
            <Scale className="h-5 w-5 text-brand-600" aria-hidden="true" />
            <h2
              id="comparacoes-recentes-heading"
              className="text-xl font-bold text-slate-900 sm:text-2xl"
            >
              Comparações prontas para decidir
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentComparisons.map((comp) => (
              <Link
                key={comp.id}
                href={`/comparar/${comp.slug}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-brand-300 hover:shadow-md"
              >
                <div>
                  <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                    Comparativo
                  </span>
                  <h3 className="mt-3 text-base font-bold leading-snug text-slate-900">
                    {comp.product_a.name}{" "}
                    <span className="text-brand-600">vs</span>{" "}
                    {comp.product_b.name}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm text-slate-600">
                    {comp.ai_verdict?.quick_decision}
                  </p>
                </div>

                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600">
                  Ver veredito por perfil
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
