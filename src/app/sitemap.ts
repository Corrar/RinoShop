import type { MetadataRoute } from "next";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const fixed: MetadataRoute.Sitemap = [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/buscar`, changeFrequency: "daily", priority: 0.6 },
    { url: `${base}/cupons`, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/baixar`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/termos`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/privacidade`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/excluir-conta`, changeFrequency: "yearly", priority: 0.2 },
  ];
  try {
    const where = await visibleStoreWhere();
    const [stores, categories] = await Promise.all([
      db.store.findMany({ where, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 5000 }),
      db.category.findMany({ where: { stores: { some: where } }, select: { slug: true } }),
    ]);
    return [
      ...fixed,
      ...categories.map((c) => ({ url: `${base}/categoria/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...stores.map((s) => ({ url: `${base}/loja/${s.slug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.8 })),
    ];
  } catch {
    // banco fora do ar: ainda assim entrega as páginas fixas
    return fixed;
  }
}
