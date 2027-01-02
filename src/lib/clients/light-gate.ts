import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { cardOf, hasCustomers, peopleOf } from "@/lib/client-card";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { clientsReady } from "./secret";

/** Porta de toda tela e ação de Clientes: a dona logada, numa loja que tem a área ou que ainda guarda fichas dela (mudou de profissão ou de ramo). `open`: o cofre está pronto e dá para anotar */
export const requireCustomers = cache(async () => {
  const { store } = await requireMerchant();
  if (!hasCustomers(store) && !(await db.storeClient.findFirst({ where: { storeId: store.id, light: true }, select: { id: true } }))) redirect("/painel");
  // a segunda categoria também diz se a loja atende saúde
  const extraCategory = store.extraCategoryId ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null;
  return { store, card: cardOf({ ...store, extraCategory }), people: peopleOf(store), today: slotDay(new Date(), 0, storeZone(store.state)), open: clientsReady() };
});
