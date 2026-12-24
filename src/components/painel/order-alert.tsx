"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { orderNumber } from "@/lib/constants";
import { toast } from "@/components/ui/toast";
import { raiseSeen, seedSeen, seenNumber } from "./order-seen";
import { notify, playChime, unlockSound } from "./order-sound";

/**
 * Aviso de pedido novo em qualquer página do painel (o quadro em /painel/pedidos
 * tem o seu próprio). Consulta a cada 15 s; quando há um pedido novo com número maior
 * que o último visto, toca o som e mostra um aviso. A contagem só atualiza o menu: ela
 * fica igual quando um pedido é aceito e outro chega.
 */
export function OrderAlert({
  initialCount,
  slug,
  lastNumber,
  team,
}: {
  initialCount: number;
  /** endereço da loja: cada loja tem a sua sequência de números */
  slug: string;
  /** número do último pedido da loja quando a página foi montada */
  lastNumber: number;
  /** página da equipe: endereço da loja */
  team?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const last = useRef(initialCount);
  const home = team ? `/equipe/${team}` : "/painel/pedidos";
  const onBoard = pathname === home;

  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  useEffect(() => seedSeen(slug, lastNumber), [slug, lastNumber]);

  useEffect(() => {
    if (onBoard) return;
    let timer: number | undefined;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/painel/pedidos?count=1${team ? `&equipe=${encodeURIComponent(team)}` : ""}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as { newCount: number; newest: { id: string; number: number | null } | null };
          if ((data.newest?.number ?? 0) > seenNumber(slug)) {
            raiseSeen(slug, [data.newest?.number]);
            playChime();
            const label = `Novo pedido ${orderNumber(data.newest?.number ?? null)}`;
            toast.success(`${label}! Abra Pedidos para aceitar.`);
            if (document.visibilityState !== "visible") void notify(label, "Toque para abrir o quadro de pedidos.", home);
          }
          if (data.newCount !== last.current) router.refresh();
          last.current = data.newCount;
        }
      } catch {
        /* sem rede: tenta no próximo ciclo */
      }
      if (!stop) timer = window.setTimeout(tick, 15000);
    };
    timer = window.setTimeout(tick, 15000);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [onBoard, router, slug, team, home]);

  return null;
}
