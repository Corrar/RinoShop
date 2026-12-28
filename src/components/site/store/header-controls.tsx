"use client";

import { canSchedule } from "@/lib/scheduled-order";
import { useEffect, useRef, useState } from "react";
import { Bike, ChevronLeft, ChevronRight, Clock, MoonStar, Share, Store as StoreIcon } from "lucide-react";
import { money } from "@/lib/format";
import { cn, splitForBadge } from "@/lib/utils";
import { closedByHours, hoursRow, untilText } from "@/lib/hours";
import { BackLink } from "@/components/ui/back-link";
import { catalogWord, deliveryLabel, pickupLabel } from "@/lib/verticals";
import { useStorePage } from "@/components/site/cart/cart-context";
import { shareLink } from "@/components/site/share";
import { VerifiedBadge } from "@/components/brand/verified-badge";
import { COVER_BUTTON, FavoriteButton } from "@/components/site/favorite-button";
import { deliveryTime, feeRangeText } from "@/components/site/cart/cart-ui";
import { schoolPlace } from "./store-tag";

/** Botões escuros e translúcidos sobre a capa: voltar, favoritar e compartilhar */
export function CoverControls({ favorite }: { favorite: boolean }) {
  const { store, toast } = useStorePage();

  async function share() {
    const r = await shareLink({
      storeId: store.id,
      title: store.name,
      text: `${store.name} no Vitraa`,
      path: `/loja/${store.slug}`,
    });
    if (r === "copied") toast("Link da loja copiado", "info");
    else if (r === "failed") toast("Não deu para compartilhar. Copie o endereço da barra do navegador.", "info");
  }

  return (
    <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4 pt-[calc(16px+env(safe-area-inset-top))] md:pt-4">
      <BackLink href="/" aria-label="Voltar" className={cn("hit relative", COVER_BUTTON)}>
        <ChevronLeft className="size-[23px] -translate-x-px md:size-[26px]" strokeWidth={2.4} />
      </BackLink>
      <div className="flex items-center gap-2 md:gap-2.5">
        <FavoriteButton storeId={store.id} initial={favorite} source={store.source} variant="dark" className="hit relative" />
        <button type="button" onClick={share} aria-label="Compartilhar loja" title="Compartilhar" className={cn("hit relative", COVER_BUTTON)}>
          <Share className="size-[17px] -translate-y-px md:size-[20px]" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}

/** Nome da loja (h1) clicável: abre "Informações da loja". O botão fica dentro do título
 *  para o leitor de tela anunciar o nome da loja como título da página. */
export function InfoTitle({ name, verified = false }: { name: string; verified?: boolean }) {
  const { openInfo } = useStorePage();
  const title = "relative mt-2 text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-ink [overflow-wrap:anywhere] sm:mt-3 sm:text-[30px] sm:leading-[1.15] sm:tracking-[-0.02em]";
  // no celular a letra é pequena: o toque chega a 44px crescendo mais para cima, longe da linha da nota
  const nameButton = "inline rounded-[8px] text-left group-hover:opacity-80 relative before:absolute before:inset-x-0 before:-bottom-1 before:-top-[23px] before:content-[''] sm:before:hidden";
  if (!verified) {
    return (
      <h1 className={title}>
        {/* o nome abre as informações da loja */}
        <button type="button" onClick={openInfo} className={cn(nameButton, "hover:opacity-80")}>
          {name}
          <span className="sr-only">: ver informações da loja</span>
        </button>
      </h1>
    );
  }
  // o selo não pode cair sozinho na linha de baixo: a última palavra vai presa a ele
  // (um botão não pode ficar dentro do outro, então o começo do nome é um botão "gêmeo",
  // fora da navegação por teclado e escondido do leitor de tela, que lê o nome inteiro no segundo)
  const [head, tail] = splitForBadge(name);
  return (
    <h1 className={cn(title, "group")}>
      {head && (
        <button type="button" onClick={openInfo} tabIndex={-1} aria-hidden className={nameButton}>
          {head.trimEnd()}
        </button>
      )}
      {/* o espaço fica fora do botão: dentro dele, o navegador come o espaço do fim ("DoceTentação") */}
      {head && " "}
      <span className={tail ? "whitespace-nowrap" : undefined}>
        <button type="button" onClick={openInfo} className={nameButton}>
          {head && <span className="sr-only">{head}</span>}
          {tail}
          <span className="sr-only">: ver informações da loja</span>
        </button>
        <VerifiedButton />
      </span>
    </h1>
  );
}

/** Selo azul ao lado do nome: um toque mostra o que a verificação quer dizer (como "Sobre esta conta") */
function VerifiedButton() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <span ref={wrap} className="ml-1 inline-block align-[-0.12em] sm:ml-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Loja verificada: o que isso quer dizer"
        onClick={() => setOpen((v) => !v)}
        className="relative grid place-items-center rounded-full transition-transform before:absolute before:-bottom-5 before:-left-1 before:-right-6 before:-top-2 before:content-[''] active:scale-90 sm:before:hidden"
      >
        <VerifiedBadge title={null} className="size-[17px] sm:size-[26px]" />
      </button>
      {open && (
        <span
          role="dialog"
          aria-label="Loja verificada"
          className="absolute left-0 top-full z-30 mt-2 block whitespace-normal w-[min(320px,calc(100vw-32px))] popover-in origin-top-left rounded-[20px] bg-card p-3.5 text-left shadow-[0_18px_40px_-12px_rgb(30_28_24/.35)] ring-1 ring-line sm:p-4"
        >
          <span className="flex items-center gap-2.5">
            <VerifiedBadge title={null} className="size-7 sm:size-8" />
            <b className="text-[15px] font-semibold tracking-normal text-ink sm:text-[16px]">Loja verificada</b>
          </span>
          <span className="mt-1.5 block text-[12.5px] font-normal leading-snug tracking-normal text-fg-2 sm:mt-2 sm:text-[13.5px]">
            O Vitraa conferiu os dados desta empresa e confirmou que a página é cuidada pelo próprio negócio.
          </span>
        </span>
      )}
    </span>
  );
}

/** Aviso "Loja fechada" (como no iFood: dá para ver o cardápio enquanto isso) */
export function ClosedNotice({ className }: { className?: string }) {
  const { store, openInfo, productsById } = useStorePage();
  // sem produtos não há o que agendar nem o que ver
  const empty = !store.garage && productsById.size === 0;
  if (store.open || store.openLabel === "Horário não informado") return null;
  const enrolls = Boolean(store.school) && store.acceptingOrders;
  const agendable = !store.garage && !store.school && !empty && store.acceptingOrders && canSchedule({ kind: store.kind, acceptsScheduled: Boolean(store.acceptsScheduled), hasMadeToOrder: false });
  const when = store.openLabel.replace(/^Abre hoje/, "Abre hoje").replace(/^abre/, "Abre");
  return (
    <button
      type="button"
      onClick={openInfo}
      className={cn("relative flex w-full items-center gap-2.5 rounded-[14px] bg-sunken px-3 py-2 text-left sm:gap-3 sm:px-3.5 sm:py-3 md:max-w-[460px]", className)}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card text-fg-2 sm:size-9 shadow-[0_1px_3px_rgb(0_0_0/.08)]">
        <MoonStar className="size-4 sm:size-[18px]" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13px] font-semibold text-ink sm:text-[14px]">{enrolls ? "Fechada, mas recebe matrícula" : agendable ? "Fechada, mas dá para agendar" : store.quoteRequest ? "Fechada, mas recebe pedido de orçamento" : "Loja fechada no momento"}</b>
        <span className="block truncate text-[12.5px] text-fg-2 sm:text-[13px]">{when}
          {!agendable && !empty && ` · veja ${store.garage ? "os veículos" : store.school ? "os cursos" : `o ${catalogWord(store.kind)}`}`}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-fg-3" />
    </button>
  );
}

/**
 * Bloco de entrega estilo iFood: seletor Entrega | Retirada (quando a loja
 * oferece os dois) e as linhas de tempo/taxa e horário. Tocar abre "Informações".
 */
export function InfoPills({ className, flat = false }: { className?: string; /** no celular, dentro do cartão do cabeçalho: sem cartão próprio */ flat?: boolean }) {
  const { store, openInfo, modes, mode, setMode, neighborhood, deliveryServed, quoteFee, feeRange } = useStorePage();
  const time = deliveryTime(store)?.replace("–", "-");
  // loja com taxa por bairro: a taxa do bairro salvo, ou a faixa de preços
  const zoned = store.deliveryZones.length > 0;
  const known = !zoned || (Boolean(neighborhood) && deliveryServed);
  const shownFee = known ? quoteFee : null;
  const fee = !known
    ? neighborhood && !deliveryServed
      ? `não entrega em ${neighborhood}`
      : feeRangeText(feeRange)
    : shownFee == null
      ? "taxa a combinar"
      : shownFee === 0
        ? null
        : `${money(shownFee)}${zoned ? ` em ${neighborhood}` : ""}`;
  const pickup = mode === "PICKUP" || (!store.deliveryAvailable && store.pickupAvailable);
  // o aviso "Loja fechada" (logo acima) já diz quando abre: aqui não repete
  const closedNoticeShown = !store.open && store.openLabel !== "Horário não informado";
  const row =
    cn(
    "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] max-[350px]:gap-2 max-[350px]:text-[12.5px] transition-colors hover:bg-sunken first:rounded-t-[10px] last:rounded-b-[10px] sm:gap-3 sm:py-3 sm:text-[14px]",
    // 40px de altura no celular; o toque chega a 44 crescendo só para fora (uma linha não invade a outra)
    "relative max-sm:min-h-10 before:absolute before:inset-x-0 before:content-[''] first:before:-top-1 first:before:bottom-0 last:before:-bottom-1 last:before:top-0 sm:before:hidden",
  );

  return (
    <div className={className}>
      {!store.garage && !store.school && modes.length > 1 && (
        <div role="radiogroup" aria-label="Como você quer receber" className="mb-2 inline-flex rounded-full bg-sunken p-1 sm:mb-2.5">
          {modes.map((m) => {
            const on = m === mode;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMode(m)}
                className={cn(
                  "hit-y relative inline-flex h-7 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium sm:h-9 sm:px-4 sm:text-[13.5px] transition-[background-color,color,box-shadow] duration-200",
                  on ? "bg-card text-ink shadow-[0_1px_4px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
                )}
              >
                {m === "DELIVERY" ? <Bike className="size-[15px] sm:size-4" strokeWidth={1.9} /> : <StoreIcon className="size-[15px] sm:size-4" strokeWidth={1.9} />}
                {m === "DELIVERY" ? deliveryLabel(store.kind) : pickupLabel(store.kind)}
              </button>
            );
          })}
        </div>
      )}
      <div
        className={cn(
          "divide-y divide-line rounded-[18px] bg-card shadow-float",
          flat && "max-sm:-mx-3.5 sm:max-md:-mx-4 max-md:rounded-none max-md:border-t max-md:border-line max-md:bg-transparent max-md:shadow-none sm:max-md:[&>button]:px-4",
        )}
      >
        <button type="button" onClick={openInfo} className={row}>
          {pickup || store.garage || store.school ? (
            <StoreIcon className="size-[18px] shrink-0 text-fg-2 sm:size-5" strokeWidth={2} />
          ) : (
            <Bike className="size-[18px] shrink-0 text-fg-2 sm:size-5" strokeWidth={2} />
          )}
          {/* duas linhas no máximo: a taxa é o que o cliente procura e não pode sumir no "…" */}
          <span className="line-clamp-2 min-w-0 flex-1 leading-snug text-fg">
            {store.garage ? (
              <>
                <span className="font-medium text-ink">Visite a loja</span>
                <span className="text-fg-2"> • {store.neighborhood}</span>
              </>
            ) : store.school ? (
              <>
                <span className="font-medium text-ink">{schoolPlace(store)}</span>
                <span className="text-fg-2"> • {store.neighborhood}</span>
              </>
            ) : pickup ? (
              <>
                <span className="font-medium text-ink">{pickupLabel(store.kind)}</span>
                <span className="text-fg-2"> • {store.neighborhood}</span>
                <span className="font-medium text-mint"> • sem taxa</span>
              </>
            ) : store.deliveryAvailable ? (
              <>
                <span className="font-medium text-ink">{store.kind === "service" ? deliveryLabel(store.kind) : "Padrão"}</span>
                {closedByHours(store) ? (
                  !closedNoticeShown && <span className="text-fg-2"> • {store.openLabel}</span>
                ) : (
                  time && <span className="text-fg-2"> • Hoje, {time}</span>
                )}
                {known && shownFee === 0 ? (
                  <span className="font-medium text-mint"> • Grátis{zoned ? ` em ${neighborhood}` : ""}</span>
                ) : (
                  fee && <span className="text-fg-2"> • {fee}</span>
                )}
              </>
            ) : (
              "Atendimento no local"
            )}
          </span>
          <ChevronRight className="size-4 shrink-0 text-coral" />
        </button>
        <button type="button" onClick={openInfo} className={row}>
          <Clock className="size-[18px] shrink-0 text-fg-2 sm:size-5" strokeWidth={2} />
          {/* pausada: a frase é mais longa e vale as duas linhas também no computador */}
          <span className={cn("line-clamp-2 min-w-0 flex-1 leading-snug", hoursRow(store) !== "paused" && "sm:line-clamp-1 sm:leading-normal")}>
            {hoursRow(store) === "paused" ? (
              <>
                <span className="font-medium text-amber-deep">Pedidos pausados</span>
                <span className="text-fg-2">
                  {store.pausedLabel ? ` • ${store.pausedLabel}` : store.whatsapp ? " por enquanto • fale com a loja pelo WhatsApp" : " por enquanto"}
                </span>
              </>
            ) : store.open ? (
              <>
                <span className="font-medium text-mint">Aberta agora</span>
                {/* "Aberto até 23:59" repetia o "Aberta" e cortava a hora no celular */}
                <span className="text-fg-2"> • {untilText(store.openLabel)}</span>
              </>
            ) : (
              <span className="text-fg-2">Horários de funcionamento</span>
            )}
          </span>
          <span className="shrink-0 text-[12.5px] font-medium text-fg-2 sm:text-[13px]">Ver horários</span>
        </button>
      </div>
    </div>
  );
}
