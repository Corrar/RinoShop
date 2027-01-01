import "server-only";
import { db } from "@/lib/db";
import { plansEnding } from "./plan";
import { contactOf, type Contact } from "./return-text";
import { openJson } from "./secret";
import { listClients, quiet } from "./server";
import { clientDataSchema, type ClientRow } from "./types";

/** O acompanhamento que está acabando. `text`: "Acaba 30/03"; `months`: para renovar por igual */
export type EndingPlan = { id: string; endsOn: string; text: string; months: number };
export type BackRow = ClientRow & { plan?: EndingPlan };

/** Quem chamar de volta: quem já devia ter voltado e, depois, quem está com o acompanhamento acabando. Lista, Início e resumo do dia saem daqui */
export async function toReturn(storeId: string, today: string, now = new Date()): Promise<BackRow[]> {
  const [due, ending] = await Promise.all([listClients(storeId, { back: today }), plansEnding(storeId, now)]);
  const plans = new Map(ending.map((r) => [r.id, r.plan]));
  const known = new Set(due.map((r) => r.id));
  return [...due.map((r) => (plans.has(r.id) ? { ...r, plan: plans.get(r.id) } : r)), ...ending.filter((r) => !known.has(r.id))];
}

/** Uma pessoa da fila "Para voltar". `returnOn` null: está nela só pelo acompanhamento. `contact` null: sem telefone nem responsável, só dá para marcar */
export type CallRow = { id: string; name: string; returnOn: string | null; calledOn: string | null; contact: Contact | null; plan?: EndingPlan };

/** `rows`: a lista "Para voltar" (toReturn) */
export async function callQueue(storeId: string, rows: BackRow[]): Promise<CallRow[]> {
  const silent = rows.filter((r) => !r.phone).map((r) => r.id);
  // o telefone do responsável mora dentro da ficha: só abre a de quem não tem o próprio
  const sealed = silent.length ? await quiet("ver o responsável", () => db.storeClient.findMany({ where: { storeId, light: false, id: { in: silent } }, select: { id: true, data: true } })) : [];
  const guardians = new Map(sealed.map((s) => [s.id, openJson("client", storeId, s.id, s.data, clientDataSchema)?.guardian ?? null]));
  return rows.map((r) => ({ id: r.id, name: r.name, returnOn: r.returnOn, calledOn: r.calledOn ?? null, contact: contactOf(r, guardians.get(r.id) ?? null), ...(r.plan && { plan: r.plan }) }));
}
