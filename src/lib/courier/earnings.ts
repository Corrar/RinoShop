import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { dayEnd, dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { servedCityBySlug } from "@/lib/served-cities";
import { STORE_ZONES, storeZone, zoneStoreWhere, type StoreZone } from "@/lib/store-zone";
import { careDone, kmFromEntry } from "./bike";
import { CARES, isCareKind, isKm, KM_MAX } from "./bike-text";
import { addDays, ENTRIES_PER_DAY, ENTRY_KINDS, ENTRY_MAX_CENTS, ENTRY_NOTE_MAX, hasKm, isEntryKind, periodRange, type DueLine, type EarningLine, type EarningsView, type EntryInput, type EntryKind, type Period } from "./earnings-text";
import { dueAt, isDayKey, reais } from "./rules";
import type { DealTerms, Fail, Result } from "./types";

/**
 * Ganhos e gastos do motoboy. Só o dono da conta lê e escreve: tudo aqui filtra pelo `userId` da sessão, e nenhuma
 * tela da loja ou do admin usa este arquivo.
 *
 * Dinheiro da rede (CourierDay), com a mesma conta de day.ts (`owed`) e deal-view.ts (`netOf`):
 * - valor fechado = acerto confirmado pelos dois, ou o combinado por a loja desmarcar em cima da hora;
 * - líquido = total - INSS, o "Você recebe" que a pessoa já vê no combinado;
 * - recebido só com o "Recebi" dela (receivedAt), no dia desse toque. A loja marcar que pagou não basta.
 */

const DAY = 86_400_000;
/** antes disso o Vitraa não existia: endereço digitado à mão */
const FIRST_REF = "2025-01-01";

/** Relógio de quem anota: a cidade do cadastro; o entregador fixo, sem cadastro, segue a loja mais recente */
export async function zoneOf(userId: string, client: Prisma.TransactionClient = db): Promise<StoreZone> {
  const profile = await client.courierProfile.findUnique({ where: { userId }, select: { citySlug: true } });
  const city = servedCityBySlug(profile?.citySlug);
  if (city) return storeZone(city.uf);
  const staff = await client.storeStaff.findFirst({ where: { userId, role: "COURIER" }, orderBy: { createdAt: "desc" }, select: { store: { select: { state: true } } } });
  return storeZone(staff?.store.state);
}

/** O relógio e o prazo do combinado. Termo que não abre não some com o dinheiro: cai no padrão */
function dealClock(terms: Prisma.JsonValue): Pick<DealTerms, "tz" | "payWhen"> {
  const t = (terms ?? {}) as Partial<DealTerms>;
  return {
    tz: STORE_ZONES.find((z) => z === t.tz) ?? storeZone(null),
    payWhen: t.payWhen === "NEXT_DAY" || t.payWhen === "WEEK" ? t.payWhen : "SAME_DAY",
  };
}

/** `refDay` vem do endereço: o que não é data, ou ainda não chegou, vira hoje */
export async function earningsView(userId: string, period: Period, refDay: string | null, now: Date): Promise<EarningsView> {
  const tz = await zoneOf(userId);
  const today = localDayKey(now, tz);
  const range = periodRange(period, typeof refDay === "string" && isDayKey(refDay) && refDay >= FIRST_REF && refDay <= today ? refDay : today);
  const inRange = (key: string) => key >= range.from && key <= range.to;

  const [days, entries, deliveries] = await Promise.all([
    db.courierDay.findMany({
      where: {
        profile: { userId },
        OR: [
          // um dia de folga para cada lado: quem decide o dia certo é o relógio da loja, embaixo
          { receivedAt: { gte: new Date(dayStart(range.from).getTime() - DAY), lte: new Date(dayEnd(range.to).getTime() + DAY) } },
          { receivedAt: null, OR: [{ agreedAt: { not: null } }, { lateFeeCents: { not: null } }, { doorOkAt: { not: null }, endedAt: { not: null } }] },
        ],
      },
      select: {
        id: true, dealId: true, startsAt: true, endsAt: true, agreedAt: true, totalCents: true, inssCents: true, lateFeeCents: true, dueAt: true, paidAt: true, receivedAt: true, unpaidAt: true, cancelledAt: true,
        deal: { select: { storeName: true, terms: true } },
      },
    }),
    db.courierEntry.findMany({
      where: { userId, day: { gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) } },
      orderBy: [{ day: "desc" }, { createdAt: "desc" }],
    }),
    // cada entrega no relógio da loja dela; vale para quem é da rede e para o fixo
    db.order.count({
      where: { courier: { userId }, status: "COMPLETED", OR: STORE_ZONES.map((z) => ({ store: zoneStoreWhere(z), completedAt: { gte: dayStart(range.from, z), lte: dayEnd(range.to, z) } })) },
    }),
  ]);

  const byKind: Record<EntryKind, number> = { FUEL: 0, MAINTENANCE: 0, OTHER: 0, INCOME: 0 };
  const lines: EarningLine[] = [];
  for (const e of entries) {
    const kind = isEntryKind(e.kind) ? e.kind : "OTHER";
    byKind[kind] += e.cents;
    lines.push({ type: "ENTRY", id: e.id, day: e.day.toISOString().slice(0, 10), cents: e.cents, kind, note: e.note, ...(e.km !== null && { km: e.km }) });
  }

  let receivedCents = 0;
  let toSettle = 0;
  const owed: { at: number; line: DueLine }[] = [];
  for (const d of days) {
    const clock = dealClock(d.deal.terms);
    const cancelFee = d.lateFeeCents !== null;
    if (d.totalCents === null || !(d.agreedAt || cancelFee)) {
      if (!d.receivedAt && !d.cancelledAt) toSettle++;
      continue;
    }
    const inssCents = d.inssCents ?? 0;
    const cents = d.totalCents - inssCents;
    if (cents <= 0) continue;
    const base = { id: d.id, dealId: d.dealId, store: d.deal.storeName, cents, inssCents, workDay: localDayKey(d.startsAt, clock.tz), cancelFee };
    if (d.receivedAt) {
      const day = localDayKey(d.receivedAt, clock.tz);
      if (!inRange(day)) continue;
      receivedCents += cents;
      lines.push({ type: "RECEIVED", day, ...base });
      continue;
    }
    const until = d.dueAt ?? dueAt(d.endsAt, clock.payWhen, clock.tz);
    // a loja que marcou que pagou não aparece como atrasada: falta a pessoa confirmar, ou avisar que não recebeu
    const late = now > until && (!d.paidAt || d.unpaidAt !== null);
    owed.push({ at: until.getTime(), line: { ...base, dueDay: localDayKey(until, clock.tz), late, storeSaysPaid: d.paidAt !== null, complained: d.unpaidAt !== null } });
  }
  const due = owed.sort((a, b) => a.at - b.at).map((d) => d.line);
  lines.sort((a, b) => b.day.localeCompare(a.day));

  const sum = (list: DueLine[]) => list.reduce((n, d) => n + d.cents, 0);
  const incomeCents = byKind.INCOME;
  const expenseCents = byKind.FUEL + byKind.MAINTENANCE + byKind.OTHER;
  return {
    period, range, today, firstDay: firstDay(today), tz, receivedCents, incomeCents, expenseCents, byKind, profitCents: receivedCents + incomeCents - expenseCents,
    dueCents: sum(due), lateCents: sum(due.filter((d) => d.late)), due, toSettle, deliveries, lines,
  };
}

/* ---------- anotações ---------- */

const firstDay = (today: string) => addDays(today, -365);
const VALUE = `Digite um valor de R$ 0,01 a ${reais(ENTRY_MAX_CENTS)}.`;
const KM = `Escreva os km com números, até ${KM_MAX.toLocaleString("pt-BR")}.`;
const no = (message: string, code?: Fail["code"]): Fail => ({ ok: false, message, code });
const gone = () => no("Não achamos esta anotação.", "NOT_FOUND");

/** `kept`: a data que a anotação já tem continua valendo, mesmo que tenha passado de um ano */
function parse(input: EntryInput, today: string, kept?: string) {
  const schema = z.object({
    kind: z.enum(Object.keys(ENTRY_KINDS) as [EntryKind, ...EntryKind[]], { error: "Escolha o tipo." }),
    cents: z.number({ error: VALUE }).int(VALUE).min(1, VALUE).max(ENTRY_MAX_CENTS, VALUE),
    day: z
      .string({ error: "Escolha a data." })
      .refine(isDayKey, { error: "Escolha a data.", abort: true })
      .refine((d) => d <= today, "A data não pode ser depois de hoje.")
      .refine((d) => d >= firstDay(today) || d === kept, "A data pode ser de até 1 ano atrás."),
    km: z.number({ error: KM }).nullish().refine((n) => n == null || isKm(n), KM),
    note: z
      .string({ error: "Confira o texto." })
      .default("")
      .transform((s) => s.replace(/[\s\0]+/g, " ").trim())
      .refine((s) => s.length <= ENTRY_NOTE_MAX, `Use até ${ENTRY_NOTE_MAX} letras.`),
  });
  const r = schema.safeParse(input);
  if (r.success) return { ok: true as const, data: { ...r.data, km: hasKm(r.data.kind) ? (r.data.km ?? null) : null, day: new Date(`${r.data.day}T00:00:00Z`) } };
  const errors = z.flattenError(r.error).fieldErrors as Record<string, string[]>;
  return { ok: false as const, message: Object.values(errors)[0]?.[0] ?? "Confira os dados.", errors };
}

export async function addEntry(userId: string, input: EntryInput, now: Date): Promise<Result<{ id: string }>> {
  return retryLockConflict(() =>
    db.$transaction(async (tx): Promise<Result<{ id: string }>> => {
      // a trava segura o limite com toques juntos e a conta que está sendo excluída agora (account-deletion.ts)
      const [user] = await tx.$queryRaw<{ active: boolean }[]>`SELECT "active" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      if (!user?.active) return no("Conta não encontrada.", "NOT_FOUND");
      const tz = await zoneOf(userId, tx);
      const today = localDayKey(now, tz);
      const care = input.kind === "MAINTENANCE" ? (input.care ?? null) : null;
      if (care !== null && !(isCareKind(care) && CARES[care].by === "km")) return no("Escolha o que foi feito.");
      const entry = parse(input, today);
      if (!entry.ok) return entry;
      if ((await tx.courierEntry.count({ where: { userId, createdAt: { gte: dayStart(today, tz) } } })) >= ENTRIES_PER_DAY) return no(`Dá para fazer até ${ENTRIES_PER_DAY} anotações por dia. Amanhã você continua.`, "LIMIT");
      const { id } = await tx.courierEntry.create({ data: { ...entry.data, note: entry.data.note || (care ? CARES[care].label : ""), userId, createdAt: now }, select: { id: true } });
      if (entry.data.km !== null) await kmFromEntry(tx, userId, entry.data.km, entry.data.day);
      const again = care !== null && (await careDone(tx, userId, care, entry.data.km, entry.data.day, today));
      return { ok: true, id, message: again ? "Anotado. O lembrete recomeçou." : "Anotado." };
    }),
  );
}

export async function updateEntry(userId: string, id: string, input: EntryInput, now: Date): Promise<Result> {
  if (typeof id !== "string") return gone();
  const row = await db.courierEntry.findFirst({ where: { id, userId }, select: { day: true } });
  if (!row) return gone();
  const entry = parse(input, localDayKey(now, await zoneOf(userId)), row.day.toISOString().slice(0, 10));
  if (!entry.ok) return entry;
  const { km, day } = entry.data;
  const count = await db.$transaction(async (tx) => {
    const { count } = await tx.courierEntry.updateMany({ where: { id, userId }, data: entry.data });
    if (count && km !== null) await kmFromEntry(tx, userId, km, day);
    return count;
  });
  return count ? { ok: true, message: "Anotação salva." } : gone();
}

export async function removeEntry(userId: string, id: string): Promise<Result> {
  if (typeof id !== "string") return gone();
  const { count } = await db.courierEntry.deleteMany({ where: { id, userId } });
  return count ? { ok: true, message: "Anotação apagada." } : gone();
}
