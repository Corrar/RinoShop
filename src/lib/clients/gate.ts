import "server-only";
import { redirect } from "next/navigation";
import { requireMerchant, requireUser } from "@/lib/auth";
import { parseBooking } from "@/lib/booking";
import { db } from "@/lib/db";
import { CLIENTS_KEEP_DAYS } from "@/lib/legal";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { kitOf, type TradeKit } from "@/lib/trade-kits";
import { clientsReady } from "./secret";

type PeopleKit = TradeKit & { people: NonNullable<TradeKit["people"]> };

/** A dona logada, numa profissão que tem fichas (ou que já tem as dela) e com o cofre pronto. Só a tela de começar usa esta: ela é que pede o aceite */
export async function clientsDoor() {
  const { user, store } = await requireMerchant();
  const kit = kitOf({ ...store, categorySlug: store.category.slug, timed: parseBooking(store.booking).mode === "TIME" });
  if (!kit.people || !clientsReady()) redirect("/painel");
  return { user, store, kit: kit as PeopleKit };
}

/** Porta de toda tela, ação e rota de pacientes. Sem o aceite, manda para a tela de começar */
export async function requireClients() {
  const door = await clientsDoor();
  if (!door.store.clientsTermsAt) redirect("/painel/pacientes/comecar");
  return door;
}

const DAY_MS = 86_400_000;
const copySelect = { id: true, state: true, proName: true, councilId: true, deletedAt: true } as const;

/** Fichas de loja que saiu do app e ainda não foram apagadas (purgeClosedClients). `until`: o último dia inteiro para baixar */
export async function keptClients(ownerId: string, now = new Date()) {
  if (!clientsReady()) return null;
  const store = await db.store.findFirst({ where: { ownerId, deletedAt: { gt: new Date(now.getTime() - CLIENTS_KEEP_DAYS * DAY_MS) }, clients: { some: { light: false } } }, orderBy: { deletedAt: "desc" }, select: copySelect });
  return store && { store, until: slotDay(new Date(store.deletedAt!.getTime() + (CLIENTS_KEEP_DAYS - 1) * DAY_MS), 0, storeZone(store.state)) };
}

/** Baixar as fichas vale enquanto elas existirem, em qualquer profissão e com a loja já removida: é a única porta que não pede loja no app */
export async function requireClientsCopy() {
  const user = await requireUser(["MERCHANT", "ADMIN"], "/painel");
  // a mesma loja de requireMerchant
  const live = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, orderBy: { createdAt: "asc" }, select: copySelect });
  if (live && clientsReady() && (await db.storeClient.count({ where: { storeId: live.id, light: false } }))) return live;
  return (await keptClients(user.id))?.store ?? (await requireClients()).store;
}
