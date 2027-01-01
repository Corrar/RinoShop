import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { addDays } from "@/lib/calendar-grid";
import { OPEN_ORDER_STATUS } from "@/lib/constants";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { normalize, phoneDigits } from "@/lib/utils";
import { isMinor } from "./intake-text";
import { phoneKey, samePerson } from "./same-person";
import { openJson, sealJson } from "./secret";
import {
  assessmentCore,
  assessmentSchema,
  clientDataSchema,
  MAX_CLIENTS,
  MAX_FIXES,
  MAX_RECORDS,
  planCore,
  planSchema,
  type Assessment,
  type AssessmentInput,
  type ClientData,
  type ClientFull,
  type ClientRow,
  type Plan,
  type PlanInput,
  type RecordKind,
  type RecordOf,
} from "./types";

/**
 * Fichas de pacientes. Toda função recebe a loja de quem está logado e só enxerga o que é dela:
 * quem chama passou por requireMerchant. Nada daqui vai para IA, aviso, e-mail ou registro de erro.
 * Toda consulta a StoreClient leva `light: false`: as fichas curtas da área Clientes são de light.ts.
 */

/** Erro do banco pode trazer a linha inteira na mensagem: aqui ele vira só o nome do passo e o código */
export async function quiet<T>(step: string, run: () => Promise<T>): Promise<T> {
  try {
    return await retryLockConflict(run);
  } catch (e) {
    throw new Error(`Pacientes: ${step} falhou (${(e as { code?: string })?.code ?? (e instanceof Error ? e.name : "erro")}).`);
  }
}

/** Suspensa, recusada ou removida, a loja não manda link nem recebe resposta de paciente. Ler e baixar as fichas não passa por aqui */
export const SENDS = { status: { in: ["PENDING", "ACTIVE"] }, deletedAt: null } satisfies Prisma.StoreWhereInput;
export const NO_LINKS = "Com a loja suspensa ou recusada, não dá para enviar links.";
export const canSend = async (tx: Prisma.TransactionClient, storeId: string): Promise<boolean> => (await tx.store.count({ where: { id: storeId, ...SENDS } })) > 0;

/**
 * De cada ficha, os pedidos do app em que o lembrete de retorno sai: só os da conta da última consulta concluída ou, sem
 * conta, só ela. Quem marcou com o nome e o telefone de outra pessoa não prova quem é, e não recebe o lembrete dela.
 */
export async function returnOrders(storeId: string, clientIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!clientIds.length) return out;
  const rows = await db.order.findMany({
    where: { storeId, clientId: { in: clientIds }, channel: "APP", status: { in: ["ACCEPTED", "READY", "COMPLETED"] }, store: { status: "ACTIVE", deletedAt: null } },
    orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: { id: true, clientId: true, userId: true, status: true, returnRemindedAt: true, _count: { select: { watches: true } } },
  });
  for (const id of clientIds) {
    const mine = rows.filter((o) => o.clientId === id);
    const last = mine.find((o) => o.status === "COMPLETED");
    const to = last ? mine.filter((o) => (o.id === last.id || (last.userId !== null && o.userId === last.userId)) && !o.returnRemindedAt && o._count.watches > 0) : [];
    if (to.length) out.set(id, to.map((o) => o.id));
  }
  return out;
}
const EMPTY: ClientData = clientDataSchema.parse({});
const ROW = { id: true, name: true, phone: true, returnOn: true, lastSeenOn: true, calledOn: true, archivedAt: true } as const;
type RowRaw = { id: string; name: string; phone: string; returnOn: string | null; lastSeenOn: string | null; calledOn: string | null; archivedAt: Date | null };
const toRow = ({ archivedAt, ...r }: RowRaw): ClientRow => ({ ...r, archived: archivedAt !== null });

/** `q`: parte do nome (sem acento) ou do telefone. `back` (hoje): só quem é para chamar de volta */
export async function listClients(storeId: string, { q = "", archived = false, back }: { q?: string; archived?: boolean; back?: string } = {}): Promise<ClientRow[]> {
  const rows = await quiet("listar", () =>
    back ? toCallBack(storeId, back) : db.storeClient.findMany({ where: { storeId, light: false, archivedAt: archived ? { not: null } : null }, select: ROW, orderBy: { name: "asc" }, take: MAX_CLIENTS }),
  );
  const words = normalize(q).split(/\s+/).filter(Boolean);
  const digits = q.replace(/\D/g, "");
  return rows.filter((r) => (digits.length >= 4 && r.phone.includes(digits)) || words.every((w) => normalize(r.name).includes(w))).map(toRow);
}

/** Chamado, sai da fila por estes dias */
const CALL_PAUSE = 7;

/**
 * Quem é para chamar de volta hoje: passou da data, não marcou, não veio e não foi chamado há pouco. Lista, Início,
 * resumo do dia e aviso saem daqui. No dia e no seguinte, quem recebe o lembrete no aparelho (returnOrders) fica com a
 * rotina (lib/return-reminder.ts) e não entra na fila; com `auto`, vêm só esses.
 */
export async function toCallBack(storeId: string, today: string, { auto = false }: { auto?: boolean } = {}): Promise<RowRaw[]> {
  const due = await owedReturn(storeId, today, {
    returnOn: { lte: today },
    // o chamado de um retorno antigo não vale para o novo
    OR: [{ calledOn: null }, { calledOn: { lt: addDays(today, -CALL_PAUSE) } }, { calledOn: { lt: db.storeClient.fields.returnOn } }],
  });
  const waits = (c: RowRaw) => auto || c.returnOn! >= addDays(today, -1);
  const told = await returnOrders(storeId, due.filter(waits).map((c) => c.id));
  return due.filter((c) => (auto ? told.has(c.id) : !waits(c) || !told.has(c.id)));
}

/** Esta pessoa ainda tem de voltar? A mesma conta da fila, também para a data que não chegou e para quem já foi chamado */
export const owesReturn = async (storeId: string, id: string, today: string): Promise<boolean> => (await quiet("ver o retorno", () => owedReturn(storeId, today, { id }))).length > 0;

/** A regra do retorno, num lugar só: tem data, não marcou e não veio depois da última avaliação */
async function owedReturn(storeId: string, today: string, which: Prisma.StoreClientWhereInput): Promise<RowRaw[]> {
  const people = await db.storeClient.findMany({
    where: {
      storeId,
      light: false,
      archivedAt: null,
      returnOn: { not: null },
      visits: { none: { status: "BOOKED", slot: { gte: today } } },
      orders: { none: { status: { in: OPEN_ORDER_STATUS }, preferredSlot: { gte: today } } },
      AND: which,
    },
    select: {
      ...ROW,
      visits: { where: { status: { in: ["BOOKED", "DONE"] } }, orderBy: { slot: "desc" }, take: 1, select: { slot: true } },
      // o que a loja nunca aceitou não é vinda, mesmo com a hora passada
      orders: { where: { status: { notIn: ["CANCELLED", "NEW"] }, preferredSlot: { not: null } }, orderBy: { preferredSlot: "desc" }, take: 1, select: { preferredSlot: true } },
    },
    orderBy: [{ returnOn: "asc" }, { name: "asc" }],
    take: MAX_CLIENTS,
  });
  if (!people.length) return [];
  const asked = await askedAlready(storeId, today);
  return people.flatMap(({ visits, orders, ...c }) => {
    // a consulta já passou, sem avaliação lançada: veio. Quem faltou, a agenda marca, e volta para cá
    const came = [visits[0]?.slot, orders[0]?.preferredSlot].some((slot) => slot && (c.lastSeenOn ? slot.slice(0, 10) > c.lastSeenOn : slot.slice(0, 10) >= c.returnOn!));
    return came || asked(c) ? [] : [c];
  });
}

/**
 * Marcou sozinho pelo app e a loja ainda não aceitou: o pedido não está ligado à ficha, e a pessoa não é para chamar. O
 * aceito sem ficha, a agenda pergunta de quem é. Vale para o retorno e para quem está com o acompanhamento acabando.
 */
export async function askedAlready(storeId: string, today: string): Promise<(c: { id: string; name: string; phone: string }) => boolean> {
  const loose = await db.order.findMany({ where: { storeId, clientId: null, status: "NEW", preferredSlot: { gte: today } }, select: { id: true, createdAt: true, customerName: true, customerPhone: true } });
  const refused = await refusedBy(db, storeId, loose);
  return (c) => loose.some((o) => !refused.get(o.id)?.includes(c.id) && samePerson(c, { name: o.customerName, phone: o.customerPhone }));
}

export async function getClient(storeId: string, id: string, tx: Prisma.TransactionClient = db): Promise<ClientFull | null> {
  const r = await quiet("abrir a ficha", () => tx.storeClient.findFirst({ where: { id, storeId, light: false }, select: { ...ROW, data: true, createdAt: true } }));
  if (!r) return null;
  const data = openJson("client", storeId, r.id, r.data, clientDataSchema);
  return { ...toRow({ id: r.id, name: r.name, phone: r.phone, returnOn: r.returnOn, lastSeenOn: r.lastSeenOn, calledOn: r.calledOn, archivedAt: r.archivedAt }), data: data ?? EMPTY, broken: data === null, createdAt: r.createdAt };
}

export type ClientInput = { name: string; phone: string; data: ClientData };
export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

/** O formulário de antes não apaga o que entrou na ficha depois de ele abrir: campo que estava vazio e continua vazio fica como está agora */
function keepNew(now: ClientInput, form: ClientInput, blank: ReadonlySet<string>): ClientInput {
  const pick = <T>(key: string, next: T, was: T): T => next || !blank.has(key) ? next : was;
  const { data: a } = now;
  const { data: b } = form;
  const sex = pick("sex", b.sex, a.sex);
  const phone = pick("phone", form.phone, now.phone);
  const guardian = { name: pick("guardianName", b.guardian?.name ?? "", a.guardian?.name ?? ""), phone: pick("guardianPhone", b.guardian?.phone ?? "", a.guardian?.phone ?? "") };
  const about = Object.fromEntries(Object.entries(b.about).map(([k, v]) => [k, pick(k, v, a.about[k as keyof ClientData["about"]])])) as ClientData["about"];
  return {
    ...form,
    phone,
    data: { ...b, notOrders: a.notOrders, phoneFrom: phone === now.phone ? a.phoneFrom : undefined, birth: pick("birth", b.birth, a.birth), sex, goal: pick("goal", b.goal, a.goal), pregnant: b.pregnant && sex !== "M", guardian: guardian.name || guardian.phone ? guardian : null, about },
  };
}

/** Cria (sem `id`) ou muda a ficha. Ficha que não abre não é gravada por cima. `blank`: o que estava vazio quando o formulário abriu (blankFields) */
export async function saveClient(storeId: string, input: ClientInput, id?: string, blank: readonly string[] = []): Promise<SaveResult> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) return { ok: false, error: "Escreva o nome do paciente." };
  const phone = input.phone.replace(/\D/g, "").slice(0, 13);
  const data = clientDataSchema.safeParse(input.data);
  if (!data.success) return { ok: false, error: "Confira os dados da ficha." };
  return quiet("guardar a ficha", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      if (!id) {
        // a trava na loja segura o teto com dois aparelhos ao mesmo tempo
        await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
        if ((await tx.storeClient.count({ where: { storeId, light: false } })) >= MAX_CLIENTS) return { ok: false, error: `Você já tem ${MAX_CLIENTS} fichas, que é o limite.` };
        const newId = randomUUID();
        await tx.storeClient.create({ data: { id: newId, storeId, name, phone, data: sealJson("client", storeId, newId, data.data) } });
        return { ok: true, id: newId };
      }
      const now = await lockClient(tx, storeId, id);
      if (!now) return { ok: false, error: "Não achei essa ficha." };
      const sheet = openJson("client", storeId, id, now.data, clientDataSchema);
      if (!sheet) return { ok: false, error: BROKEN };
      const next = keepNew({ ...now, data: sheet }, { name, phone, data: data.data }, new Set(blank));
      await tx.storeClient.update({ where: { id }, data: { name, phone: next.phone, data: sealJson("client", storeId, id, next.data) } });
      return { ok: true, id };
    }),
  );
}
export const BROKEN = "Esta ficha não abriu. Para não perder o que está nela, não dá para gravar agora. Fale com o suporte.";

/** Trava a ficha e lê de novo. Quem muda avaliação, plano ou retorno passa por aqui primeiro */
export async function lockClient(tx: Prisma.TransactionClient, storeId: string, id: string) {
  await tx.$queryRaw`SELECT 1 FROM "StoreClient" WHERE "id" = ${id} AND "storeId" = ${storeId} FOR UPDATE`;
  return tx.storeClient.findFirst({ where: { id, storeId, light: false } });
}

export type NearClient = { id: string; name: string; phone: string; archivedAt: Date | null; /** o telefone dela, o do responsável por ela, ou só o nome completo */ by: "phone" | "guardian" | "name" };

/**
 * Fichas que podem ser destas pessoas, na mesma ordem: as com o telefone e, entre as sem telefone, as que têm este
 * número no responsável ou o mesmo nome completo. É a lista que a agenda oferece e a que impede uma ficha repetida.
 */
export async function nearClients(tx: Prisma.TransactionClient, storeId: string, people: readonly { name: string; phone: string }[]): Promise<NearClient[][]> {
  if (!people.length) return [];
  const ends = [...new Set(people.flatMap((p) => phoneKey(p.phone)?.slice(-8) ?? []))];
  const rows = await quiet("procurar a ficha", () =>
    tx.storeClient.findMany({ where: { storeId, light: false, OR: [{ phone: "" }, ...ends.map((e) => ({ phone: { endsWith: e } }))] }, select: { id: true, name: true, phone: true, archivedAt: true, data: true }, orderBy: { name: "asc" } }),
  );
  const all = rows.map(({ data, ...c }) => ({ c, name: normalize(c.name), key: phoneKey(c.phone), guardian: c.phone ? null : phoneKey(openJson("client", storeId, c.id, data, clientDataSchema)?.guardian?.phone ?? "") }));
  return people.map((p) => {
    const [key, name] = [phoneKey(p.phone), normalize(p.name)];
    const by = (how: NearClient["by"], is: (r: (typeof all)[number]) => boolean) => all.filter(is).map((r) => ({ ...r.c, by: how }));
    return [
      ...by("phone", (r) => key !== null && r.key === key),
      ...by("guardian", (r) => key !== null && r.guardian === key),
      ...by("name", (r) => !r.c.phone && name !== "" && r.name === name && (key === null || r.guardian !== key)),
    ];
  });
}

type LinkedOrder = { id: string; customerPhone: string };

/** O número já é de outra ficha da loja? Mãe e filho, casal, irmãos: com duas fichas no mesmo número, a consulta de nenhuma se liga mais sozinha */
async function takenPhone(tx: Prisma.TransactionClient, storeId: string, clientId: string, key: string): Promise<boolean> {
  const rows = await tx.storeClient.findMany({ where: { storeId, light: false, id: { not: clientId }, phone: { endsWith: key.slice(-8) } }, select: { phone: true } });
  return rows.some((r) => phoneKey(r.phone) === key);
}

/**
 * A consulta do app foi ligada a esta ficha. Sem telefone, ela fica com o do pedido (`fill`), menos quando o número já é de
 * outra ficha e em ficha de menor: costuma ser do responsável. Quem chama já travou a loja.
 */
export async function orderLinked(tx: Prisma.TransactionClient, storeId: string, clientId: string, order: LinkedOrder, fill = true, now = new Date()): Promise<void> {
  const client = await lockClient(tx, storeId, clientId);
  const sheet = client && openJson("client", storeId, clientId, client.data, clientDataSchema);
  if (!sheet) return;
  const key = phoneKey(order.customerPhone);
  const complete = fill && !client.phone && key !== null && !isMinor(sheet.birth, now.toISOString().slice(0, 10)) && phoneKey(sheet.guardian?.phone ?? "") !== key && !(await takenPhone(tx, storeId, clientId, key));
  const others = sheet.notOrders?.filter((id) => id !== order.id);
  if (!complete && others?.length === sheet.notOrders?.length) return;
  const data = { ...sheet, notOrders: others?.length ? others : undefined, ...(complete && { phoneFrom: order.id }) };
  await tx.storeClient.update({ where: { id: clientId }, data: { data: sealJson("client", storeId, clientId, data), ...(complete && { phone: phoneDigits(order.customerPhone).slice(0, 13) }) } });
}

/** "Não é esta pessoa": o número deste pedido sai, se veio de uma ligação (desta ou de outra com o mesmo número), e a ficha lembra, para este pedido não se ligar sozinho de novo. Devolve se o número saiu: quem chama avisa */
export async function orderUnlinked(tx: Prisma.TransactionClient, storeId: string, clientId: string, order: LinkedOrder): Promise<boolean> {
  const client = await lockClient(tx, storeId, clientId);
  const sheet = client && openJson("client", storeId, clientId, client.data, clientDataSchema);
  if (!sheet) return false;
  const theirs = sheet.phoneFrom !== undefined && phoneKey(client.phone) === phoneKey(order.customerPhone);
  const data = { ...sheet, phoneFrom: theirs || sheet.phoneFrom === order.id ? undefined : sheet.phoneFrom, notOrders: [...(sheet.notOrders ?? []).filter((id) => id !== order.id), order.id].slice(-50) };
  await tx.storeClient.update({ where: { id: clientId }, data: { data: sealJson("client", storeId, clientId, data), ...(theirs && { phone: "" }) } });
  return theirs && client.phone !== "";
}

/** Marca do pedido cuja ficha ela apagou: fica nos eventos da loja, porque a da ficha some com ela. Só o código do pedido */
const REFUSED = "CLIENT_REFUSED";

/** De cada um destes pedidos, as fichas de que ela disse "Não é esta pessoa" (lista vazia: a ficha foi apagada). A marca muda a ficha: basta olhar as mudadas depois do pedido */
export async function refusedBy(tx: Prisma.TransactionClient, storeId: string, orders: readonly { id: string; createdAt: Date }[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!orders.length) return out;
  const since = new Date(Math.min(...orders.map((o) => o.createdAt.getTime())));
  const rows = await tx.storeClient.findMany({ where: { storeId, light: false, updatedAt: { gte: since } }, select: { id: true, data: true } });
  const ids = new Set(orders.map((o) => o.id));
  for (const e of await tx.storeEvent.findMany({ where: { storeId, type: REFUSED, refId: { in: [...ids] } }, select: { refId: true } })) out.set(e.refId!, []);
  for (const r of rows) for (const id of openJson("client", storeId, r.id, r.data, clientDataSchema)?.notOrders ?? []) if (ids.has(id)) out.set(id, [...(out.get(id) ?? []), r.id]);
  return out;
}

export async function setArchived(storeId: string, id: string, archived: boolean): Promise<boolean> {
  return (await quiet("arquivar", () => db.storeClient.updateMany({ where: { id, storeId, light: false }, data: { archivedAt: archived ? new Date() : null } }))).count > 0;
}

export async function setReturnOn(storeId: string, id: string, returnOn: string | null): Promise<boolean> {
  return (await quiet("marcar o retorno", () => db.storeClient.updateMany({ where: { id, storeId, light: false }, data: { returnOn } }))).count > 0;
}

/** Foi chamado hoje. Quem não tem mais retorno nem acompanhamento valendo (já saiu da fila) não muda */
export async function setCalled(storeId: string, id: string, today: string): Promise<boolean> {
  return (await quiet("anotar o chamado", () => db.storeClient.updateMany({ where: { id, storeId, light: false, OR: [{ returnOn: { not: null } }, { plans: { some: { endedAt: null } } }] }, data: { calledOn: today } }))).count > 0;
}

/**
 * Só some ficha sem nenhuma avaliação, plano, relatório, resposta do paciente ou acompanhamento valendo: o resto a profissional tem de guardar, e
 * vai para o arquivo. Os pedidos em aberto que eram dela, ou que ela recusou, não fazem nascer outra sozinhos.
 */
export async function removeEmptyClient(storeId: string, id: string, also: Prisma.StoreClientWhereInput = {}): Promise<boolean> {
  return quiet("apagar", () =>
    db.$transaction(async (tx) => {
      // a loja travada, como em quem liga a consulta
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
      const client = await lockClient(tx, storeId, id);
      if (!client) return false;
      const refused = openJson("client", storeId, id, client.data, clientDataSchema)?.notOrders ?? [];
      const orders = await tx.order.findMany({ where: { storeId, status: { in: OPEN_ORDER_STATUS }, OR: [{ clientId: id }, { id: { in: refused } }] }, select: { id: true } });
      const { count } = await tx.storeClient.deleteMany({ where: { AND: [{ id, storeId, light: false, records: { none: {} }, reports: { none: {} }, intakes: { none: { doneAt: { not: null } } }, plans: { none: { endedAt: null } } }, also] } });
      if (count && orders.length) await tx.storeEvent.createMany({ data: orders.map((o) => ({ storeId, type: REFUSED, refId: o.id })) });
      return count > 0;
    }),
  );
}

const FULL: Record<RecordKind, z.ZodType<Assessment | Plan>> = { NUTRI: assessmentSchema, PLAN: planSchema };
const CORE = { NUTRI: assessmentCore, PLAN: planCore } as const;

/** Do mais novo para o mais antigo. `voided`: inclui as anuladas. O que não abriu fica de fora e entra em `broken` */
export async function listRecords<K extends RecordKind>(storeId: string, clientId: string, kind: K, { voided = false }: { voided?: boolean } = {}, tx: Prisma.TransactionClient = db): Promise<{ records: RecordOf<K>[]; broken: number }> {
  const rows = await quiet("ler o histórico", () =>
    tx.clientRecord.findMany({ where: { storeId, clientId, kind }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: MAX_RECORDS }),
  );
  const records: RecordOf<K>[] = [];
  let broken = 0;
  for (const r of rows) {
    const data = openJson("record", storeId, r.id, r.data, FULL[kind]);
    if (!data) broken++;
    else if (voided || !data.voidedAt) records.push({ id: r.id, clientId, day: r.day, createdAt: r.createdAt, updatedAt: r.updatedAt, kind, data } as RecordOf<K>);
  }
  return { records, broken };
}

/** O dia da avaliação mais nova que ainda vale */
async function lastSeen(tx: Prisma.TransactionClient, storeId: string, clientId: string): Promise<string | null> {
  const rows = await tx.clientRecord.findMany({ where: { storeId, clientId, kind: "NUTRI" }, orderBy: { day: "desc" }, select: { id: true, day: true, data: true } });
  return rows.find((r) => openJson("record", storeId, r.id, r.data, assessmentSchema)?.voidedAt === null)?.day ?? null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Gestação e sexo do dia ficam na própria avaliação. Na correção, valem os que já estavam nela; dobras medidas de novo levam o sexo de agora */
function stamped(data: z.output<typeof assessmentCore> | z.output<typeof planCore>, was: Assessment | Plan | null, sheet: ClientData) {
  if (!("weightG" in data)) return data;
  const old = was && "weightG" in was ? was : null;
  const folds = old?.fat?.method === "JP3" ? old.fat : null;
  const fat = data.fat?.method === "JP3" ? { ...data.fat, sex: folds && same(folds.folds, data.fat.folds) ? (folds.sex ?? sheet.sex) : sheet.sex } : data.fat;
  return { ...data, fat, pregnant: old ? (old.pregnant ?? sheet.pregnant) : sheet.pregnant };
}

/**
 * Cria (sem `id`) ou corrige. A correção guarda a versão anterior.
 * `returnOn`: undefined não mexe no retorno; null tira. Só a consulta mais nova mexe nele.
 */
export async function saveRecord<K extends RecordKind>(
  storeId: string,
  clientId: string,
  input: { kind: K; day: string; data: K extends "NUTRI" ? AssessmentInput : PlanInput; returnOn?: string | null },
  id?: string,
  now = new Date(),
): Promise<SaveResult> {
  const parsed = CORE[input.kind].safeParse(input.data);
  if (!parsed.success || !/^\d{4}-\d{2}-\d{2}$/.test(input.day)) return { ok: false, error: "Confira os números antes de salvar." };
  return quiet("guardar a consulta", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      const client = await lockClient(tx, storeId, clientId);
      if (!client) return { ok: false, error: "Não achei essa ficha." };
      const sheet = openJson("client", storeId, clientId, client.data, clientDataSchema);
      if (!sheet) return { ok: false, error: BROKEN };
      const recordId = id ?? randomUUID();
      // consulta antiga lançada depois, ou correção: o retorno marcado é de outra mais nova
      const back = id || input.returnOn === undefined || (client.lastSeenOn && input.day < client.lastSeenOn) ? null : { was: client.returnOn, set: input.returnOn };
      if (id) {
        const old = await tx.clientRecord.findFirst({ where: { id, storeId, clientId, kind: input.kind } });
        if (!old) return { ok: false, error: "Não achei esse registro." };
        const was = openJson("record", storeId, id, old.data, FULL[input.kind]);
        if (!was) return { ok: false, error: BROKEN };
        if (was.history.length >= MAX_FIXES) return { ok: false, error: `Este registro chegou a ${MAX_FIXES} correções, que é o limite. Anule e lance de novo.` };
        const history = [...was.history, { at: now.toISOString(), day: old.day, was: CORE[input.kind].parse(was) }];
        const next = stamped(parsed.data, was, sheet);
        await tx.clientRecord.update({ where: { id }, data: { day: input.day, data: sealJson("record", storeId, id, { ...next, v: 1, history, voidedAt: was.voidedAt, back: was.back, visit: was.visit }) } });
      } else {
        if ((await tx.clientRecord.count({ where: { clientId } })) >= MAX_RECORDS) return { ok: false, error: "Este paciente chegou ao limite de registros." };
        await tx.clientRecord.create({
          data: { id: recordId, storeId, clientId, kind: input.kind, day: input.day, data: sealJson("record", storeId, recordId, { ...stamped(parsed.data, null, sheet), v: 1, history: [], voidedAt: null, back }) },
        });
      }
      await tx.storeClient.update({ where: { id: clientId }, data: { lastSeenOn: await lastSeen(tx, storeId, clientId), ...(back && { returnOn: back.set }) } });
      return { ok: true, id: recordId };
    }),
  );
}

/** Outro prazo escolhido na correção da avaliação mais nova. Ela passa a guardar o novo: anulada, ele sai junto (voidRecord) e o de antes volta */
export async function fixReturn(storeId: string, clientId: string, recordId: string, returnOn: string | null): Promise<void> {
  await quiet("mudar o retorno", () =>
    db.$transaction(async (tx) => {
      const client = await lockClient(tx, storeId, clientId);
      const old = client && (await tx.clientRecord.findFirst({ where: { id: recordId, storeId, clientId, kind: "NUTRI" }, select: { day: true, data: true } }));
      const data = old && openJson("record", storeId, recordId, old.data, assessmentSchema);
      if (!data || data.voidedAt || (client.lastSeenOn && old.day < client.lastSeenOn)) return;
      const back = { was: data.back ? data.back.was : client.returnOn, set: returnOn };
      await tx.clientRecord.update({ where: { id: recordId }, data: { data: sealJson("record", storeId, recordId, { ...data, back }) } });
      await tx.storeClient.update({ where: { id: clientId }, data: { returnOn } });
    }),
  );
}

/**
 * A consulta que a avaliação anulada concluiu volta a como estava, se nenhuma outra vale por ela; desfazer conclui de novo.
 * Vale a que também a concluiu ou, lançada no mesmo dia sem consulta anotada (já estava concluída), a que foi refeita: ela
 * passa a guardar a consulta. Remarcada nesse meio-tempo, fica.
 */
async function returnVisit(tx: Prisma.TransactionClient, at: { storeId: string; clientId: string; id: string; day: string }, visit: NonNullable<Assessment["visit"]>, voided: boolean) {
  const { storeId, clientId, id } = at;
  if (voided) {
    const rows = await tx.clientRecord.findMany({ where: { storeId, clientId, kind: "NUTRI", id: { not: id } }, orderBy: { createdAt: "desc" }, select: { id: true, day: true, data: true } });
    const others = rows.flatMap((r) => {
      const data = openJson("record", storeId, r.id, r.data, assessmentSchema);
      return data?.voidedAt === null ? [{ ...r, data }] : [];
    });
    if (others.some((r) => r.data.visit?.id === visit.id)) return;
    const again = others.find((r) => !r.data.visit && [visit.slot.slice(0, 10), at.day].includes(r.day));
    if (again) return void (await tx.clientRecord.update({ where: { id: again.id }, data: { data: sealJson("record", storeId, again.id, { ...again.data, visit }) } }));
  }
  const [from, to] = voided ? ["DONE", visit.was] : [visit.was, "DONE"];
  await tx.storeVisit.updateMany({ where: { id: visit.id, storeId, clientId, slot: visit.slot, status: from }, data: { status: to } });
}

/** A avaliação conclui esta consulta (marcada ou anotada como falta, até o dia `today`) e guarda qual foi */
export async function concludeVisit(storeId: string, clientId: string, recordId: string, visitId: string, today: string): Promise<boolean> {
  return quiet("concluir a consulta", () =>
    db.$transaction(async (tx) => {
      await lockClient(tx, storeId, clientId);
      // a de outro dia à frente ainda vai acontecer
      const v = await tx.storeVisit.findFirst({ where: { id: visitId, storeId, clientId, status: { in: ["BOOKED", "MISSED"] }, slot: { lt: addDays(today, 1) } }, select: { status: true, slot: true } });
      if (!v || !(await tx.storeVisit.updateMany({ where: { id: visitId, status: v.status, slot: v.slot }, data: { status: "DONE" } })).count) return false;
      const r = await tx.clientRecord.findFirst({ where: { id: recordId, storeId, clientId, kind: "NUTRI" }, select: { data: true } });
      const data = r && openJson("record", storeId, recordId, r.data, assessmentSchema);
      if (data && !data.visit) await tx.clientRecord.update({ where: { id: recordId }, data: { data: sealJson("record", storeId, recordId, { ...data, visit: { id: visitId, was: v.status as "BOOKED" | "MISSED", slot: v.slot } }) } });
      return true;
    }),
  );
}

/** Lançada na ficha errada: sai das contas e do relatório, mas continua guardada */
export async function voidRecord(storeId: string, clientId: string, id: string, voided: boolean, now = new Date()): Promise<SaveResult> {
  return quiet("anular", () =>
    db.$transaction(async (tx): Promise<SaveResult> => {
      const client = await lockClient(tx, storeId, clientId);
      if (!client) return { ok: false, error: "Não achei essa ficha." };
      const old = await tx.clientRecord.findFirst({ where: { id, storeId, clientId } });
      if (!old) return { ok: false, error: "Não achei esse registro." };
      const kind = old.kind as RecordKind;
      const was = openJson("record", storeId, id, old.data, FULL[kind]);
      if (!was) return { ok: false, error: BROKEN };
      await tx.clientRecord.update({ where: { id }, data: { data: sealJson("record", storeId, id, { ...was, voidedAt: voided ? now.toISOString() : null }) } });
      const changed = voided !== (was.voidedAt !== null);
      // o retorno que ela marcou sai junto, se ainda for o dela; desfazer põe de volta
      const [from, to] = was.back ? (voided ? [was.back.set, was.back.was] : [was.back.was, was.back.set]) : [];
      const back = from !== undefined && client.returnOn === from && changed ? { returnOn: to } : {};
      if (changed && was.visit) await returnVisit(tx, { storeId, clientId, id, day: old.day }, was.visit, voided);
      await tx.storeClient.update({ where: { id: clientId }, data: { lastSeenOn: await lastSeen(tx, storeId, clientId), ...back } });
      // pode ser medida de outra pessoa: o link que já foi enviado para de abrir
      if (voided) await tx.clientReport.updateMany({ where: { storeId, clientId, tokenHash: { not: null } }, data: { tokenHash: null } });
      return { ok: true, id };
    }),
  );
}
