import type { MetadataRoute } from "next";
import { getAllSlugsForSitemap } from "@/lib/supabase/queries";
import { buildCanonicalUrl } from "@/lib/utils";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { products, comparisons, categories } = await getAllSlugsForSitemap();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: buildCanonicalUrl("/"),
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: buildCanonicalUrl("/sobre"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: buildCanonicalUrl("/contato"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: buildCanonicalUrl("/politica-de-privacidade"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: buildCanonicalUrl("/termos-de-uso"),
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = categories.map((category) => ({
    url: buildCanonicalUrl(`/categoria/${category}`),
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.8,
  }));

  const productRoutes: MetadataRoute.Sitemap = products.map((product) => ({
    url: buildCanonicalUrl(`/produto/${product.slug}`),
    lastModified: new Date(product.updated_at),
    changeFrequency: "weekly",
    priority: 0.9,
  }));

  const comparisonRoutes: MetadataRoute.Sitemap = comparisons.map(
    (comparison) => ({
      url: buildCanonicalUrl(`/comparar/${comparison.slug}`),
      lastModified: new Date(comparison.created_at),
      changeFrequency: "weekly",
      priority: 0.85,
    })
  );

  return [
    ...staticRoutes,
    ...categoryRoutes,
    ...productRoutes,
    ...comparisonRoutes,
  ];
}
