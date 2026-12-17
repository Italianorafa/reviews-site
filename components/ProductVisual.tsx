import Image from "next/image";
import { getCategoryTheme } from "@/components/CategoryIcon";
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
  if (typeof rawPrice !== "number" || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return null;
  }
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(rawPrice);
}

/**
 * Renderiza a foto oficial do produto quando disponível ou um visual editorial
 * elegante com gradiente, ícone da categoria, marca e destaque técnico quando
 * ainda não há imagem cadastrada.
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

  if (product.image_url) {
    return (
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 to-slate-100/80 ${className}`}
      >
        <Image
          src={product.image_url}
          alt={product.name}
          fill
          priority={priority}
          sizes={
            size === "lg"
              ? "(max-width: 768px) 100vw, 360px"
              : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          }
          className="object-contain p-5 transition-transform duration-300 group-hover:scale-105"
        />
        {priceLabel ? (
          <span className="absolute bottom-3 right-3 rounded-full border border-slate-200/80 bg-white/95 px-2.5 py-1 text-xs font-bold text-slate-800 shadow-sm backdrop-blur">
            ~{priceLabel}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={`relative flex w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br ${theme.gradient} p-5 ${className}`}
    >
      {/* Padrão sutil decorativo */}
      <div className="bg-grid-pattern pointer-events-none absolute inset-0 opacity-60" />

      {/* Marca no canto superior esquerdo */}
      <span className="absolute left-3.5 top-3.5 rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 shadow-sm backdrop-blur">
        {product.brand}
      </span>

      {/* Preço estimado no canto superior direito */}
      {priceLabel ? (
        <span className="absolute right-3.5 top-3.5 rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
          ~{priceLabel}
        </span>
      ) : null}

      {/* Ícone central da categoria em pedestal */}
      <div
        className={`relative z-10 flex ${orbSizes[size]} items-center justify-center rounded-3xl bg-white/90 shadow-md ring-1 ${theme.ringColor} transition-transform duration-300 group-hover:scale-105`}
      >
        <Icon className={`${iconSizes[size]} ${theme.iconColor}`} aria-hidden="true" />
      </div>

      {/* Destaque principal ou nome da categoria na base */}
      <div className="relative z-10 mt-3.5 max-w-[90%] truncate rounded-full bg-white/80 px-3 py-1 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur">
        {topSpec || formatCategoryLabel(product.category)}
      </div>
    </div>
  );
}
