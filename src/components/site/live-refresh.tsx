"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { cardMoved, followOrders, type ShownOrder } from "./order-live";

/**
 * Cartões "Ao vivo" montados no servidor: consulta só o status e, quando um deles fica para trás, a página
 * busca tudo de novo. Refazer a página de tempos em tempos não serve: sem internet, o Next troca o refresh
 * que falhou por uma navegação, e a pessoa cairia na tela de "sem conexão".
 */
export function LiveRefresh({ orders }: { orders: ShownOrder[] }) {
  const router = useRouter();
  // a consulta recomeça só quando a página trouxe outra coisa, não a cada render
  const key = JSON.stringify(orders);
  useEffect(() => {
    const shown = JSON.parse(key) as ShownOrder[];
    return followOrders(
      shown.map((o) => ({ id: o.id, token: null })),
      (now, done) => {
        if (done && cardMoved(shown, now)) router.refresh();
      },
    );
  }, [key, router]);
  return null;
}
