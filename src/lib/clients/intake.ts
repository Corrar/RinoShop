import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { zodErrors } from "@/components/painel/action-state";
import { db } from "@/lib/db";
import { parseSlot, slotDay, slotPassed } from "@/lib/preferred-slot";
import { rateLimit } from "@/lib/rate-limit";
import { storeZone } from "@/lib/store-zone";
import { intakeFormSchema } from "./forms";
import { careOf, consentText, isMinor, mergeAnswers, otherPerson } from "./intake-text";
import { clientsReady, linkHash, openJson, sealJson } from "./secret";
import { phoneKey } from "./same-person";
import { BROKEN, canSend, lockClient, NO_LINKS, quiet, SENDS, type SaveResult } from "./server";
import { clientDataSchema, intakeDataSchema, untouched, type IntakeData } from "./types";

/**
 * O paciente preenche a própria ficha por um link de uso único. O banco guarda só o código do link; as respostas ficam
 * inteiras e cifradas. Entram sozinhas, e só onde a ficha está vazia, quando a profissional mandou o link ou quando a
 * ficha nasceu do pedido em que a pessoa tocou e segue intocada. Nos outros casos, e com nascimento ou sexo diferente,
 * esperam ela decidir (applyAnswers). Quem abre o link dela nunca recebe nada da ficha além do primeiro nome de quem não
 * responde por si, e a resposta para um link que não vale é sempre a mesma.
 * Quem marcou pelo app pode saber só o nome e o telefone de outra pessoa: o convite, o link e a página que saem do pedido
 * dependem só dele. Nada ali muda por já existir ficha, pelo que está nela ou pela idade da pessoa.
 */
/** Link aberto pelo cliente no próprio pedido: até a resposta chegar, `data` guarda qual. O da profissional não tem nada ali. `loose`: a consulta ainda não é de ficha nenhuma */
const fromOrder = z.object({ order: z.string(), loose: z.literal(true).optional() });
/** O código da linha começa pelo pedido: dá para achar o link e as respostas dele sem abrir nada */
const ofOrder = (orderId: string) => ({ id: { startsWith: `${orderId}-` } });
const LINK_DAYS = 7;
const DAY_SEC = 86_400;
const TRIES_MAX = 20;
const IP_MAX = 30;
const IP_WINDOW_SEC = 15 * 60;

export type CreatedIntake = { ok: true; id: string; token: string; expiresAt: Date } | { ok: false; error: string };

/** O código do link só existe nesta resposta. O link anterior para de valer. `orderId`: quem pediu foi o cliente; só o link deste pedido é trocado, e o estado da ficha não muda a resposta */
export async function createIntake(storeId: string, clientId: string, now = new Date(), orderId?: string, loose = false): Promise<CreatedIntake> {
  const id = orderId ? `${orderId}-${randomBytes(9).toString("hex")}` : randomUUID();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY_SEC * 1000);
  return quiet("gerar o link da ficha", () =>
    db.$transaction(async (tx): Promise<CreatedIntake> => {
      // com a ficha travada, dois toques juntos não deixam dois links valendo
      const client = await lockClient(tx, storeId, clientId);
      if (!client) return { ok: false, error: "Não achei essa ficha." };
      if (!(await canSend(tx, storeId))) return { ok: false, error: NO_LINKS };
      if (!orderId && client.archivedAt) return { ok: false, error: "Esta ficha está arquivada. Tire do arquivo para pedir." };
      if (!orderId && !openJson("client", storeId, clientId, client.data, clientDataSchema)) return { ok: false, error: BROKEN };
      // link sem resposta não guarda nada
      await tx.clientIntake.deleteMany({ where: { storeId, doneAt: null, ...(orderId ? ofOrder(orderId) : { clientId, data: null }) } });
      await tx.clientIntake.create({ data: { id, storeId, clientId, tokenHash: linkHash(token), expiresAt, createdAt: now, data: orderId ? sealJson("intake", storeId, id, { order: orderId, ...(loose && { loose }) }) : null } });
      return { ok: true, id, token, expiresAt };
    }),
  );
}

/**
 * A consulta mudou de ficha: o link aberto e as respostas à parte deste pedido vão junto. Sem ficha (null), as respostas
 * param de aparecer na que não era e esperam a próxima. As que já entraram numa ficha ficam nela.
 */
export async function moveAnswers(tx: Prisma.TransactionClient, storeId: string, orderId: string, clientId: string | null): Promise<void> {
  const mine = { storeId, ...ofOrder(orderId) };
  if (!(await tx.clientIntake.count({ where: mine }))) return;
  // travadas: quem está enviando agora espera e confere de novo
  await tx.$queryRaw`SELECT 1 FROM "ClientIntake" WHERE "storeId" = ${storeId} AND starts_with("id", ${`${orderId}-`}) FOR UPDATE`;
  for (const r of await tx.clientIntake.findMany({ where: mine, select: { id: true, clientId: true, data: true, doneAt: true } })) {
    if (r.data === null) continue;
    if (r.doneAt === null) {
      // sem ficha, o link que valia para a errada para; o que já esperava continua
      if (clientId) await tx.clientIntake.update({ where: { id: r.id }, data: { clientId, data: sealJson("intake", storeId, r.id, { order: orderId }) } });
      continue;
    }
    const a = openJson("intake", storeId, r.id, r.data, intakeDataSchema);
    if (!a?.held) continue;
    await tx.clientIntake.update({ where: { id: r.id }, data: { clientId: clientId ?? r.clientId, data: sealJson("intake", storeId, r.id, { ...a, loose: clientId ? undefined : true }), ...(r.clientId !== clientId && { seenAt: null }) } });
  }
}

/**
 * O pedido acabou (cancelado, apagado ou sem a conta de quem pediu) sem a agenda dizer de quem era a consulta: o link e as
 * respostas que esperavam saem, porque ninguém mais poderia ligar nem ver. As que já são de uma ficha ficam nela.
 */
export async function dropWaiting(tx: Prisma.TransactionClient, storeIds: string[], orderIds: string[]): Promise<void> {
  const orders = new Set(orderIds);
  const mine = (await tx.clientIntake.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } })).filter((r) => orders.has(r.id.slice(0, r.id.lastIndexOf("-"))));
  if (!mine.length) return;
  const rows = await tx.clientIntake.findMany({ where: { id: { in: mine.map((r) => r.id) }, data: { not: null } }, select: { id: true, storeId: true, data: true } });
  const waiting = rows.filter((r) => openJson("intake", r.storeId, r.id, r.data!, z.object({ loose: z.literal(true) })));
  if (waiting.length) await tx.clientIntake.deleteMany({ where: { id: { in: waiting.map((r) => r.id) } } });
}

export async function cancelIntake(storeId: string, clientId: string, id: string): Promise<boolean> {
  return (await quiet("cancelar o link da ficha", () => db.clientIntake.updateMany({ where: { id, storeId, clientId, tokenHash: { not: null } }, data: { tokenHash: null } }))).count > 0;
}

/** Ela viu as respostas: o cartão encolhe */
export async function seeIntake(storeId: string, clientId: string, id: string, now = new Date()): Promise<boolean> {
  return (await quiet("marcar como visto", () => db.clientIntake.updateMany({ where: { id, storeId, clientId, doneAt: { not: null }, seenAt: null }, data: { seenAt: now } }))).count > 0;
}

/** "Usar na ficha": as respostas guardadas à parte entram onde a ficha está vazia. O que ela escreveu fica */
export async function applyAnswers(storeId: string, clientId: string, id: string, now = new Date()): Promise<SaveResult> {
  return quiet("usar as respostas", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      const client = await lockClient(tx, storeId, clientId);
      const row = client && (await tx.clientIntake.findFirst({ where: { id, storeId, clientId, doneAt: { not: null } }, include: { store: { select: { state: true } } } }));
      const answers = row?.data ? openJson("intake", storeId, id, row.data, intakeDataSchema) : null;
      if (!answers?.held || answers.loose) return { ok: false, error: "Atualize a página." };
      const sheet = openJson("client", storeId, clientId, client!.data, clientDataSchema);
      if (!sheet) return { ok: false, error: BROKEN };
      const { held: _, ...used } = answers;
      void _;
      await tx.storeClient.update({ where: { id: clientId }, data: { data: sealJson("client", storeId, clientId, mergeAnswers(sheet, used, slotDay(now, 0, storeZone(row!.store.state)))) } });
      await tx.clientIntake.update({ where: { id }, data: { data: sealJson("intake", storeId, id, used), seenAt: row!.seenAt ?? now } });
      return { ok: true, id };
    }),
  );
}

export type IntakeView = {
  /** o link que ela mandou e está valendo agora. O que o cliente abriu no pedido não aparece: não foi ela que mandou */
  link: { id: string; expiresAt: Date } | null;
  /** as respostas que ela ainda não viu ou, sem nenhuma, as últimas (`seen`). `answers` null: a cifra não abriu */
  fresh: { id: string; doneAt: Date; seen: boolean; answers: IntakeData | null } | null;
  /** a pessoa já respondeu alguma vez */
  answered: boolean;
};

export async function intakeOf(storeId: string, clientId: string, now = new Date()): Promise<IntakeView> {
  const rows = await quiet("ver o que o paciente preencheu", () => db.clientIntake.findMany({ where: { storeId, clientId }, orderBy: { createdAt: "desc" } }));
  const link = rows.find((r) => r.tokenHash !== null && r.expiresAt > now && r.data === null);
  const done = rows.filter((r) => r.doneAt !== null);
  // as de uma consulta que a agenda ainda não sabe de quem é não são desta pessoa
  const shown = done.map((r) => ({ ...r, answers: r.data === null ? null : openJson("intake", storeId, r.id, r.data, intakeDataSchema) })).filter((r) => !r.answers?.loose);
  const fresh = shown.find((r) => r.seenAt === null) ?? shown[0];
  return {
    link: link ? { id: link.id, expiresAt: link.expiresAt } : null,
    fresh: fresh ? { id: fresh.id, doneAt: fresh.doneAt!, seen: fresh.seenAt !== null, answers: fresh.answers } : null,
    answered: shown.length > 0,
  };
}

/** Há respostas presas a esta ficha que são de uma consulta ainda sem dono: apagar a ficha levaria as de outra pessoa */
export async function waitingAnswers(storeId: string, clientId: string): Promise<boolean> {
  const rows = await quiet("ver as respostas à espera", () => db.clientIntake.findMany({ where: { storeId, clientId, doneAt: { not: null }, data: { not: null } }, select: { id: true, data: true } }));
  return rows.some((r) => openJson("intake", storeId, r.id, r.data!, intakeDataSchema)?.loose);
}

/**
 * A consulta do app que ainda pode ser adiantada: aceita, com hora marcada que não passou, e sem resposta por este pedido.
 * Só o pedido e a loja contam: o convite não pode dizer se há ficha, nem se está completa. Quem chama já conferiu que o
 * pedido é de quem está vendo (getTrackedOrder).
 */
export async function orderIntake(orderId: string, now = new Date()): Promise<{ storeId: string; clientId: string | null } | null> {
  if (!clientsReady()) return null;
  const o = await quiet("ver a consulta do pedido", () =>
    db.order.findFirst({
      where: { id: orderId, channel: "APP", status: { in: ["ACCEPTED", "READY"] }, store: { ...SENDS, clientsTermsAt: { not: null } } },
      select: { storeId: true, clientId: true, preferredSlot: true, customerPhone: true, store: { select: { state: true } } },
    }),
  );
  const slot = parseSlot(o?.preferredSlot);
  if (!o || slot?.time === undefined || !phoneKey(o.customerPhone) || slotPassed(slot, now, storeZone(o.store.state))) return null;
  if (await quiet("ver se já respondeu", () => db.clientIntake.count({ where: { storeId: o.storeId, ...ofOrder(orderId), doneAt: { not: null } } }))) return null;
  return { storeId: o.storeId, clientId: o.clientId };
}

/* ------------------------------ página do paciente ------------------------------ */

async function findLink(id: string, token: string, now: Date) {
  if (!clientsReady() || !/^[\w-]{43}$/.test(token) || !/^[\w-]{1,64}$/.test(id)) return null;
  const where = { id, tokenHash: linkHash(token), doneAt: null, expiresAt: { gt: now }, store: { ...SENDS, clientsTermsAt: { not: null } } } satisfies Prisma.ClientIntakeWhereInput;
  const row = await quiet("abrir o link da ficha", () => db.clientIntake.findFirst({ where, select: { storeId: true, clientId: true, data: true, client: { select: { name: true, phone: true, data: true, archivedAt: true } }, store: { select: { proName: true, state: true } } } }));
  if (!row) return null;
  const { storeId, clientId, client } = row;
  const today = slotDay(now, 0, storeZone(row.store.state));
  const link = { where: { ...where, clientId, data: row.data }, storeId, clientId, pro: row.store.proName ?? "", today };
  if (row.data === null) {
    if (client.archivedAt) return null;
    const sheet = openJson("client", storeId, clientId, client.data, clientDataSchema);
    return { ...link, order: null, loose: false, of: sheet && careOf(client, sheet, today) };
  }
  const { order = "", loose = false } = openJson("intake", storeId, id, row.data, fromOrder) ?? {};
  // o pedido foi cancelado ou não é mais desta ficha: o link que saiu dele para
  const still = { id: order, storeId, status: { not: "CANCELLED" }, OR: [{ clientId }, ...(loose ? [{ clientId: null }] : [])] } satisfies Prisma.OrderWhereInput;
  if (!(await quiet("conferir o pedido do link", () => db.order.count({ where: still })))) return null;
  // nada da ficha: quem fez o pedido pode não ser a pessoa dela
  return { ...link, order, loose, of: null };
}

/** Tudo o que a página recebe: de quem é o link, o dia de hoje na loja e, no link que a profissional mandou ao responsável, o primeiro nome da pessoa */
export async function peekIntake(id: string, token: string, now = new Date()): Promise<{ pro: string; today: string; of: string | null } | null> {
  const link = await findLink(id, token, now);
  return link && { pro: link.pro, today: link.today, of: link.of };
}

export type IntakeInput = Partial<Omit<z.input<ReturnType<typeof intakeFormSchema>>, "consent">> & { consent: boolean };
export type SentIntake = { state: "ok" | "gone" | "wait" } | { state: "invalid"; errors: Record<string, string[]> };

export async function submitIntake(id: string, token: string, input: IntakeInput, ip: string, now = new Date()): Promise<SentIntake> {
  if (!(await rateLimit(`intake-ip:${ip}`, IP_MAX, IP_WINDOW_SEC)).ok) return { state: "wait" };
  if (!(await findLink(id, token, now))) return { state: "gone" };
  if (!(await rateLimit(`intake:${id}`, TRIES_MAX, LINK_DAYS * DAY_SEC)).ok) return { state: "wait" };
  // a agenda pode ter ligado a consulta a outra ficha bem agora: confere e tenta mais uma vez
  const first = await keepAnswers(id, token, input, now);
  return first.state === "gone" ? keepAnswers(id, token, input, now) : first;
}

async function keepAnswers(id: string, token: string, input: IntakeInput, now: Date): Promise<SentIntake> {
  const link = await findLink(id, token, now);
  if (!link) return { state: "gone" };
  const read = intakeFormSchema(link.today, link.of !== null).safeParse(input);
  if (!read.success) return { state: "invalid", errors: zodErrors(read.error) };
  const { birth, sex, goal, guardian, consent: _, ...about } = read.data;
  void _;
  const { storeId, clientId, where, today, order, loose } = link;
  const answers: IntakeData = { v: 1, birth, sex: sex || null, goal, guardian, about, consent: { at: now.toISOString(), text: consentText(link.of !== null || isMinor(birth, today)) } };
  return quiet("guardar as respostas", () =>
    db.$transaction(async (tx): Promise<SentIntake> => {
      const client = await lockClient(tx, storeId, clientId);
      const sheet = client && openJson("client", storeId, clientId, client.data, clientDataSchema);
      // ficha que não abre não é gravada por cima: as respostas também ficam guardadas à parte
      const direct = sheet && !loose && !otherPerson(sheet, answers) && (order === null || (sheet.auto === order && untouched(sheet)));
      if (order === null && client?.archivedAt) return { state: "gone" };
      // conferido de novo com a ficha travada: o segundo envio igual, o cancelado e o que mudou de ficha param aqui
      const { count } = await tx.clientIntake.updateMany({ where, data: { tokenHash: null, doneAt: now, data: sealJson("intake", storeId, id, direct ? answers : { ...answers, held: true, ...(loose && { loose }) }) } });
      if (!client || !count) return { state: "gone" };
      if (direct) await tx.storeClient.update({ where: { id: clientId }, data: { data: sealJson("client", storeId, clientId, mergeAnswers(sheet, answers, today)) } });
      return { state: "ok" };
    }),
  );
}
