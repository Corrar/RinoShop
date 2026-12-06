"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Bike, ChevronLeft, ChevronRight, Clock, MoonStar, Share2, Store as StoreIcon } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { copyText } from "@/components/site/copy-code-button";
import { FavoriteButton } from "@/components/site/favorite-button";
import { deliveryTime } from "@/components/site/cart/cart-ui";

const round =
  "grid size-10 place-items-center rounded-full bg-white text-coral shadow-[0_2px_8px_rgb(0_0_0/.18)] transition-[transform,background-color] duration-200 hover:bg-sunken active:scale-90";

/** Botões brancos sobre a capa: voltar, compartilhar e favoritar */
export function CoverControls({ favorite }: { favorite: boolean }) {
  const router = useRouter();
  const { store, toast } = useStorePage();

  async function share() {
    const url = `${window.location.origin}/loja/${store.slug}`;
    const data = { title: store.name, text: `${store.name} no RinoShop`, url };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    await copyText(url);
    toast("Link da loja copiado", "info");
  }

  return (
    <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-3 sm:p-4">
      <Link
        href="/"
        aria-label="Voltar"
        onClick={(e) => {
          if (document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1) {
            e.preventDefault();
            router.back();
          }
        }}
        className={round}
      >
        <ChevronLeft className="size-6" strokeWidth={2} />
      </Link>
      <div className="flex items-center gap-2">
        <button type="button" onClick={share} aria-label="Compartilhar loja" title="Compartilhar" className={round}>
          <Share2 className="size-[18px]" />
        </button>
        <FavoriteButton storeId={store.id} initial={favorite} source={store.source} className="!size-10" />
      </div>
    </div>
  );
}

/** Nome da loja clicável (abre "Informações da loja"), com a setinha do iFood */
export function InfoTitle({ children }: { children: ReactNode }) {
  const { openInfo } = useStorePage();
  return (
    <button type="button" onClick={openInfo} className="group mt-2.5 flex max-w-full items-center gap-1 text-left" aria-label="Ver informações da loja">
      {children}
      <ChevronRight className="size-5 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 sm:size-6" strokeWidth={2.2} />
    </button>
  );
}

/** Aviso "Loja fechada" (como no iFood: dá para ver o cardápio enquanto isso) */
export function ClosedNotice({ className }: { className?: string }) {
  const { store, openInfo } = useStorePage();
  if (store.open || store.openLabel === "Horário não informado") return null;
  const when = store.openLabel.replace(/^Abre hoje/, "Abre hoje").replace(/^abre/, "Abre");
  return (
    <button
      type="button"
      onClick={openInfo}
      className={cn("flex w-full items-center gap-3 rounded-[10px] bg-sunken px-3.5 py-3 text-left md:max-w-[460px]", className)}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-fg-2 shadow-[0_1px_3px_rgb(0_0_0/.08)]">
        <MoonStar className="size-[18px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[14px] font-semibold text-ink">Loja fechada no momento</b>
        <span className="block truncate text-[13px] text-fg-2">{when} · veja o cardápio</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-fg-3" />
    </button>
  );
}

/**
 * Bloco de entrega estilo iFood: seletor Entrega | Retirada (quando a loja
 * oferece os dois) e as linhas de tempo/taxa e horário. Tocar abre "Informações".
 */
export function InfoPills({ className }: { className?: string }) {
  const { store, openInfo, modes, mode, setMode } = useStorePage();
  const time = deliveryTime(store)?.replace("–", "-");
  const fee = store.deliveryFee == null ? "taxa a combinar" : store.deliveryFee === 0 ? null : money(store.deliveryFee);
  const pickup = mode === "PICKUP" || (!store.deliveryAvailable && store.pickupAvailable);
  const row =
    "flex w-full items-center gap-3 px-3.5 py-3 text-left text-[14px] transition-colors hover:bg-sunken first:rounded-t-[10px] last:rounded-b-[10px]";

  return (
    <div className={className}>
      {modes.length > 1 && (
        <div role="radiogroup" aria-label="Como você quer receber" className="mb-2.5 inline-flex rounded-full bg-sunken p-1">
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
                  "inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition-[background-color,color,box-shadow] duration-200",
                  on ? "bg-white text-ink shadow-[0_1px_4px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
                )}
              >
                {m === "DELIVERY" ? <Bike className="size-4" strokeWidth={1.9} /> : <StoreIcon className="size-4" strokeWidth={1.9} />}
                {m === "DELIVERY" ? "Entrega" : "Retirada"}
              </button>
            );
          })}
        </div>
      )}
      <div className="divide-y divide-line rounded-[10px] border border-line-2">
        <button type="button" onClick={openInfo} className={row}>
          {pickup ? (
            <StoreIcon className="size-5 shrink-0 text-fg-2" strokeWidth={1.7} />
          ) : (
            <Bike className="size-5 shrink-0 text-fg-2" strokeWidth={1.7} />
          )}
          <span className="min-w-0 flex-1 truncate text-fg">
            {pickup ? (
              <>
                <span className="font-medium text-ink">Retirada</span>
                <span className="text-fg-2"> • {store.neighborhood}</span>
                <span className="font-medium text-mint"> • sem taxa</span>
              </>
            ) : store.deliveryAvailable ? (
              <>
                <span className="font-medium text-ink">Padrão</span>
                {time && <span className="text-fg-2"> • Hoje, {time}</span>}
                {store.deliveryFee === 0 ? (
                  <span className="font-medium text-mint"> • Grátis</span>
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
          <Clock className="size-5 shrink-0 text-fg-2" strokeWidth={1.7} />
          <span className="min-w-0 flex-1 truncate">
            {store.open ? (
              <>
                <span className="font-medium text-mint">Aberta agora</span>
                <span className="text-fg-2"> • {store.openLabel}</span>
              </>
            ) : (
              <span className="text-fg-2">Horários de funcionamento</span>
            )}
          </span>
          <span className="shrink-0 text-[13px] font-medium text-coral">Ver horários</span>
        </button>
      </div>
    </div>
  );
}
