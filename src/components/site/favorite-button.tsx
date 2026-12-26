"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toggleFavorite } from "@/app/(site)/loja/[slug]/actions";
import { favoriteLogin, markFavorite } from "@/lib/favorite-resume";
import { cn } from "@/lib/utils";
import { runAction } from "@/lib/safe-action";

/** Botão redondo escuro e translúcido sobre a capa da loja (voltar, favoritar, compartilhar) */
export const COVER_BUTTON =
  "grid size-10 place-items-center md:size-11 rounded-full bg-[rgb(28_26_24/.52)] text-white shadow-[0_4px_16px_rgb(0_0_0/.18)] ring-1 ring-white/12 backdrop-blur-md backdrop-saturate-150 transition-[transform,background-color] duration-200 ease-spring hover:bg-[rgb(28_26_24/.64)] active:scale-90";

export function FavoriteButton({
  storeId,
  initial,
  source,
  variant = "glass",
  className,
}: {
  storeId: string;
  initial: boolean;
  source?: string;
  /** glass = círculo branco; dark = círculo escuro translúcido sobre a capa da loja; plain = coração solto das linhas; pill = botão com texto */
  variant?: "glass" | "dark" | "pill" | "plain";
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fav, setFav] = useOptimistic(initial);

  function onClick() {
    start(async () => {
      setFav(!fav);
      const res = await runAction(() => toggleFavorite(storeId, source));
      if (!res) return; // falhou: o aviso já apareceu e o coração volta ao estado real
      if (res.needLogin) {
        // na volta, FavoriteResume (layout do site) termina o que a pessoa pediu
        markFavorite(storeId, source);
        router.push(favoriteLogin(window.location, storeId));
        return;
      }
      router.refresh();
    });
  }

  const label = fav ? "Remover dos favoritos" : "Salvar nos favoritos";
  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-pressed={fav}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-[8px] border px-4 text-[14px] font-semibold transition-[transform,background-color,color] duration-200 active:scale-95",
          fav ? "border-transparent bg-coral-soft text-coral" : "border-line-2 text-fg hover:bg-hover",
          className,
        )}
      >
        <Heart key={fav ? "on" : "off"} className={cn("size-4 transition-transform duration-300 ease-spring", fav && "pop-in scale-110 fill-current")} />
        {fav ? "Favorito" : "Favoritar"}
      </button>
    );
  }
  if (variant === "dark") {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-pressed={fav}
        aria-label={label}
        title={label}
        className={cn(COVER_BUTTON, className)}
      >
        <Heart
          key={fav ? "on" : "off"}
          className={cn("size-[19px] transition-transform duration-300 ease-spring md:size-[22px]", fav && "pop-in scale-110 fill-[#FF3B4E] text-[#FF3B4E]")}
          strokeWidth={2.2}
        />
      </button>
    );
  }
  if (variant === "plain") {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-pressed={fav}
        aria-label={label}
        title={label}
        className={cn(
          "grid size-9 place-items-center rounded-full transition-transform duration-200 ease-spring active:scale-90 sm:size-10",
          fav ? "text-coral" : "text-fg-3 hover:text-fg-2",
          className,
        )}
      >
        <Heart key={fav ? "on" : "off"} className={cn("size-[19px] sm:size-[22px]", fav && "pop-in fill-current")} strokeWidth={2} />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      aria-pressed={fav}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-10 place-items-center rounded-full bg-card text-ink shadow-[0_1px_4px_rgb(0_0_0/.16)] transition-transform duration-200 ease-spring hover:scale-105 active:scale-90",
        className,
      )}
    >
      <Heart key={fav ? "on" : "off"} className={cn("size-5 transition-transform duration-300 ease-spring", fav && "pop-in scale-110 fill-coral text-coral")} strokeWidth={2} />
    </button>
  );
}
