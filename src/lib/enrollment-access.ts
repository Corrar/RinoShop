import "server-only";
import type { Prisma } from "@prisma/client";
import { fromMinutes } from "./booking";
import { withStore } from "./courses-server";
import { db } from "./db";
import { tokenMatches } from "./orders";
import { minutesNow, slotDay } from "./preferred-slot";
import { rateLimit, waitText } from "./rate-limit";
import type { StoreZone } from "./store-zone";

/** O que matrículas (enrollments.ts) e aulas (lesson-booking.ts) dividem: erro para a tela, trava da loja, acesso e limites. */

/** erro cuja mensagem pode ir para a tela */
export class EnrollError extends Error {}
/** A escola mudou o valor, o horário ou as regras com a página aberta: a pessoa confere antes de enviar */
export class OfferChangedError extends EnrollError {
  constructor() {
    super("A escola mudou este curso agora há pouco. Confira os valores e o horário e envie de novo.");
  }
}

export type Tx = Prisma.TransactionClient;
export type Reader = Tx | typeof db;
/** Grava com a loja travada: a mesma vaga e o mesmo horário não saem para dois */
export const inStore = <T>(storeId: string, fn: (tx: Tx) => Promise<T>) => withStore(storeId, fn, (m) => new EnrollError(m));

export const NOT_FOUND = "Matrícula não encontrada.";
export const validId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,40}$/.test(id);
/** Link com segredo ou conta */
export type Access = { id: string; token: string | null; viewerId: string | null };
/** "AAAA-MM-DD|HH:MM" de agora na loja: comparado como texto, diz o que ainda vem */
export const slotNow = (now: Date, tz: StoreZone) => `${slotDay(now, 0, tz)}|${fromMinutes(minutesNow(now, tz))}`;
export const isCustomer = (e: { userId: string | null; tokenHash: string }, token: string | null | undefined, viewerId: string | null) => (!!viewerId && e.userId === viewerId) || tokenMatches(e.tokenHash, token);

export async function limit(key: string, max: number, windowSec: number, message = "Muitos pedidos seguidos.", or = " ou chame a escola no WhatsApp") {
  const r = await rateLimit(key, max, windowSec);
  if (!r.ok) throw new EnrollError(`${message} Tente de novo ${waitText(r.retryAfterSec)}${or}.`);
}
/** respostas da escola por hora: cada uma avisa o aluno. Trocar aula a aula de um plano gasta mais */
const PER_STORE_HOUR = 300;
export async function limitAnswers(storeId: string, enrollmentId: string, max: number, what = "enroll-answer") {
  await limit(`${what}:${enrollmentId}`, max, 3600, "Muitas respostas seguidas.", "");
  await limit(`enroll-answer:store:${storeId}`, PER_STORE_HOUR, 3600, "Muitas respostas seguidas.", "");
}
