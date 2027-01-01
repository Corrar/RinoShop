import "server-only";
import { db } from "@/lib/db";
import type { HomeCtx } from "./types";

/** Depois disso a loja já escolheu trabalhar sem hora marcada: a configuração continua em Minha loja */
const INVITE_FOR = 30 * 86_400_000;

/** "Ligue a hora marcada", pequeno, embaixo da agenda por período. Pedido esperando vem antes de conselho */
export async function invitesHour({ store, home, now }: HomeCtx): Promise<boolean> {
  if (!home.byDay || (store.status !== "ACTIVE" && store.status !== "PENDING") || now.getTime() - store.createdAt.getTime() > INVITE_FOR) return false;
  return !(await db.order.findFirst({ where: { storeId: store.id, channel: "APP", status: "NEW" }, select: { id: true } }));
}
