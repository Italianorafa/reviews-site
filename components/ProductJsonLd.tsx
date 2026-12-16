import { buildCanonicalUrl, formatCategoryLabel } from "@/lib/utils";
import type { Product } from "@/types/database";

interface ProductJsonLdProps {
  product: Product;
}

export function ProductJsonLd({ product }: ProductJsonLdProps) {
  const canonicalUrl = buildCanonicalUrl(`/produto/${product.slug}`);
  const rawPrice =
    typeof product.specs_raw?.price === "number"
      ? product.specs_raw.price
      : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description:
      product.ai_profile?.one_liner ||
      `Análise completa e ficha técnica traduzida do ${product.name}.`,
    image: product.image_url ? [product.image_url] : undefined,
    brand: {
      "@type": "Brand",
      name: product.brand,
    },
    category: formatCategoryLabel(product.category),
    url: canonicalUrl,
    offers: {
      "@type": "Offer",
      url: product.affiliate_url || canonicalUrl,
      priceCurrency:
        typeof product.specs_raw?.currency_id === "string"
          ? product.specs_raw.currency_id
          : "BRL",
      ...(rawPrice ? { price: rawPrice.toFixed(2) } : {}),
      availability: product.in_stock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
