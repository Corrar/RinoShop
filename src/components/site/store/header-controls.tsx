"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, ChevronLeft, ChevronRight, Clock, Share2, Store as StoreIcon } from "lucide-react";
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

/**
 * Linhas de informação estilo iFood (entrega · tempo · taxa / horário / retirada).
 * Tocar abre o sheet "Informações da loja".
 */
export function InfoPills({ className }: { className?: string }) {
  const { store, openInfo } = useStorePage();
  const time = deliveryTime(store)?.replace("–", "-");
  const fee = store.deliveryFee == null ? "taxa a combinar" : store.deliveryFee === 0 ? null : money(store.deliveryFee);
  const closedLabel = store.openLabel.charAt(0).toLowerCase() + store.openLabel.slice(1);
  const row =
    "flex w-full items-center gap-3 px-3.5 py-3 text-left text-[14px] transition-colors hover:bg-sunken first:rounded-t-[8px] last:rounded-b-[8px]";

  return (
    <div className={cn("divide-y divide-line rounded-[8px] border border-line-2", className)}>
      <button type="button" onClick={openInfo} className={row}>
        <Bike className="size-5 shrink-0 text-fg-2" strokeWidth={1.7} />
        <span className="min-w-0 flex-1 truncate text-fg">
          {store.deliveryAvailable ? (
            <>
              Entrega
              {time && <span className="text-fg-2"> • {time}</span>}
              {store.deliveryFee === 0 ? (
                <span className="font-medium text-mint"> • Grátis</span>
              ) : (
                fee && <span className="text-fg-2"> • {fee}</span>
              )}
            </>
          ) : store.pickupAvailable ? (
            "Só retirada na loja"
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
              <span className="font-medium text-mint">Aberta</span>
              <span className="text-fg-2"> • {store.openLabel}</span>
            </>
          ) : store.openLabel === "Horário não informado" ? (
            <span className="text-fg-2">{store.openLabel}</span>
          ) : (
            <>
              <span className="font-medium text-coral">Fechada</span>
              <span className="text-fg-2"> • {closedLabel.replace(/^abre hoje/, "abre")}</span>
            </>
          )}
        </span>
        <span className="shrink-0 text-[13px] font-medium text-coral">Ver horários</span>
      </button>
      {store.pickupAvailable && store.deliveryAvailable && (
        <button type="button" onClick={openInfo} className={row}>
          <StoreIcon className="size-5 shrink-0 text-fg-2" strokeWidth={1.7} />
          <span className="min-w-0 flex-1 truncate text-fg">
            Retirada <span className="text-fg-2">• sem taxa, no balcão</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-coral" />
        </button>
      )}
    </div>
  );
}
