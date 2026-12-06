/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Dot, Rating } from "@/components/site/bits";
import { promoBg } from "@/components/site/promo-banner";
import { VerifiedMark } from "@/components/site/store-card";
import { StoreActions } from "@/components/site/store-actions";
import type { EventSource } from "@/lib/constants";
import { CoverControls, InfoPills } from "./header-controls";
import type { StoreContacts } from "./types";
import { Emoji } from "@/components/brand/emoji";

/** Cabeçalho estilo iFood: capa, logo redondo sobreposto, nome, "★ 4,8 • Lanches • bairro" e linhas de informação */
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
  const bg = promoBg(store.brandColor);
  return (
    <div>
      {/* capa: foto da loja ou fundo da marca com a ilustração num "prato" branco */}
      <div
        className="relative -mx-4 h-[148px] overflow-hidden sm:-mx-6 sm:h-[200px] md:mx-0 md:mt-5 md:rounded-[12px] lg:h-[220px]"
        style={store.coverUrl ? undefined : { background: bg }}
      >
        {store.coverUrl ? (
          <img src={store.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <>
            <span
              aria-hidden
              className="absolute inset-0"
              style={{ background: "radial-gradient(70% 120% at 80% 50%, rgb(255 255 255 / .22), transparent 70%)" }}
            />
            <span
              aria-hidden
              className="absolute right-[8%] top-[40%] aspect-square h-[130%] rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10),0_14px_30px_-12px_rgb(0_0_0/.45)] sm:right-[14%] sm:top-[34%]"
            />
            <span
              aria-hidden
              className="absolute right-[22%] top-[44%] rotate-[-8deg] select-none text-[76px] leading-none drop-shadow-[0_10px_12px_rgb(0_0_0/.25)] sm:right-[calc(14%+62px)] sm:top-[40%] sm:text-[104px]"
            >
              <Emoji char={emoji} />
            </span>
            {extraEmojis[0] && (
              <span
                aria-hidden
                className="absolute bottom-3 left-[38%] hidden rotate-[14deg] select-none text-[64px] leading-none drop-shadow-[0_8px_10px_rgb(0_0_0/.25)] md:block"
              >
                {extraEmojis[0]}
              </span>
            )}
            {extraEmojis[1] && (
              <span
                aria-hidden
                className="absolute left-[56%] top-5 hidden -rotate-[16deg] select-none text-[44px] leading-none drop-shadow-[0_8px_10px_rgb(0_0_0/.25)] lg:block"
              >
                {extraEmojis[1]}
              </span>
            )}
          </>
        )}
        <CoverControls favorite={favorite} />
      </div>

      <div className="relative md:px-6">
        <div className="flex items-end justify-between gap-4">
          <StoreLogo
            name={store.name}
            logoUrl={store.logoUrl}
            color={store.brandColor}
            size={88}
            className="-mt-10 ring-4 ring-bg max-sm:!size-[72px] max-sm:!text-[26px] md:-mt-12"
          />
          <div className="hidden pt-3 lg:block">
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

        <div className="mt-2.5">
          <h1 className="flex flex-wrap items-center gap-x-1.5 text-[22px] font-semibold leading-tight text-ink sm:text-[28px]">
            {store.name}
            {store.verified && <VerifiedMark className="size-5 sm:size-6" />}
          </h1>

          <p className="mt-1 flex flex-wrap items-center gap-y-0.5 text-[14px] text-fg-2">
            <a href="#avaliacoes" className="inline-flex items-center gap-1 hover:underline">
              <Rating value={store.ratingAvg} count={store.ratingCount} />
              {store.ratingCount > 0 && <span className="text-fg-3">({store.ratingCount})</span>}
            </a>
            <Dot />
            <Link href={`/categoria/${store.category.slug}?from=CATEGORY`} className="hover:text-coral">
              {store.category.name}
            </Link>
            <Dot />
            <span>{store.neighborhood}</span>
            <Dot />
            <span title="Faixa de preço" className="tracking-wider">
              {"$".repeat(store.priceLevel)}
              <span className="text-fg-3/70">{"$".repeat(Math.max(0, 4 - store.priceLevel))}</span>
            </span>
          </p>
          {store.tagline && <p className="mt-1.5 text-[14px] text-fg-2">{store.tagline}</p>}

          <div className="mt-4 md:grid md:grid-cols-[minmax(0,460px)_1fr] md:items-start md:gap-6">
            <InfoPills />
            <div className="hidden md:flex md:justify-end lg:hidden">
              <Link href="#avaliacoes" className="inline-flex h-10 items-center gap-1 text-[14px] font-medium text-coral">
                Ver avaliações <ChevronRight className="size-4" />
              </Link>
            </div>
          </div>

          <div className="lg:hidden">
            <StoreActions
              storeId={store.id}
              source={source}
              whatsapp={contacts.whatsapp}
              phone={contacts.phone}
              maps={contacts.maps}
              instagram={contacts.instagram}
              layout="scroll"
              className="-mx-4 mt-3 px-4 sm:-mx-6 sm:px-6 md:mx-0 md:px-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
