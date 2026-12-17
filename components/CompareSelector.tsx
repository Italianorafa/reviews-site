"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "lucide-react";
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
        className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center"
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
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="mb-4 flex items-center gap-2">
        <ArrowLeftRight
          className="h-5 w-5 text-brand-600"
          aria-hidden="true"
        />
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">{title}</h2>
      </div>

      <p className="mb-5 text-sm text-slate-600">
        Sem notas confusas: nossa IA compara os dois modelos e mostra qual vence
        para cada tipo de uso.
      </p>

      <form
        onSubmit={handleSubmit}
        className="grid gap-3 md:grid-cols-[1fr_auto_1fr_auto] md:items-end"
      >
        <div>
          <label
            htmlFor="compare-product-a"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Produto 1
          </label>
          <select
            id="compare-product-a"
            value={slugA}
            onChange={(e) => {
              setSlugA(e.target.value);
              setError("");
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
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

        <div className="hidden pb-2.5 text-center text-xs font-bold uppercase text-slate-400 md:block">
          VS
        </div>

        <div>
          <label
            htmlFor="compare-product-b"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Produto 2
          </label>
          <select
            id="compare-product-b"
            value={slugB}
            onChange={(e) => {
              setSlugB(e.target.value);
              setError("");
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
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
          className="inline-flex h-[42px] items-center justify-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
        >
          Comparar agora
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
