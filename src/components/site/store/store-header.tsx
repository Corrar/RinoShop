import Link from "next/link";
import { BadgeCheck, Star } from "lucide-react";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { ratingText } from "@/components/site/bits";
import { StoreActions } from "@/components/site/store-actions";
import { EmojiArt } from "@/components/brand/illustration";
import type { EventSource } from "@/lib/constants";
import { CoverControls, InfoPills } from "./header-controls";
import type { StoreContacts } from "./types";

/** Cabeçalho estilo iFood: capa ilustrada, logo sobreposto, nome, nota e pílulas de status */
export function StoreHeader({
  store,
  emoji,
  extraEmojis = [],
  favorite,
  source,
  contacts,
}: {
  store: {
    id: string;
    name: string;
    tagline: string;
    logoUrl: string | null;
    coverUrl: string | null;
    brandColor: string;
    verified: boolean;
    ratingAvg: number;
    ratingCount: number;
    neighborhood: string;
    priceLevel: number;
    category: { slug: string; name: string; color: string };
  };
  emoji: string;
  /** ilustrações extras (do cardápio) para compor a capa em telas largas */
  extraEmojis?: string[];
  favorite: boolean;
  source: EventSource;
  contacts: StoreContacts;
}) {
  return (
    <div>
      <StoreCover
        coverUrl={store.coverUrl}
        color={store.brandColor}
        emoji={emoji}
        className="-mx-4 h-[188px] sm:mx-0 sm:h-[230px] sm:rounded-[30px] lg:h-[250px]"
      >
        {!store.coverUrl && extraEmojis[0] && (
          <EmojiArt
            emoji={extraEmojis[0]}
            className="absolute bottom-[-4%] right-[19%] hidden rotate-[14deg] sm:block"
            style={{ fontSize: "min(92px, 46cqh)" }}
          />
        )}
        {!store.coverUrl && extraEmojis[1] && (
          <EmojiArt
            emoji={extraEmojis[1]}
            className="absolute right-[29%] top-[16%] hidden -rotate-[16deg] opacity-90 blur-[.3px] lg:block"
            style={{ fontSize: "min(60px, 30cqh)" }}
          />
        )}
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/35 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/40 to-transparent" />
        <CoverControls favorite={favorite} />
      </StoreCover>

      <div className="relative -mt-11 sm:-mt-14 sm:px-7">
        <div className="flex items-end justify-between gap-4">
          <StoreLogo
            name={store.name}
            logoUrl={store.logoUrl}
            color={store.brandColor}
            size={104}
            className="ring-[5px] ring-bg max-sm:!size-[86px] max-sm:!rounded-[26px] max-sm:!text-[30px]"
          />
          <div className="hidden pb-1 lg:block">
            <StoreActions
              storeId={store.id}
              source={source}
              whatsapp={contacts.whatsapp}
              phone={contacts.phone}
              maps={contacts.maps}
              instagram={contacts.instagram}
              className="justify-end"
            />
          </div>
        </div>

        <div className="mt-3.5 animate-fade-up [animation-duration:.5s]">
          <h1 className="flex flex-wrap items-center gap-x-2 font-display text-[30px] font-bold leading-[1] tracking-[-0.05em] sm:text-[46px]">
            {store.name}
            {store.verified && (
              <span title="Loja verificada pelo RinoShop" className="inline-flex">
                <BadgeCheck className="size-6 text-sky sm:size-8" aria-label="Loja verificada" />
              </span>
            )}
          </h1>
          {store.tagline && <p className="mt-1.5 text-[14.5px] text-fg-2 sm:text-[16.5px]">{store.tagline}</p>}

          <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13.5px] text-fg-2">
            <a href="#avaliacoes" className="inline-flex items-center gap-1 hover:text-fg">
              <Star className="size-4 fill-amber text-amber" />
              {store.ratingCount ? (
                <>
                  <b className="font-semibold text-amber">{ratingText(store.ratingAvg)}</b>
                  <span className="text-fg-3">({store.ratingCount})</span>
                </>
              ) : (
                <span className="text-fg-3">Novo por aqui</span>
              )}
            </a>
            <Dot />
            <Link href={`/categoria/${store.category.slug}?from=CATEGORY`} className="hover:text-fg">
              {store.category.name}
            </Link>
            <Dot />
            <span>{store.neighborhood}</span>
            <Dot />
            <span title="Faixa de preço" className="font-mono text-[12.5px] tracking-wider">
              {"$".repeat(store.priceLevel)}
              <span className="text-fg-3/60">{"$".repeat(Math.max(0, 4 - store.priceLevel))}</span>
            </span>
          </p>

          <InfoPills className="mt-4" />

          <div className="lg:hidden">
            <StoreActions
              storeId={store.id}
              source={source}
              whatsapp={contacts.whatsapp}
              phone={contacts.phone}
              maps={contacts.maps}
              instagram={contacts.instagram}
              layout="scroll"
              className="-mx-4 mt-3 px-4 sm:mx-0 sm:px-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Dot() {
  return (
    <span aria-hidden className="text-fg-3">
      ·
    </span>
  );
}
