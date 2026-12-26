"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toggleFavorite } from "@/app/(site)/loja/[slug]/actions";
import { toast } from "@/components/ui/toast";
import { RESUME, cleanAddress, takeFavorite } from "@/lib/favorite-resume";
import { runAction } from "@/lib/safe-action";

/** Voltou do login pelo coração: salva a loja pedida, mesmo que ela não esteja entre os cartões da tela */
export function FavoriteResume() {
  const router = useRouter();
  const storeId = useSearchParams().get(RESUME);

  useEffect(() => {
    if (!storeId) return;
    const clean = () => {
      const address = cleanAddress(window.location);
      // null = a pessoa já foi para outra tela: não puxa de volta
      if (address) router.replace(address, { scroll: false });
    };
    const mark = takeFavorite(storeId);
    if (!mark) return clean();
    void runAction(() => toggleFavorite(storeId, mark.source, true)).then((res) => {
      if (res?.ok) toast.success("Loja salva nos favoritos.");
      // a navegação também busca a página de novo: o coração vem do servidor já marcado
      clean();
    });
  }, [storeId, router]);

  return null;
}
