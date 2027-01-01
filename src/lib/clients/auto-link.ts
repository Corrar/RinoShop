import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { inBackground } from "@/lib/google-wallet-sync";
import { isTimedSlot } from "@/lib/preferred-slot";
import { phoneDigits } from "@/lib/utils";
import { phoneKey, samePerson } from "./same-person";
import { clientsReady, openJson, sealJson } from "./secret";
import { moveAnswers } from "./intake";
import { nearClients, quiet, refusedBy, removeEmptyClient } from "./server";
import { clientDataSchema, MAX_CLIENTS, untouched } from "./types";

/**
 * A consulta aceita no app vira ficha sozinha. Quem aceita um pedido (lib/orders.ts e lib/slot-move.ts) chama
 * autoLinkLater depois de gravar: nada daqui atrasa nem impede o aceite. Na dúvida, a agenda pergunta, como sempre.
 */
/** O passo falhou: fica só o nome dele no registro, nunca o da pessoa */
async function never<T>(step: string, run: () => Promise<T>): Promise<T | null> {
  if (!clientsReady()) return null;
  try {
    return await quiet(step, run);
  } catch (e) {
    console.error(e instanceof Error ? e.message : step);
    return null;
  }
}

/** A ficha a que o pedido ficou ligado agora; null = nada mudou */
export const autoLinkOrder = (orderId: string): Promise<string | null> => never("ligar a consulta sozinha", () => link(orderId));
export const autoLinkLater = (orderId: string) =>
  inBackground(async () => {
    await autoLinkOrder(orderId);
    await followPlan(orderId);
  });

/** O pedido foi aceito, mudou de dia, de ficha ou saiu dela: o acompanhamento por mês fica igual a ele. Falha aqui não impede nada */
export const syncPlan = (storeId: string, orderId: string) =>
  never("criar o acompanhamento", async () => {
    // plan.ts lê o pedido por lib/orders.ts, que importa este arquivo
    const { createFromOrder } = await import("./plan");
    return createFromOrder(storeId, orderId);
  });
/** O pedido aceito mudou de dia. Sem ficha, não há o que fazer */
export const planLater = (orderId: string) => inBackground(() => followPlan(orderId));

async function followPlan(orderId: string): Promise<void> {
  const o = await never("ver a ficha do pedido", () => db.order.findFirst({ where: { id: orderId, clientId: { not: null } }, select: { storeId: true } }));
  if (o) await syncPlan(o.storeId, orderId);
}

async function link(orderId: string): Promise<string | null> {
  const where = { id: orderId, channel: "APP", status: { in: ["ACCEPTED", "READY"] }, clientId: null } satisfies Prisma.OrderWhereInput;
  // clientsTermsAt: ela aceitou guardar fichas, e o painel dela tem pacientes (kitOf)
  const seen = await db.order.findFirst({ where: { ...where, store: { clientsTermsAt: { not: null }, deletedAt: null } }, select: { storeId: true, preferredSlot: true, customerPhone: true } });
  if (!seen || !isTimedSlot(seen.preferredSlot) || !phoneKey(seen.customerPhone)) return null;
  const { storeId } = seen;
  return db.$transaction(async (tx) => {
    // a loja travada: dois aceites da mesma pessoa não criam duas fichas
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const o = await tx.order.findFirst({ where, select: { id: true, createdAt: true, customerName: true, customerPhone: true } });
    if (!o || !phoneKey(o.customerPhone)) return null;
    // "Não é esta pessoa" vale também depois de trocar o horário: quem liga agora é ela
    if ((await refusedBy(tx, storeId, [o])).size) return null;
    const who = { name: o.customerName, phone: o.customerPhone };
    const [near] = await nearClients(tx, storeId, [who]);
    const same = near.filter((c) => c.by === "phone");
    // o número é também de quem responde por outra pessoa: a consulta pode ser dela
    if (near.some((c) => c.by === "guardian")) return null;
    let clientId: string;
    if (same.length) {
      if (same.length > 1 || same[0].archivedAt || !samePerson(same[0], who)) return null;
      clientId = same[0].id;
    } else {
      // pode ser a ficha que ela abriu só com o nome
      if (near.length) return null;
      const name = o.customerName.trim().replace(/\s+/g, " ").slice(0, 80);
      if (!name || (await tx.storeClient.count({ where: { storeId, light: false } })) >= MAX_CLIENTS) return null;
      clientId = randomUUID();
      await tx.storeClient.create({ data: { id: clientId, storeId, name, phone: phoneDigits(o.customerPhone).slice(0, 13), data: sealJson("client", storeId, clientId, clientDataSchema.parse({ auto: orderId })) } });
    }
    await tx.order.update({ where: { id: orderId }, data: { clientId } });
    await moveAnswers(tx, storeId, orderId, clientId);
    return clientId;
  });
}

/**
 * A ficha que recebe as respostas deste pedido. Sem ligação ainda, tenta ligar; na dúvida, elas esperam (`loose`) numa
 * das fichas possíveis, sem aparecer nela, até a agenda dizer de quem é a consulta. Quem tocou nunca sabe a diferença.
 */
export async function answersHome(storeId: string, orderId: string, clientId: string | null): Promise<{ clientId: string; loose: boolean } | null> {
  const sure = clientId ?? (await autoLinkOrder(orderId));
  if (sure) return { clientId: sure, loose: false };
  return never("achar a ficha das respostas", async () => {
    const o = await db.order.findFirst({ where: { id: orderId, storeId }, select: { id: true, createdAt: true, customerName: true, customerPhone: true } });
    if (!o) return null;
    const [near] = await nearClients(db, storeId, [{ name: o.customerName, phone: o.customerPhone }]);
    const id = near[0]?.id ?? (await refusedBy(db, storeId, [o])).get(orderId)?.[0];
    return id ? { clientId: id, loose: true } : null;
  });
}

/** O pedido desta ficha foi cancelado ou apagado: o acompanhamento que nasceu dele acaba, e a ficha que nasceu dele sai, se ninguém pôs nada nela. Na dúvida, fica. `keep`: só o acompanhamento */
export const orderGoneLater = (o: { id: string; storeId: string; clientId: string; keep?: boolean }) =>
  inBackground(async () => {
    // antes da ficha: a que tem acompanhamento valendo não sai
    await never("encerrar o acompanhamento", async () => (await import("./plan")).endFromOrder(o.storeId, o.id));
    if (!o.keep) await never("tirar a ficha vazia", () => drop(o.storeId, o.clientId));
  });

async function drop(storeId: string, clientId: string) {
  const c = await db.storeClient.findFirst({ where: { id: clientId, storeId, light: false }, select: { data: true, updatedAt: true } });
  const data = c && openJson("client", storeId, clientId, c.data, clientDataSchema);
  // salvar pela tela tira a marca
  if (!data || !untouched(data)) return;
  await removeEmptyClient(storeId, clientId, {
    updatedAt: c.updatedAt,
    returnOn: null,
    calledOn: null,
    archivedAt: null,
    visits: { none: {} },
    // o link que a profissional mandou e as respostas seguram a ficha; o que a pessoa só abriu no pedido, não
    intakes: { none: { OR: [{ doneAt: { not: null } }, { data: null }] } },
    orders: { none: { status: { not: "CANCELLED" } } },
  });
}
