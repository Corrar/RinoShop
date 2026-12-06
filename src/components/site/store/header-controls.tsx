"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, ChevronLeft, ChevronRight, Share2, Store as StoreIcon } from "lucide-react";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { copyText } from "@/components/site/copy-code-button";
import { FavoriteButton } from "@/components/site/favorite-button";
import { deliveryTime } from "@/components/site/cart/cart-ui";

const glass =
  "grid size-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[transform,background-color] duration-200 ease-spring hover:bg-black/60 active:scale-90 sm:size-11";

/** Botões flutuantes sobre a capa: voltar, compartilhar e favoritar */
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
        className={glass}
      >
        <ChevronLeft className="size-5" />
      </Link>
      <div className="flex items-center gap-2">
        <button type="button" onClick={share} aria-label="Compartilhar loja" title="Compartilhar" className={glass}>
          <Share2 className="size-[18px]" />
        </button>
        <FavoriteButton storeId={store.id} initial={favorite} source={store.source} className="!size-10 sm:!size-11" />
      </div>
    </div>
  );
}

/** Pílulas de status (aberto/entrega/retirada) — tocar abre as informações da loja */
export function InfoPills({ className }: { className?: string }) {
  const { store, openInfo } = useStorePage();
  const pill =
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,transform] duration-200 ease-spring active:scale-[.97]";
  const closedLabel = store.openLabel.charAt(0).toLowerCase() + store.openLabel.slice(1);
  const time = deliveryTime(store);
  const fee = store.deliveryFee == null ? null : store.deliveryFee === 0 ? "grátis" : money(store.deliveryFee);

  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0", className)}>
      <button
        type="button"
        onClick={openInfo}
        className={cn(
          pill,
          store.open ? "border-mint/25 bg-mint/10 text-mint hover:bg-mint/15" : "border-line-2 bg-sunken text-fg-2 hover:bg-raised",
        )}
      >
        <i
          className={cn("size-2 rounded-full", store.open ? "bg-mint animate-pulse-dot" : "bg-fg-3")}
          style={store.open ? { boxShadow: "0 0 0 3px rgb(18 184 134 / .25)" } : undefined}
        />
        {store.open
          ? store.openLabel
          : store.openLabel === "Horário não informado"
            ? store.openLabel
            : `Fechado · ${closedLabel.replace(/^abre hoje/, "abre")}`}
      </button>
      {store.deliveryAvailable && (
        <button type="button" onClick={openInfo} className={cn(pill, "border-line-2 bg-sunken text-fg hover:bg-raised")}>
          <Bike className="size-4 text-fg-3" />
          {store.deliveryFee === 0 ? (
            <>
              <span className="font-semibold text-mint">Entrega grátis</span>
              {time && <span className="text-fg-2">· {time}</span>}
            </>
          ) : (
            <>
              Entrega {time && <span className="text-fg-2">{time}</span>}
              {fee && <span className="text-fg-2">· {fee}</span>}
            </>
          )}
        </button>
      )}
      {store.pickupAvailable && (
        <button type="button" onClick={openInfo} className={cn(pill, "border-line-2 bg-sunken text-fg hover:bg-raised")}>
          <StoreIcon className="size-4 text-fg-3" /> Retirada
        </button>
      )}
      <button
        type="button"
        onClick={openInfo}
        className={cn(pill, "border-transparent pl-3 pr-2.5 text-fg-2 hover:bg-hover hover:text-fg")}
      >
        Mais informações <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
