import "server-only";
import { packOrderSelect, packsOf } from "./clients/pack-visits";
import { planOfKind } from "./clients/plan-mark";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { emailProofSelect } from "./email-proof";
import { inBackground } from "./google-wallet-sync";
import { orderSlotDateText } from "./preferred-slot";
import { rateLimit, resetRateLimit } from "./rate-limit";
import { MAX_DELAY_S, queueOn, sendToQueue, SWEEP_S, type Send } from "./scheduled-queue";
import { dueSlotReminder, nextSlotReminder } from "./slot-change";
import { slotSoonText, tellSlot } from "./slot-reminder";
import { storeZone } from "./store-zone";

/**
 * Lembrete das consultas do pacote por mês, para quem comprou: na véspera e 2 horas antes, pelas contas e pelo envio do
 * horário marcado (slot-change.ts, slot-reminder.ts). Só as que a pessoa vê na agenda dela (pack-visits.ts). Tudo é lido
 * na hora de avisar: a loja pode ter mudado, cancelado ou desligado o pedido da ficha.
 */
const PREFIX = "horario:";
export const isVisitMessage = (id: string) => id.startsWith(PREFIX);
export const visitMessage = (visitId: string) => PREFIX + visitId;

/** o lembrete de um horário só pode sair até a hora dele: a marca não precisa durar mais */
const MARK_S = 3 * 86_400;

/** A consulta e o pedido de onde ela veio; null = não é de quem comprou, ou não vale mais */
async function load(visitId: string) {
  const v = await db.storeVisit.findUnique({ where: { id: visitId }, select: { id: true, kind: true, slot: true, minutes: true, status: true, updatedAt: true } });
  const planId = v?.status === "BOOKED" ? planOfKind(v.kind) : null;
  const plan = planId ? await db.clientPlan.findUnique({ where: { id: planId }, select: { orderId: true } }) : null;
  if (!v || !plan?.orderId) return null;
  const o = await db.order.findFirst({
    where: { id: plan.orderId, channel: "APP", store: { deletedAt: null } },
    select: { ...packOrderSelect, idemKey: true, user: { select: { ...emailProofSelect, active: true } }, watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } }, store: { select: { ...discreetSelect, state: true } } },
  });
  const seen = o && (await packsOf([o])).get(o.id)?.visits.find((x) => x.id === v.id);
  if (!o || !seen) return null;
  // marcada ou trocada agora há pouco: a loja acabou de falar com a pessoa
  return { o, seen, s: { status: "ACCEPTED", preferredSlot: v.slot, slotMinutes: v.minutes, acceptedAt: v.updatedAt, slotDayRemindedAt: null, slotHourRemindedAt: null, tz: storeZone(o.store.state) } };
}

async function schedule(visitId: string, now: Date, send: Send, within = MAX_DELAY_S): Promise<boolean> {
  const found = await load(visitId);
  const next = found && nextSlotReminder(found.s, now);
  const wait = next ? Math.ceil((next.getTime() - now.getTime()) / 1000) : Infinity;
  if (wait > within) return false;
  await send(visitMessage(visitId), wait);
  return true;
}

/** A marca de "já lembrei" vai antes do envio (dois juntos avisam uma vez) e sai se nada chegou. Mudou de dia, é outra */
export async function remindVisit(visitId: string, now = new Date(), { retry = false } = {}): Promise<boolean> {
  const found = await load(visitId);
  const kind = found && dueSlotReminder(found.s, now);
  if (!found || !kind) return false;
  const { o, seen, s } = found;
  const { slot } = seen;
  const mark = `lembra-horario:${visitId}:${slot}:${kind}`;
  if (!(await rateLimit(mark, 1, MARK_S)).ok) return false;
  try {
    // saúde: nem a loja, nem o serviço. A tela bloqueada e o e-mail são vistos por outras pessoas
    const discreet = discreetStore(o.store);
    const when = orderSlotDateText({ preferredSlot: slot, tz: s.tz });
    const told = await tellSlot(
      o,
      {
        slot,
        kind,
        tz: s.tz,
        title: discreet ? `${slotSoonText(slot, now, s.tz)} você tem um horário` : `${slotSoonText(slot, now, s.tz)} · ${o.store.name}`,
        body: "",
        tag: `lembra-${visitId}`,
        eyebrow: discreet ? "Vitraa" : o.store.name,
        intro: `Seu horário é ${when}.`,
        subject: `Seu horário: ${when}${discreet ? "" : ` · ${o.store.name}`}`,
        key: `horario-${kind}-${visitId}-${slot}`,
      },
      now,
    );
    if (told === "sent") return true;
    if (told === "failed" && retry) throw new Error("lembrete do pacote: nenhum aviso saiu");
    await resetRateLimit(mark);
    return false;
  } catch (e) {
    await resetRateLimit(mark);
    throw e;
  }
}

/** A fila entregou: avisa se está na hora e marca o próximo. Erro sobe, para a fila tentar de novo */
export async function handleVisitMessage(id: string, now = new Date(), send: Send = sendToQueue): Promise<"sent" | "requeued" | "skipped"> {
  const visitId = id.slice(PREFIX.length);
  const sent = await remindVisit(visitId, now, { retry: true });
  const next = await schedule(visitId, now, send);
  return sent ? "sent" : next ? "requeued" : "skipped";
}

/** A loja marcou, remarcou ou trouxe de volta. As de mais longe entram pela passada diária. Nunca lança */
export async function visitsBooked(ids: readonly string[], now = new Date(), send: Send = sendToQueue): Promise<void> {
  if (!queueOn(send)) return;
  for (const id of ids) await schedule(id, now, send).catch((e) => console.error("fila: lembrete do pacote", (e as { code?: string })?.code ?? "erro"));
}
export const visitsBookedLater = (ids: readonly string[]) => inBackground(() => visitsBooked(ids));

/** Passada diária, como a dos pedidos (queueDueReminders): marcar duas vezes não duplica o aviso */
export async function queueDueVisits(now = new Date(), send: Send = sendToQueue): Promise<{ queued: number; failed: number }> {
  const out = { queued: 0, failed: 0 };
  if (!queueOn(send)) return out;
  const day = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.storeVisit.findMany({ where: { kind: { startsWith: "PLAN:" }, status: "BOOKED", slot: { gte: day(-1), lt: day(4) } }, orderBy: { slot: "asc" }, take: 1000, select: { id: true } });
  for (const { id } of rows) {
    try {
      if (await schedule(id, now, send, SWEEP_S)) out.queued++;
    } catch (e) {
      out.failed++;
      console.error("fila: passada diária do pacote", (e as { code?: string })?.code ?? "erro");
    }
  }
  return out;
}
