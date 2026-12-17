import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getCategoryTheme } from "@/components/CategoryIcon";
import { ProductVisual } from "@/components/ProductVisual";
import { formatCategoryLabel } from "@/lib/utils";
import type { Product } from "@/types/database";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const theme = getCategoryTheme(product.category);
  const quickSpecs = (product.ai_profile?.translated_specs ?? []).slice(0, 2);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover">
      <Link
        href={`/produto/${product.slug}`}
        className="block aspect-[16/10] w-full overflow-hidden"
      >
        <ProductVisual product={product} size="md" className="h-full" />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <Link
            href={`/categoria/${product.category}`}
            className={`rounded-full px-2.5 py-0.5 font-semibold transition-opacity hover:opacity-80 ${theme.badgeBg} ${theme.badgeText}`}
          >
            {formatCategoryLabel(product.category)}
          </Link>
          <span className="font-medium text-slate-400">{product.brand}</span>
        </div>

        <h3 className="mt-3 text-base font-bold leading-snug text-slate-900 transition-colors group-hover:text-brand-600">
          <Link href={`/produto/${product.slug}`}>{product.name}</Link>
        </h3>

        <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-slate-600">
          {product.ai_profile?.one_liner ||
            "Veja a ficha técnica traduzida e descubra se este produto faz sentido para você."}
        </p>

        {quickSpecs.length > 0 ? (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {quickSpecs.map((spec, idx) => (
              <span
                key={idx}
                className="max-w-full truncate rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              >
                {spec.label}
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              product.in_stock ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                product.in_stock ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {product.in_stock ? "Disponível" : "Estoque limitado"}
          </span>

          <Link
            href={`/produto/${product.slug}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 transition-transform group-hover:translate-x-0.5 hover:text-brand-700"
          >
            <span>Ver análise</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
