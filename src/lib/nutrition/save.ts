import "server-only";
import { BROKEN, fixReturn, getClient, listRecords, quiet, saveRecord, type SaveResult } from "@/lib/clients/server";
import { assessmentCore, planCore, type AssessmentInput, type ClientFull, type PlanInput, type RecordKind } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { orderIdSchema } from "@/lib/order-id";
import { parseSlot, slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { dayError } from "./form";

/** O que as ações de avaliação e de plano têm em comum. Quem chama passou por requireClients. */
type Shop = { id: string; state: string | null };
const CORE = { NUTRI: assessmentCore, PLAN: planCore } as const;

/** id que chega do aparelho: undefined = não veio ou não é um id */
export const readId = (v: unknown): string | undefined => orderIdSchema.safeParse(v).data;

/** Hoje na cidade da loja */
export const todayAt = (store: Shop): string => slotDay(new Date(), 0, storeZone(store.state));

/** O dia da consulta que abriu a tela de avaliar, se já chegou; senão, hoje. `visit`: marcada pela loja; `order`: a do app */
export async function visitDay(store: Shop, clientId: string, visit?: string, order?: string): Promise<string> {
  const mine = { storeId: store.id, clientId };
  const slot = await quiet("ver o dia da consulta", async () => {
    if (visit) return (await db.storeVisit.findFirst({ where: { id: visit, ...mine }, select: { slot: true } }))?.slot;
    return order && (await db.order.findFirst({ where: { id: order, ...mine }, select: { preferredSlot: true } }))?.preferredSlot;
  });
  const [day, today] = [parseSlot(slot)?.day, todayAt(store)];
  return day && day < today ? day : today;
}

type Target = { client: ClientFull; id: string | undefined; day: string };

/** Paciente, registro e dia que vieram do formulário, conferidos */
export async function readTarget(store: Shop, fd: FormData): Promise<Target | { error: string; field?: "day" }> {
  const clientId = readId(fd.get("clientId"));
  const id = readId(fd.get("id"));
  const client = clientId ? await getClient(store.id, clientId) : null;
  if (!client) return { error: "Não achei essa ficha." };
  if (client.broken) return { error: BROKEN };
  // com um id torto, seguir criaria um registro novo no lugar da correção
  if (fd.get("id") && !id) return { error: "Não achei esse registro." };
  const day = String(fd.get("day") ?? "");
  const wrong = dayError(day, todayAt(store), client.data.birth);
  return wrong ? { error: wrong, field: "day" } : { client, id, day };
}

/** O que ela escreveu, sem o que o servidor preenche (gestante e sexo do dia) */
const written = (kind: RecordKind, data: unknown) => JSON.stringify(CORE[kind].parse(data), (k, v) => (k === "pregnant" || k === "sex" ? undefined : v));

/** Salva. Igual a uma que já está no mesmo dia é o segundo toque de quem ficou sem a resposta: vale a primeira */
export async function saveEntry<K extends RecordKind>(
  storeId: string,
  { client, id, day }: Target,
  kind: K,
  input: K extends "NUTRI" ? AssessmentInput : PlanInput,
  returnOn?: string | null,
): Promise<SaveResult> {
  const same = id ? undefined : (await listRecords(storeId, client.id, kind)).records.find((r) => r.day === day && written(kind, r.data) === written(kind, input));
  const saved: SaveResult = same ? { ok: true, id: same.id } : await saveRecord(storeId, client.id, { kind, day, data: input, returnOn }, id);
  // na correção e no segundo toque, saveRecord não mexe no retorno: muda aqui, se esta ainda for a mais nova
  if (saved.ok && (id || same) && returnOn !== undefined) await fixReturn(storeId, client.id, saved.id, returnOn);
  return saved;
}
