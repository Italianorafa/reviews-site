import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";
import { formatCategoryLabel } from "@/lib/utils";
import type { Product } from "@/types/database";

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:border-brand-200 hover:shadow-md">
      <Link
        href={`/produto/${product.slug}`}
        className="relative flex aspect-[4/3] w-full items-center justify-center bg-slate-50 p-4"
      >
        {product.image_url ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-contain p-4 transition-transform duration-200 group-hover:scale-105"
          />
        ) : (
          <Package
            className="h-12 w-12 text-slate-300"
            aria-hidden="true"
          />
        )}
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <Link
            href={`/categoria/${product.category}`}
            className="rounded-full bg-brand-50 px-2.5 py-0.5 font-medium text-brand-700 hover:bg-brand-100"
          >
            {formatCategoryLabel(product.category)}
          </Link>
          <span className="font-medium text-slate-400">{product.brand}</span>
        </div>

        <h3 className="mt-3 text-base font-bold leading-snug text-slate-900 group-hover:text-brand-600">
          <Link href={`/produto/${product.slug}`}>{product.name}</Link>
        </h3>

        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-slate-600">
          {product.ai_profile?.one_liner ||
            "Veja a ficha técnica traduzida e descubra se este produto faz sentido para você."}
        </p>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <span
            className={`text-xs font-medium ${
              product.in_stock ? "text-emerald-700" : "text-amber-700"
            }`}
          >
            {product.in_stock ? "Disponível" : "Estoque limitado"}
          </span>

          <Link
            href={`/produto/${product.slug}`}
            className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700"
          >
            <span>Ver análise</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
