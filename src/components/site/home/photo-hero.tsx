import { money } from "@/lib/format";
import { photoName } from "@/lib/home-shelves";
import type { PhotoTile } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { closedByHours, openNow, unknownHours } from "@/lib/hours";
import type { PromoBannerData } from "../promo-banner";
import { storeHref } from "../item-href";

/** Foto grande do topo (desenho em cover-art): o que é, quanto custa e se dá para pedir agora */
export type HeroPhoto = {
  imageUrl: string;
  name: string;
  price: string;
  /** "Aberta agora", "Abre amanhã, 18:00" ou o nome da loja (sem horário informado) */
  when: string;
  /** dá para pedir agora (loja aberta e produto no horário) */
  now: boolean;
  /** o preço sozinho, para o botão; `unit`: "meio cento", "o kg" */
  value: string;
  unit: string | null;
  /** o preço é o menor de vários */
  from: boolean;
  emoji: string;
  store: { name: string; logoUrl: string | null; brandColor: string };
};

export function photoToBanner(p: PhotoTile): PromoBannerData {
  const { title, unit } = photoName(p);
  const cents = p.promoPrice ?? p.price;
  const value = money(cents) + (unit ? ` ${unit}` : "");
  const single = p.priceType === "QUOTE" ? "Sob orçamento" : cents === 0 ? "Grátis" : null;
  // no botão não cabe a faixa inteira: diz a partir de quanto
  const from = p.priceType === "FROM" || (p.max ?? 0) > cents;
  const when =
    p.store.paused && !closedByHours(p.store)
      ? "Pedidos pausados"
      : p.store.open
        ? p.off
          ? p.off[0].toUpperCase() + p.off.slice(1)
          : "Aberta agora"
        : unknownHours(p.store)
          ? p.store.name
          : p.store.openLabel.replace(" às ", ", ");
  return {
    id: `foto-${p.id}`,
    href: storeHref(p.store.slug, "HOME", `p-${p.id}`),
    title: `${title}, ${p.store.name}`,
    bg: p.store.brandColor,
    emoji: "",
    photo: {
      imageUrl: p.imageUrl!,
      name: title,
      price: single ?? (from ? `desde ${value}` : value),
      value: single ?? money(cents),
      unit: single ? null : unit,
      when,
      now: openNow(p.store) && !p.off && p.priceType !== "QUOTE",
      from: from && !single,
      emoji: productEmoji(p, p.store.category),
      store: { name: p.store.name, logoUrl: p.store.logoUrl, brandColor: p.store.brandColor },
    },
  };
}
