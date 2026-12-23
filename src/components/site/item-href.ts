import type { EventSource } from "@/lib/constants";

export const storeHref = (slug: string, from: EventSource, hash?: string) =>
  `/loja/${slug}?from=${from}${hash ? `#${hash}` : ""}`;

/** Item achado na busca: produto abre no cardápio; veículo abre a ficha dele */
export const itemHref = (slug: string, from: EventSource, item: { id: string; vehicle?: true }) =>
  item.vehicle ? `/loja/${slug}?from=${from}&veiculo=${encodeURIComponent(item.id)}` : storeHref(slug, from, `p-${item.id}`);
