import "server-only";
import { Prisma } from "@prisma/client";
import { dayEnd, dayStart, localDayKey } from "./dates";
import { db } from "./db";
import type { CashInput } from "./store-cash-input";
import { cashTotals, monthInfo, type AppDay, type CashEntry, type CashTotals } from "./store-cash-rules";
import type { StoreZone } from "./store-zone";

/**
 * Caixa da loja no banco. Toda consulta vai pelo `storeId` que a sessão diz, e nunca por um id solto: com o id da
 * anotação de outra loja, nada é lido, mudado nem apagado.
 */
export class CashError extends Error {}

/** passou disto no mês é engano ou robô, e a tela não mostraria tudo */
export const MONTH_MAX = 1000;
const GONE = "Esta anotação não existe mais.";

/** Concluídos no período, no relógio da loja. Pedido antigo sem a hora da conclusão conta no dia em que chegou */
const doneBetween = (storeId: string, tz: StoreZone, from: string, to: string): Prisma.OrderWhereInput => {
  const range = { gte: dayStart(from, tz), lte: dayEnd(to, tz) };
  return { storeId, channel: "APP", status: "COMPLETED", OR: [{ completedAt: range }, { completedAt: null, createdAt: range }] };
};

/** O mês inteiro para a tela e a planilha: anotações (a última anotada no alto do dia) e os pedidos do app por dia */
export async function readCash(storeId: string, tz: StoreZone, { from, to }: { from: string; to: string }): Promise<{ entries: CashEntry[]; app: AppDay[] }> {
  const [entries, orders] = await Promise.all([
    db.storeCashEntry.findMany({
      where: { storeId, day: { gte: from, lte: to } },
      orderBy: [{ day: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { id: true, kind: true, amount: true, label: true, day: true },
    }),
    db.order.findMany({ where: doneBetween(storeId, tz, from, to), select: { total: true, completedAt: true, createdAt: true } }),
  ]);
  const days = new Map<string, AppDay>();
  for (const o of orders) {
    const day = localDayKey(o.completedAt ?? o.createdAt, tz);
    const d = days.get(day) ?? { day, orders: 0, total: 0, unpriced: 0 };
    days.set(day, { day, orders: d.orders + 1, total: d.total + o.total, unpriced: d.unpriced + (o.total > 0 ? 0 : 1) });
  }
  return { entries, app: [...days.values()] };
}

/** O mês de agora em quatro números, para as outras telas. `entries`: quantas anotações a pessoa fez (sem os pedidos do app) */
export async function monthCash(storeId: string, tz: StoreZone, now = new Date()): Promise<CashTotals & { entries: number }> {
  const today = localDayKey(now, tz);
  const { from, to } = monthInfo(today.slice(0, 7), today);
  const [noted, orders] = await Promise.all([
    db.storeCashEntry.groupBy({ by: ["kind"], where: { storeId, day: { gte: from, lte: to } }, _sum: { amount: true }, _count: { _all: true } }),
    db.order.aggregate({ where: doneBetween(storeId, tz, from, to), _sum: { total: true } }),
  ]);
  return {
    ...cashTotals(noted.map((n) => ({ kind: n.kind, amount: n._sum.amount ?? 0 })), [{ total: orders._sum.total ?? 0 }]),
    entries: noted.reduce((n, g) => n + g._count._all, 0),
  };
}

/** Anota. A mesma `idemKey` outra vez (a resposta se perdeu no caminho) corrige a linha que já entrou, sem anotar de novo */
export async function addCash(storeId: string, data: CashInput, idemKey: string): Promise<void> {
  const month = data.day.slice(0, 7);
  if ((await db.storeCashEntry.count({ where: { storeId, day: { gte: `${month}-01`, lte: `${month}-31` } } })) >= MONTH_MAX) throw new CashError(`Este mês já tem ${MONTH_MAX} anotações. Junte as pequenas numa só.`);
  try {
    await db.storeCashEntry.create({ data: { ...data, storeId, idemKey } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    await db.storeCashEntry.updateMany({ where: { storeId, idemKey }, data });
  }
}

/** `seen`: o que a tela mostrava. Se outro aparelho já corrigiu, esta não passa por cima */
export async function changeCash(storeId: string, id: string, data: CashInput, seen?: CashInput): Promise<void> {
  const { count } = await db.storeCashEntry.updateMany({ where: { ...seen, id, storeId }, data });
  if (!count) throw new CashError(seen && (await db.storeCashEntry.count({ where: { id, storeId } })) ? "Esta anotação mudou em outro aparelho. Recarregue a página." : GONE);
}

/** Apagar o que já saiu também está certo: dois toques não viram erro */
export async function removeCash(storeId: string, id: string): Promise<void> {
  await db.storeCashEntry.deleteMany({ where: { id, storeId } });
}
