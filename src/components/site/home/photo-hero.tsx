import { StoreLogo } from "@/components/brand/store-visuals";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { Emoji } from "@/components/brand/emoji";
import { money } from "@/lib/format";
import { photoName } from "@/lib/home-shelves";
import type { PhotoTile } from "@/lib/queries/public";
import { productEmoji } from "@/lib/visuals";
import { closedByHours, unknownHours } from "@/lib/hours";
import type { PromoBannerData } from "../promo-banner";
import { storeHref } from "../item-href";

/** Foto grande do topo: o produto enche o cartão e a plaquinha de vidro diz o que é, quanto custa e se dá para pedir agora */
export type HeroPhoto = {
  imageUrl: string;
  name: string;
  price: string;
  /** "Aberta agora", "Abre amanhã, 18:00" ou o nome da loja (sem horário informado) */
  when: string;
  emoji: string;
  store: { name: string; logoUrl: string | null; brandColor: string };
};

export function photoToBanner(p: PhotoTile): PromoBannerData {
  const { title, unit } = photoName(p);
  const cents = p.promoPrice ?? p.price;
  const value = money(cents) + (unit ? ` ${unit}` : "");
  // na plaquinha não cabe a faixa inteira: diz a partir de quanto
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
      price: p.priceType === "QUOTE" ? "Sob orçamento" : cents === 0 ? "Grátis" : from ? `desde ${value}` : value,
      when,
      emoji: productEmoji(p, p.store.category),
      store: { name: p.store.name, logoUrl: p.store.logoUrl, brandColor: p.store.brandColor },
    },
  };
}

export function PhotoHeroArt({ photo: p, priority, single }: { photo: HeroPhoto; priority?: boolean; single?: boolean }) {
  return (
    <span className="absolute inset-0 block bg-sunken">
      <UploadedImage
        src={p.imageUrl}
        alt=""
        sizes={single ? "(min-width: 1200px) 1200px, 100vw" : "(min-width: 1024px) 580px, (min-width: 640px) 64vw, 90vw"}
        priority={priority}
        className="scale-[1.06] object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.09] motion-reduce:transition-none"
        fallback={
          <span aria-hidden className="absolute inset-x-0 bottom-[72px] top-0 grid place-items-center text-[110px] leading-none">
            <Emoji char={p.emoji} />
          </span>
        }
      />
      <span className="absolute inset-x-2 bottom-2 flex h-[50px] items-center gap-2 rounded-[17px] bg-card/90 px-2 backdrop-blur-xl sm:inset-x-3.5 sm:bottom-3.5 sm:h-[68px] sm:rounded-[24px] sm:px-3.5">
        <StoreLogo name={p.store.name} logoUrl={p.store.logoUrl} color={p.store.brandColor} size={40} className="max-sm:size-[34px]! max-sm:text-[12px]!" />
        <span className="grid min-w-0 flex-1 leading-[1.3]">
          <b className="truncate text-[13.5px] font-semibold tracking-[-0.025em] text-ink sm:text-[16px]">{p.name}</b>
          <span className="truncate text-[11.5px] text-fg-2 sm:text-[13.5px]">
            <b className="font-bold text-ink">{p.price}</b> · {p.when}
          </span>
        </span>
        <span aria-hidden className="grid h-[30px] shrink-0 place-items-center rounded-full bg-ink px-3.5 text-[12px] font-semibold text-on-ink sm:h-[38px] sm:px-[17px] sm:text-[13.5px] max-[359px]:hidden">
          Ver
        </span>
      </span>
    </span>
  );
}
