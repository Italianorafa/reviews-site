"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Sparkles } from "lucide-react";
import { buildComparisonSlug, formatCategoryLabel } from "@/lib/utils";

export interface CompareOption {
  slug: string;
  name: string;
  brand: string;
  category: string;
}

interface CompareSelectorProps {
  products: CompareOption[];
  defaultSlugA?: string;
  title?: string;
}

export function CompareSelector({
  products,
  defaultSlugA = "",
  title = "Compare dois produtos lado a lado",
}: CompareSelectorProps) {
  const router = useRouter();
  const [slugA, setSlugA] = useState<string>(defaultSlugA);
  const [slugB, setSlugB] = useState<string>("");
  const [error, setError] = useState<string>("");

  const groupedProducts = useMemo(() => {
    const groups = new Map<string, CompareOption[]>();
    for (const item of products) {
      const cat = item.category || "tecnologia";
      const list = groups.get(cat) ?? [];
      list.push(item);
      groups.set(cat, list);
    }
    return Array.from(groups.entries()).sort(([catA], [catB]) =>
      formatCategoryLabel(catA).localeCompare(formatCategoryLabel(catB), "pt-BR")
    );
  }, [products]);

  const useOptGroups = groupedProducts.length > 1;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!slugA || !slugB) {
      setError("Selecione dois produtos para iniciar a comparação.");
      return;
    }

    if (slugA === slugB) {
      setError("Escolha dois produtos diferentes para comparar.");
      return;
    }

    const canonicalSlug = buildComparisonSlug(slugA, slugB);
    router.push(`/comparar/${canonicalSlug}`);
  };

  if (products.length < 2) {
    return (
      <section
        id="comparar"
        className="rounded-3xl border border-slate-200 bg-slate-50 p-6 text-center"
      >
        <h2 className="text-lg font-bold text-slate-900">{title}</h2>
        <p className="mt-2 text-sm text-slate-600">
          Cadastre pelo menos dois produtos via{" "}
          <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs">
            npm run ingest
          </code>{" "}
          para habilitar o comparador inteligente.
        </p>
      </section>
    );
  }

  return (
    <section
      id="comparar"
      data-compare-surface="true"
      className="relative overflow-hidden rounded-3xl border border-brand-200/80 bg-gradient-to-br from-white via-white to-brand-50/60 p-6 shadow-card sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm">
            <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 sm:text-xl">
              {title}
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Veredito instantâneo por perfil de uso — sem notas arbitrárias.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/60">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{products.length} produtos prontos</span>
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6 grid gap-3.5 md:grid-cols-[1fr_auto_1fr_auto] md:items-end"
      >
        <div>
          <label
            htmlFor="compare-product-a"
            className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-brand-700"
          >
            Opção A
          </label>
          <select
            id="compare-product-a"
            value={slugA}
            onChange={(e) => {
              setSlugA(e.target.value);
              setError("");
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 shadow-sm transition-colors focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
          >
            <option value="">Escolha o primeiro produto...</option>
            {useOptGroups
              ? groupedProducts.map(([categorySlug, items]) => (
                  <optgroup
                    key={categorySlug}
                    label={formatCategoryLabel(categorySlug)}
                  >
                    {items.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                ))
              : products.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
          </select>
        </div>

        <div className="flex items-center justify-center md:pb-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-violet-600 text-xs font-extrabold text-white shadow-sm">
            VS
          </span>
        </div>

        <div>
          <label
            htmlFor="compare-product-b"
            className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-violet-700"
          >
            Opção B
          </label>
          <select
            id="compare-product-b"
            value={slugB}
            onChange={(e) => {
              setSlugB(e.target.value);
              setError("");
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 shadow-sm transition-colors focus:border-violet-500 focus:outline-none focus:ring-4 focus:ring-violet-500/15"
          >
            <option value="">Escolha o segundo produto...</option>
            {useOptGroups
              ? groupedProducts.map(([categorySlug, items]) => {
                  const available = items.filter((p) => p.slug !== slugA);
                  if (available.length === 0) return null;
                  return (
                    <optgroup
                      key={categorySlug}
                      label={formatCategoryLabel(categorySlug)}
                    >
                      {available.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          {p.name}
                        </option>
                      ))}
                    </optgroup>
                  );
                })
              : products
                  .filter((p) => p.slug !== slugA)
                  .map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
          </select>
        </div>

        <button
          type="submit"
          className="inline-flex h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-sm font-bold text-white shadow-sm transition-all hover:bg-brand-700 active:scale-[0.99]"
        >
          <span>Comparar</span>
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-rose-600">
          {error}
        </p>
      ) : null}
    </section>
  );
}
