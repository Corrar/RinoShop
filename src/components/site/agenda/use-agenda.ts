"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useAccountId } from "@/components/site/account-context";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore } from "@/components/site/cart/my-orders";
import { deviceEnrollments } from "@/components/site/enrollment/enroll-list";
import { myEnrollmentsStore } from "@/components/site/enrollment/my-enrollments";
import { deviceOrders } from "@/components/site/local-orders";
import { startLive } from "@/components/site/quote/quote-live";
import type { MyAgendaItem } from "@/lib/my-agenda";

type Keys = { id: string; token: string }[];
type Saved = { orders: Keys; enrollments: Keys };
/** Os atendimentos e as aulas do que este aparelho guarda; null = sem rede ou servidor fora */
export async function readDeviceAgenda(saved: Saved, signal?: AbortSignal): Promise<MyAgendaItem[] | null> {
  try {
    const r = await fetch("/api/agenda", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(saved), cache: "no-store", signal });
    return r.ok ? ((await r.json()) as { items: MyAgendaItem[] }).items : null;
  } catch {
    return null;
  }
}

const never = () => () => {};

/**
 * A agenda inteira: o que veio da conta (`own`) e os pedidos e matrículas feitos sem conta neste aparelho, pela mesma
 * regra de "Meus pedidos" (deviceOrders e deviceEnrollments). `live`: busca os do aparelho de novo de tempos em tempos e ao voltar para a tela.
 */
export function useAgenda(own: readonly MyAgendaItem[], { live = false }: { live?: boolean } = {}) {
  const account = useAccountId();
  const orders = deviceOrders(
    useLocalStore(myOrdersStore),
    own.map((i) => i.orderId),
    account,
  );
  const enrollments = deviceEnrollments(
    useLocalStore(myEnrollmentsStore),
    own.flatMap((i) => i.enrollmentId ?? []),
    account,
  );
  // no servidor ainda não dá para saber o que o aparelho guarda
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [found, setFound] = useState<MyAgendaItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const keysOf = (list: Keys) => list.map(({ id, token }) => ({ id, token }));
  const key = JSON.stringify({ orders: keysOf(orders), enrollments: keysOf(enrollments) } satisfies Saved);

  useEffect(() => {
    const saved = JSON.parse(key) as Saved;
    if (!saved.orders.length && !saved.enrollments.length) return;
    const ctrl = new AbortController();
    const check = async () => {
      const items = await readDeviceAgenda(saved, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setFailed(items === null);
      if (items) setFound(items);
    };
    const stop = live ? startLive(check) : undefined;
    void check();
    return () => {
      ctrl.abort();
      stop?.();
    };
  }, [key, live, turn]);

  const orderKeys = new Map(orders.map((o) => [o.id, o.token]));
  const enrollKeys = new Map(enrollments.map((e) => [e.id, e.token]));
  /** a chave do que foi pedido sem conta (null = é da conta) */
  const tokenOf = (i: MyAgendaItem) => (i.enrollmentId ? enrollKeys.get(i.enrollmentId) : orderKeys.get(i.orderId)) ?? null;
  return {
    // o que saiu do aparelho (ou passou para a conta) sai daqui na hora
    items: [...own, ...(found ?? []).filter((i) => tokenOf(i) !== null)],
    tokenOf,
    loading: !ready || (orders.length + enrollments.length > 0 && found === null && !failed),
    failed,
    retry: () => {
      setFailed(false);
      setTurn((n) => n + 1);
    },
  };
}
