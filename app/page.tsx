import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Scale,
  Sparkles,
  Zap,
} from "lucide-react";
import { AdSlot } from "@/components/AdSlot";
import { CategoryIcon, getCategoryTheme } from "@/components/CategoryIcon";
import { CompareSelector } from "@/components/CompareSelector";
import { OnDemandProductDiscovery } from "@/components/OnDemandProductDiscovery";
import { ProductCard } from "@/components/ProductCard";
import { SearchBar } from "@/components/SearchBar";
import {
  getCategoriesWithCount,
  getCompareOptions,
  getProductsList,
  getRecentComparisons,
} from "@/lib/supabase/queries";
import {
  SITE_NAME,
  buildCanonicalUrl,
  formatCategoryLabel,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

const QUICK_SEARCH_TERMS = [
  "Galaxy A55",
  "MacBook Air",
  "JBL Flip 6",
  "PlayStation 5",
  "LG UltraGear",
];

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

  const [filteredProducts, compareOptions, categories, recentComparisons] =
    await Promise.all([
      getProductsList({ search: searchTerm || undefined, limit: 12 }),
      getCompareOptions({ limit: 300 }),
      getCategoriesWithCount(),
      getRecentComparisons(6),
    ]);

  const productsSection = (
    <section
      id="resultados-busca"
      aria-labelledby="produtos-heading"
      className="scroll-mt-24"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            id="produtos-heading"
            className="text-2xl font-extrabold text-slate-900"
          >
            {searchTerm
              ? `Resultados para "${searchTerm}" (${filteredProducts.length})`
              : "Análises recentes"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {searchTerm
              ? filteredProducts.length > 0
                ? `Encontramos ${filteredProducts.length} ${
                    filteredProducts.length === 1 ? "produto" : "produtos"
                  } no catálogo.`
                : "Não está cadastrado ainda — você pode consultar a base oficial abaixo."
              : "Fichas técnicas traduzidas para o que realmente importa no dia a dia."}
          </p>
        </div>
        {searchTerm ? (
          <Link
            href="/"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
          >
            Limpar busca
          </Link>
        ) : null}
      </div>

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
            Nenhum produto cadastrado ainda.
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Configure o{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              .env.local
            </code>
            , rode{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              supabase/schema.sql
            </code>{" "}
            e execute{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              npm run ingest:batch -- data/catalog-br.json
            </code>{" "}
            para adicionar seus primeiros reviews.
          </p>
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-14">
      {/* Hero Editorial com imagem tecnológica */}
      <section
        data-hero-surface="true"
        className={`relative overflow-hidden rounded-[2rem] bg-slate-950 px-6 text-white shadow-xl sm:px-12 ${
          searchTerm ? "py-8 sm:py-10" : "py-12 sm:py-16"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-tech.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-45 sm:opacity-65 lg:opacity-95"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-indigo-950/35"
        />

        <div className="relative z-10 mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-semibold text-brand-100 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-brand-300" aria-hidden="true" />
            <span>Tecnologia traduzida para a vida real</span>
          </span>

          <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
            Entenda qual produto comprar em menos de 2 minutos
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg lg:mx-0">
            Sem siglas confusas e sem notas inventadas. Traduzimos fichas
            técnicas para português claro para você decidir com segurança.
          </p>

          <div className="mt-8">
            <SearchBar defaultValue={searchTerm} />
          </div>

          {searchTerm ? (
            <div className="mt-4 flex items-center justify-center gap-3 text-sm text-slate-200 lg:justify-start">
              <span>
                Mostrando resultados para{" "}
                <strong className="text-white">
                  &ldquo;{searchTerm}&rdquo;
                </strong>
              </span>
              <Link
                href="/"
                className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-white hover:bg-white/25"
              >
                Limpar busca
              </Link>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs lg:justify-start">
              <span className="text-slate-400">Em alta:</span>
              {QUICK_SEARCH_TERMS.map((term) => (
                <Link
                  key={term}
                  href={`/?q=${encodeURIComponent(term)}`}
                  className="rounded-full border border-white/15 bg-white/10 px-3 py-1 font-medium text-slate-200 transition-colors hover:border-white/30 hover:bg-white/20 hover:text-white"
                >
                  {term}
                </Link>
              ))}
            </div>
          )}

          {/* Métricas do catálogo */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/10 pt-6 text-xs font-medium text-slate-300 sm:text-sm lg:justify-start">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                className="h-4 w-4 text-emerald-400"
                aria-hidden="true"
              />
              <span>
                <strong className="text-white">{compareOptions.length}</strong>{" "}
                produtos analisados
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                className="h-4 w-4 text-emerald-400"
                aria-hidden="true"
              />
              <span>
                <strong className="text-white">{categories.length}</strong>{" "}
                categorias completas
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Comparações instantâneas por perfil</span>
            </span>
          </div>
        </div>
      </section>

      {/* Quando há busca ativa, exibe os resultados (e busca sob demanda) imediatamente logo abaixo do Hero */}
      {searchTerm ? productsSection : null}

      {/* Seletor Rápido: Compare dois produtos */}
      <CompareSelector products={compareOptions} />

      <AdSlot variant="leaderboard" />

      {/* Categorias */}
      <section aria-labelledby="categorias-heading">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="categorias-heading"
              className="text-2xl font-extrabold text-slate-900"
            >
              Navegar por categoria
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Escolha o tipo de produto para filtrar reviews e comparar rivais
              diretos.
            </p>
          </div>
        </div>

        {categories.length > 0 ? (
          <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {categories.map((cat) => {
              const theme = getCategoryTheme(cat.slug);
              return (
                <Link
                  key={cat.slug}
                  href={`/categoria/${cat.slug}`}
                  className="group flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover"
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${theme.iconBg} ${theme.iconColor} transition-transform group-hover:scale-105`}
                    >
                      <CategoryIcon category={cat.slug} className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="font-bold text-slate-900 transition-colors group-hover:text-brand-600">
                        {formatCategoryLabel(cat.slug)}
                      </p>
                      <p className="text-xs font-medium text-slate-500">
                        {cat.count}{" "}
                        {cat.count === 1 ? "produto" : "produtos"}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-brand-600"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            As categorias aparecerão automaticamente assim que os primeiros
            produtos forem importados no Supabase.
          </div>
        )}
      </section>

      {/* Lista de Produtos (posição padrão quando não há busca ativa) */}
      {!searchTerm ? productsSection : null}

      {/* Comparações Recentes */}
      {recentComparisons.length > 0 ? (
        <section aria-labelledby="comparacoes-recentes-heading">
          <div className="mb-6 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-600">
              <Scale className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="comparacoes-recentes-heading"
                className="text-2xl font-extrabold text-slate-900"
              >
                Comparações prontas para decidir
              </h2>
              <p className="text-sm text-slate-500">
                Duelos diretos já montados por perfil de uso.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentComparisons.map((comp) => (
              <Link
                key={comp.id}
                href={`/comparar/${comp.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover"
              >
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-bold text-brand-700">
                    {formatCategoryLabel(comp.product_a.category)}
                  </span>
                  <h3 className="mt-3 text-base font-bold leading-snug text-slate-900">
                    {comp.product_a.name}{" "}
                    <span className="mx-1 inline-block rounded-md bg-brand-600 px-1.5 py-0.5 text-[11px] font-extrabold uppercase text-white">
                      vs
                    </span>{" "}
                    {comp.product_b.name}
                  </h3>
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                    {comp.ai_verdict?.quick_decision}
                  </p>
                </div>

                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 transition-transform group-hover:translate-x-0.5">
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
