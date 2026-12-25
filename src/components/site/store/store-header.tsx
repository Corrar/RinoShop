/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PilotBadge } from "@/components/pilot/pilot";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Dot, Rating } from "@/components/site/bits";
import { promoBg } from "@/components/site/promo-banner";
import { StoreActions } from "@/components/site/store-actions";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { ClosedNotice, CoverControls, InfoPills, InfoTitle } from "./header-controls";
import type { StoreContacts } from "./types";
import { Emoji } from "@/components/brand/emoji";

/**
 * Cabeçalho estilo iFood: capa com botões escuros (voltar, favoritar, compartilhar), logo redondo
 * sobreposto, nome, "★ 4,8 • Lanches • bairro" e linhas de informação. No celular, o logo fica
 * centralizado sobre um cartão branco que reúne nome, nota e entrega.
 */
export function StoreHeader({
  store,
  emoji,
  extraEmojis = [],
  favorite,
  source,
  contacts,
  quoteRequest,
}: {
  store: {
    id: string;
    name: string;
    tagline: string;
    logoUrl: string | null;
    coverUrl: string | null;
    brandColor: string;
    verified: boolean;
    /** vaga do projeto piloto (1 a 10) */
    pilotNumber?: number | null;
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
  /** mostra "Pedir orçamento" antes dos contatos */
  quoteRequest: boolean;
}) {
  const bg = promoBg(store.brandColor);
  // links da linha de apoio no celular: o toque cresce para baixo, sem invadir o nome
  const metaTap = "relative before:absolute before:inset-x-0 before:-bottom-5 before:-top-1 before:content-[''] sm:before:hidden";
  return (
    <div>
      {/* capa: foto da loja ou composição 3D (ilustração principal + itens do cardápio) sobre a cor da marca */}
      <div
        className="relative -mx-4 h-[calc(140px+env(safe-area-inset-top))] overflow-hidden sm:-mx-6 sm:h-[calc(210px+env(safe-area-inset-top))] md:mx-0 md:mt-5 md:h-[210px] md:rounded-[16px] lg:h-[240px]"
        style={
          store.coverUrl
            ? undefined
            : store.logoUrl
              ? // fundo claro na cor da marca: aparece se o logo não carregar
                { background: `color-mix(in srgb, ${bg} 30%, #fff)` }
              : { background: `linear-gradient(135deg, ${bg} 0%, color-mix(in srgb, ${bg} 72%, #000) 100%)` }
        }
      >
        {store.coverUrl ? (
          <>
            <img src={store.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
            <span aria-hidden className="absolute inset-x-0 top-0 h-[calc(80px+env(safe-area-inset-top))] bg-gradient-to-b from-black/35 to-transparent" />
          </>
        ) : store.logoUrl ? (
          // sem foto de capa: o próprio logo, ampliado e desfocado, vira a capa
          <>
            <img src={store.logoUrl} alt="" aria-hidden className="absolute inset-0 size-full scale-[1.6] object-cover opacity-80 blur-[22px] saturate-150" />
            <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-white/0 via-white/10 to-white/40" />
          </>
        ) : (
          <>
            <span
              aria-hidden
              className="absolute inset-0 opacity-60"
              style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .16) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
            />
            <span
              aria-hidden
              className="absolute inset-0"
              style={{ background: "radial-gradient(55% 90% at 78% 55%, rgb(255 255 255 / .30), transparent 70%)" }}
            />
            <span
              aria-hidden
              className="absolute right-[9%] top-[40%] -translate-y-1/2 rotate-[-8deg] select-none text-[80px] leading-none drop-shadow-[0_16px_18px_rgb(0_0_0/.32)] sm:right-[12%] sm:top-1/2 sm:text-[136px] lg:text-[156px]"
            >
              <Emoji char={emoji} />
            </span>
            {extraEmojis[0] && (
              <span
                aria-hidden
                className="absolute bottom-[34px] right-[42%] rotate-[14deg] select-none text-[44px] leading-none drop-shadow-[0_10px_12px_rgb(0_0_0/.28)] sm:bottom-4 sm:right-[calc(12%+140px)] sm:text-[64px] lg:right-[calc(12%+164px)]"
              >
                <Emoji char={extraEmojis[0]} />
              </span>
            )}
            {extraEmojis[1] && (
              <span
                aria-hidden
                className="absolute right-[46%] top-[14%] -rotate-[16deg] select-none text-[32px] leading-none opacity-95 drop-shadow-[0_8px_10px_rgb(0_0_0/.25)] sm:right-[calc(12%+168px)] sm:top-[16%] sm:text-[50px] lg:right-[calc(12%+200px)]"
              >
                <Emoji char={extraEmojis[1]} />
              </span>
            )}
          </>
        )}
        <CoverControls favorite={favorite} />
      </div>

      {/* flow-root: a margem negativa do logo não "vaza" para este bloco (sem isso o
          bloco inteiro subia e cobria o pé da capa, e o logo parecia encostado nela).
          Celular: cartão branco por cima do pé da capa, com o logo à esquerda na borda. */}
      <div className="relative -mt-11 flow-root sm:-mt-[58px] md:-mx-0 md:mt-0 md:px-6">
        <div className="rounded-[20px] bg-card px-3.5 pb-1 shadow-[0_10px_30px_-14px_rgb(30_28_24/.28)] ring-1 ring-black/[.06] sm:rounded-[28px] sm:px-4 md:rounded-none md:bg-transparent md:p-0 md:shadow-none md:ring-0">
        <div className="flex">
          <StoreLogo
            name={store.name}
            logoUrl={store.logoUrl}
            color={store.brandColor}
            size={88}
            className="relative -mt-8 shadow-[0_6px_18px_-6px_rgb(30_28_24/.3)] ring-[3px] ring-card max-sm:!size-16 max-sm:!text-[23px] sm:-mt-11 sm:ring-4 sm:max-md:!size-[80px] sm:max-md:!text-[28px] md:ring-bg"
          />
        </div>

        <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)] xl:items-start xl:gap-10">
          <div className="min-w-0">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <InfoTitle name={store.name} verified={store.verified} />
              </div>
              {/* o nome abre as informações da loja: a seta mostra isso no celular */}
              <ChevronRight aria-hidden className="mt-[9px] size-[18px] shrink-0 text-fg-3 sm:mt-[18px] sm:size-5 md:hidden" />
            </div>

            {/* uma linha só: nota • categoria • bairro • faixa de preço */}
            <p className="mt-1 flex flex-wrap items-center gap-y-0.5 text-[12.5px] text-fg-2 sm:mt-1.5 sm:text-[14px]">
              {store.ratingCount > 0 ? (
                <a href="#avaliacoes" className={cn("inline-flex items-center gap-1 font-medium text-ink hover:underline", metaTap)}>
                  <Rating value={store.ratingAvg} count={store.ratingCount} />
                  <span className="font-normal text-fg-2">({store.ratingCount})</span>
                </a>
              ) : (
                <Rating value={0} count={0} />
              )}
              {/* o "•" anda junto com o item seguinte: nunca sobra no fim da linha */}
              <span className="inline-flex items-center">
                <Dot />
                <Link href={`/categoria/${store.category.slug}?from=CATEGORY`} className={cn("hover:text-coral", metaTap)}>
                  {store.category.name}
                </Link>
              </span>
              <span className="inline-flex items-center">
                <Dot />
                {store.neighborhood}
              </span>
              {store.priceLevel > 0 && (
                <span className="inline-flex items-center">
                  <Dot />
                  <span title="Faixa de preço" className="tracking-wider">
                    {"$".repeat(store.priceLevel)}
                    <span className="text-fg-3/70">{"$".repeat(Math.max(0, 4 - store.priceLevel))}</span>
                  </span>
                </span>
              )}
            </p>
            {store.pilotNumber ? <PilotBadge number={store.pilotNumber} soft className="mt-2 sm:mt-2.5" /> : null}
            {store.tagline && <p className="mt-1.5 text-[13px] leading-snug text-fg-2 sm:text-[14px] sm:leading-normal">{store.tagline}</p>}

            <div className="mt-5 hidden xl:block">
              <StoreActions
                storeId={store.id}
                source={source}
                whatsapp={contacts.whatsapp}
                phone={contacts.phone}
                maps={contacts.maps}
                socials={contacts.socials}
                quote={quoteRequest}
              />
            </div>
          </div>

          <div className="mt-3 sm:mt-4 xl:mt-3">
            <ClosedNotice className="mb-2.5 sm:mb-3" />
            <InfoPills flat />
          </div>
        </div>
        </div>

        <div className="xl:hidden">
          <StoreActions
            storeId={store.id}
            source={source}
            whatsapp={contacts.whatsapp}
            phone={contacts.phone}
            maps={contacts.maps}
            socials={contacts.socials}
            quote={quoteRequest}
            layout="scroll"
            className="-mx-4 -mb-1 mt-2 px-4 py-1 sm:-mx-6 sm:mb-0 sm:mt-3 sm:px-6 sm:py-0"
          />
        </div>
      </div>
    </div>
  );
}
