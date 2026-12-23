import { getCategoryTheme } from "@/components/CategoryIcon";
import { ProductImageWithFallback } from "@/components/ProductImageWithFallback";
import { formatCategoryLabel } from "@/lib/utils";
import type { Product } from "@/types/database";

interface ProductVisualProps {
  product: Product;
  size?: "sm" | "md" | "lg";
  priority?: boolean;
  className?: string;
}

export function formatProductRefPrice(product: Product): string | null {
  const rawPrice = product.specs_raw?.price;
  if (
    typeof rawPrice !== "number" ||
    !Number.isFinite(rawPrice) ||
    rawPrice <= 0
  ) {
    return null;
  }
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(rawPrice);
}

/**
 * Renderiza a foto oficial do produto (com fallback automático anti-link-quebrado)
 * ou um visual editorial com gradiente, ícone da categoria, marca e preço estimado.
 */
export function ProductVisual({
  product,
  size = "md",
  priority = false,
  className = "",
}: ProductVisualProps) {
  const theme = getCategoryTheme(product.category);
  const Icon = theme.icon;
  const priceLabel = formatProductRefPrice(product);
  const topSpec = product.ai_profile?.translated_specs?.[0]?.label;

  const iconSizes = {
    sm: "h-10 w-10",
    md: "h-12 w-12",
    lg: "h-20 w-20",
  };

  const orbSizes = {
    sm: "h-16 w-16",
    md: "h-20 w-20",
    lg: "h-32 w-32",
  };

  const editorialFallback = (
    <div
      data-editorial-visual="true"
      className={`relative flex w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br ${theme.gradient} p-5 ${className}`}
    >
      <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-60" />

      <span className="absolute left-3.5 top-3.5 rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 shadow-sm backdrop-blur">
        {product.brand}
      </span>

      {priceLabel ? (
        <span className="absolute right-3.5 top-3.5 rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
          ~{priceLabel}
        </span>
      ) : null}

      <div
        className={`relative z-10 flex ${orbSizes[size]} items-center justify-center rounded-3xl bg-white/90 shadow-md ring-1 ${theme.ringColor} transition-transform duration-300 group-hover:scale-105`}
      >
        <Icon
          className={`${iconSizes[size]} ${theme.iconColor}`}
          aria-hidden="true"
        />
      </div>

      <div className="relative z-10 mt-3.5 max-w-[90%] truncate rounded-full bg-white/80 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur">
        {topSpec || formatCategoryLabel(product.category)}
      </div>
    </div>
  );

  if (product.image_url) {
    return (
      <ProductImageWithFallback
        src={product.image_url}
        alt={product.name}
        priority={priority}
        priceLabel={priceLabel}
        className={className}
        fallback={editorialFallback}
      />
    );
  }

  return editorialFallback;
}
