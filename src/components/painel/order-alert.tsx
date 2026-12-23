"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { orderNumber } from "@/lib/constants";
import { toast } from "@/components/ui/toast";
import { notify, playChime, unlockSound } from "./order-sound";

/**
 * Aviso de pedido novo em qualquer página do painel (o quadro em /painel/pedidos
 * tem o seu próprio). Consulta a contagem a cada 15 s; quando sobe, toca o som,
 * mostra um aviso e atualiza o contador do menu.
 */
export function OrderAlert({ initialCount, team }: { initialCount: number; /** página da equipe: endereço da loja */ team?: string }) {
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

  useEffect(() => {
    if (onBoard) return;
    let timer: number | undefined;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/painel/pedidos?count=1${team ? `&equipe=${encodeURIComponent(team)}` : ""}`, { cache: "no-store" });
        if (r.ok) {
          const data = (await r.json()) as { newCount: number; newest: { id: string; number: number | null } | null };
          if (data.newCount > last.current) {
            playChime();
            const label = data.newest ? `Novo pedido ${orderNumber(data.newest.number)}` : "Novo pedido";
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
  }, [onBoard, router, team, home]);

  return null;
}
