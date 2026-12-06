"use client";

import { useOptimistic, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toggleFavorite } from "@/app/(site)/loja/[slug]/actions";
import { cn } from "@/lib/utils";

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
  variant?: "glass" | "pill";
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [fav, setFav] = useOptimistic(initial);

  function onClick() {
    start(async () => {
      setFav(!fav);
      const res = await toggleFavorite(storeId, source);
      if (res.needLogin) {
        router.push(`/entrar?next=${encodeURIComponent(pathname)}`);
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
          "inline-flex h-11 items-center gap-2 rounded-full border-[.5px] px-4 text-[14px] font-semibold transition-[transform,background-color,color] duration-200 ease-spring hover:-translate-y-px active:scale-95",
          fav ? "border-transparent bg-pink/15 text-pink" : "border-line-2 text-fg hover:bg-hover",
          className,
        )}
      >
        <Heart className={cn("size-4 transition-transform duration-300 ease-spring", fav && "scale-110 fill-current")} />
        {fav ? "Favorito" : "Favoritar"}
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
        "grid size-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur-md transition-transform duration-200 ease-spring hover:scale-105 active:scale-90",
        className,
      )}
    >
      <Heart className={cn("size-5 transition-transform duration-300 ease-spring", fav && "scale-110 fill-pink text-pink")} />
    </button>
  );
}
