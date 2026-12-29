import type { MetadataRoute } from "next";
import { visibleStoreWhere } from "@/lib/billing";
import { listingStoreWhere } from "@/lib/city";
import { network } from "@/lib/courier/gate";
import { db } from "@/lib/db";
import { DEFAULT_CITY } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const fixed: MetadataRoute.Sitemap = [
    { url: base, changeFrequency: "daily", priority: 1 },
    { url: `${base}/buscar`, changeFrequency: "daily", priority: 0.6 },
    { url: `${base}/cupons`, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/cadastro/empresa`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/baixar`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/ajuda`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/termos`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/privacidade`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/excluir-conta`, changeFrequency: "yearly", priority: 0.2 },
  ];
  try {
    // robôs não têm o cookie da cidade: a página da categoria mostra a cidade padrão para eles.
    // Categoria só com lojas de outra cidade sairia vazia; essas lojas entram pelo link /loja/...
    const [where, listed] = await Promise.all([visibleStoreWhere(), listingStoreWhere(DEFAULT_CITY)]);
    const [stores, categories, courier] = await Promise.all([
      db.store.findMany({ where: { AND: [where, { isTest: false }] }, select: { slug: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 5000 }),
      db.category.findMany({
        where: { active: true, OR: [{ stores: { some: listed } }, { extraStores: { some: listed } }] },
        select: { slug: true },
      }),
      network(),
    ]);
    return [
      ...fixed,
      // rede de motoboys desligada: a página não existe
      ...(courier.mode === "OFF" ? [] : [{ url: `${base}/motoboys`, changeFrequency: "monthly" as const, priority: 0.5 }]),
      ...categories.map((c) => ({ url: `${base}/categoria/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
      ...stores.map((s) => ({ url: `${base}/loja/${s.slug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.8 })),
    ];
  } catch {
    // banco fora do ar: ainda assim entrega as páginas fixas
    return fixed;
  }
}
