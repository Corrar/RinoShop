import { photoName } from "@/lib/home-shelves";
import type { PhotoTile } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import type { PromoBannerData } from "../promo-banner";
import { storeHref } from "../item-href";

/** Foto grande do topo (desenho em cover-art): só o que é e de quem; preço e horário ficam na loja */
export type HeroPhoto = {
  imageUrl: string;
  name: string;
  emoji: string;
  store: { name: string; logoUrl: string | null; brandColor: string };
};

export function photoToBanner(p: PhotoTile): PromoBannerData {
  const { title } = photoName(p);
  return {
    id: `foto-${p.id}`,
    href: storeHref(p.store.slug, "HOME", `p-${p.id}`),
    title: `${title}, ${p.store.name}`,
    bg: p.store.brandColor,
    emoji: "",
    cta: "Vem conferir",
    photo: {
      imageUrl: p.imageUrl!,
      name: title,
      emoji: productEmoji(p, p.store.category),
      store: { name: p.store.name, logoUrl: p.store.logoUrl, brandColor: p.store.brandColor },
    },
  };
}
