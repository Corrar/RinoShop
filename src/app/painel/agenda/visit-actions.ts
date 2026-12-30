"use server";

import { z } from "zod";
import { syncPlan } from "@/lib/clients/auto-link";
import { requireClients } from "@/lib/clients/gate";
import { leftBehind } from "@/lib/clients/plan";
import { removeEmptyClient, saveClient, type SaveResult } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { orderIdSchema } from "@/lib/order-id";
import { revalidatePath } from "@/lib/public-cache";
import { visitsBookedLater } from "@/lib/pack-reminder";
import { bookVisit, linkOrder, moveVisit, setOrderMissed, setVisitStatus } from "@/lib/visits";

type Result = { ok: boolean; message: string; id?: string };

const whenSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(1).max(1440),
  proId: z.string().max(40).nullable(),
});
const visitSchema = whenSchema.extend({
  /** sem ele, `name` cria a ficha */
  clientId: orderIdSchema.optional(),
  name: z.string().trim().max(80).refine((v) => !/[\u0000-\u001F\u007F]/.test(v)).optional(),
  kind: z.enum(["FIRST", "RETURN", "PLAN"]),
});
const statusSchema = z.enum(["BOOKED", "DONE", "MISSED", "CANCELLED"]);
const BAD = { ok: false, message: "Confira o paciente, o dia e a hora." };

function done(r: SaveResult, message: string): Result {
  if (!r.ok) return { ok: false, message: r.error };
  revalidatePath("/painel/agenda");
  revalidatePath("/painel/pacientes", "layout");
  return { ok: true, message, id: r.id };
}
/** Marcada, remarcada ou de volta: se for do pacote de quem comprou, ela é lembrada */
function booked(r: SaveResult, message: string): Result {
  if (r.ok) visitsBookedLater([r.id]);
  return done(r, message);
}

/** Marca a consulta. Com um nome novo, a ficha nasce junto; se o horário não der, ela não fica para trás */
export async function saveVisit(raw: unknown): Promise<Result> {
  const { store } = await requireClients();
  const p = visitSchema.safeParse(raw);
  if (!p.success) return BAD;
  const { clientId, name, ...visit } = p.data;
  if (clientId) return booked(await bookVisit(store.id, { ...visit, clientId }), "Consulta marcada.");
  const made = await saveClient(store.id, { name: name ?? "", phone: "", data: clientDataSchema.parse({}) });
  if (!made.ok) return { ok: false, message: made.error };
  let first: SaveResult | undefined;
  try {
    first = await bookVisit(store.id, { ...visit, clientId: made.id });
  } finally {
    if (!first?.ok) await removeEmptyClient(store.id, made.id);
  }
  return done(first, "Consulta marcada.");
}

export async function rescheduleVisit(id: unknown, raw: unknown): Promise<Result> {
  const { store } = await requireClients();
  const visit = orderIdSchema.safeParse(id);
  const when = whenSchema.safeParse(raw);
  if (!visit.success || !when.success) return BAD;
  return booked(await moveVisit(store.id, visit.data, when.data), "Consulta remarcada.");
}

const TOLD = { BOOKED: "Consulta de volta à agenda.", DONE: "Consulta concluída.", MISSED: "Falta anotada.", CANCELLED: "Consulta cancelada." };

export async function changeVisit(id: unknown, to: unknown): Promise<Result> {
  const { store } = await requireClients();
  const visit = orderIdSchema.safeParse(id);
  const status = statusSchema.safeParse(to);
  if (!visit.success || !status.success) return { ok: false, message: "Não achei essa consulta." };
  return (status.data === "BOOKED" ? booked : done)(await setVisitStatus(store.id, visit.data, status.data), TOLD[status.data]);
}

/** Faltou (ou desfazer) na consulta que veio do app. O cliente não é avisado */
export async function orderMissed(id: unknown, missed: unknown): Promise<Result> {
  const { store } = await requireClients();
  const order = orderIdSchema.safeParse(id);
  if (!order.success || typeof missed !== "boolean") return { ok: false, message: "Não achei essa consulta." };
  const r = await setOrderMissed(store.id, order.data, missed);
  // o pedido sai das vendas e do quadro também
  if (r.ok) revalidatePath("/painel", "layout");
  return done(r, missed ? TOLD.MISSED : TOLD.BOOKED);
}

/** "É a mesma pessoa": a consulta que veio do app passa a ser da ficha. Só null desliga: "Não é esta pessoa" */
export async function linkToClient(orderId: unknown, clientId: unknown): Promise<Result> {
  const { store } = await requireClients();
  const order = orderIdSchema.safeParse(orderId);
  const client = orderIdSchema.nullable().safeParse(clientId);
  if (!order.success || !client.success) return { ok: false, message: "Não achei essa ficha." };
  const r = await linkOrder(store.id, order.data, client.data);
  if (r.ok) await syncPlan(store.id, order.data);
  const gone = r.phoneGone && (client.data ? " O WhatsApp que veio dela saiu da ficha de antes." : " O WhatsApp que veio dela saiu da ficha. Se era o certo, escreva de novo.");
  // a ligação já valeu: falhar aqui só deixa de avisar
  const left = r.ok && (await leftBehind(store.id, order.data).catch(() => false)) && (client.data ? " As outras do pacote ficaram na ficha de antes. Confira lá." : " As outras do pacote continuam marcadas nela. Confira lá.");
  return done(r, `${client.data ? "Consulta ligada à ficha." : "Consulta desligada da ficha."}${left || ""}${gone || ""}`);
}
