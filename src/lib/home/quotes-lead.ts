import "server-only";
import { nextToday } from "@/lib/agenda-home";
import { DEFAULT_SLOT_MINUTES, toMinutes } from "@/lib/booking";
import { cartItemsText } from "@/lib/cart-reminder-rules";
import { phoneKey } from "@/lib/clients/same-person";
import { db } from "@/lib/db";
import { helloName } from "@/lib/first-name";
import { keepsSecret } from "@/lib/home-kit";
import { readOrderItems } from "@/lib/orders";
import { minutesNow, parseSlot, PERIOD_HOURS, slotPassed, slotText } from "@/lib/preferred-slot";
import type { PackId } from "@/lib/trade-packs";
import { whatsappLink } from "@/lib/utils";
import { NO_LEAD, type Cover, type HomeCtx, type Lead } from "./types";

/** O único conselho do dia vazio */
export type LeadStep = { title: string; hint: string; href: string };

/** Orçamentos para responder e próximos trabalhos marcados (grupo quotes) */
export type QuotesLeadData = {
  /** os mais antigos sem resposta; `total` conta todos */
  toAnswer: { id: string; name: string; /** "" = advocacia e saúde não mostram o que a pessoa escreveu */ text: string; minutes: number }[];
  total: number;
  jobs: { id: string; name: string; day: string; /** "Hoje, às 14:00" ou "Agora" */ when: string; service: string }[];
  /** respondidos no último mês sem retorno, um por cliente, quem já dá para lembrar na frente; `waitingTotal` conta todos */
  waiting: { id: string; name: string; minutes: number; /** conversa pronta; null = cedo para lembrar, ou loja fora do ar */ chat: string | null }[];
  waitingTotal: number;
  /** dia vazio: um passo que traz orçamento */
  step: LeadStep | null;
};

const DAY = 86_400_000;
const REMIND_AFTER = 3 * DAY;
/** depois de um mês sem retorno, o cliente não está mais esperando: sai da lista e do número */
const WAIT_UNTIL = 30 * DAY;

/** O que fotografar, na palavra de quem faz. Profissão reconhecida fora daqui não tem trabalho para mostrar em foto */
const PHOTO: Partial<Record<PackId, string>> = {
  eletricista: "um quadro que você montou",
  encanador: "um banheiro que você fez",
  "ar-condicionado": "uma instalação pronta",
  pintor: "uma parede que você pintou",
  pedreiro: "uma obra que você fez",
  marceneiro: "um móvel que você fez",
  serralheiro: "um portão que você fez",
  jardineiro: "um jardim que você cuidou",
  piscineiro: "uma piscina que você cuidou",
  costureira: "uma peça que você fez",
  montador: "um móvel que você montou",
  mecanico: "um conserto que você fez",
  eletrodomesticos: "um conserto que você fez",
  "assistencia-tecnica": "um conserto que você fez",
  tatuagem: "uma tatuagem que você fez",
  fotografo: "sua melhor foto",
  som: "uma festa que você animou",
  "decoracao-festa": "uma festa que você montou",
  cerimonial: "um evento que você fez",
  projeto: "um projeto seu",
  design: "uma arte que você fez",
};

async function nextStep({ store, pack, discreet }: HomeCtx): Promise<LeadStep | null> {
  const [work, waiting] = await Promise.all([
    db.portfolioItem.findFirst({ where: { storeId: store.id }, select: { id: true } }),
    db.order.findFirst({ where: { storeId: store.id, channel: "APP", status: "NEW" }, select: { id: true } }),
  ]);
  // pedido esperando logo abaixo: conselho não passa na frente de trabalho
  if (waiting) return null;
  const photo = pack ? PHOTO[pack.id] : "um trabalho que você fez";
  if (!work && !discreet && photo) return { title: `Mostre ${photo}`, hint: "Quem vê seu trabalho pede orçamento.", href: "/painel/trabalhos/novo" };
  // fora do ar o link não abre
  if (store.status !== "ACTIVE") return null;
  return { title: discreet ? "Traga o próximo cliente" : "Traga o próximo orçamento", hint: "Mande seu link para quem já conhece você.", href: "/painel/divulgar" };
}

/** Números: toAnswer, waitingClient, accepted. Mostrou os orçamentos sem resposta: covers: ["orcamento"]; a próxima pessoa: "next" */
export async function loadQuotesLead(ctx: HomeCtx): Promise<Lead<QuotesLeadData>> {
  const { store, now, tz, today } = ctx;
  const storeId = store.id;
  // o que a pessoa escreveu ao advogado é segredo dela, como na saúde
  const secret = keepsSecret(ctx);
  const before = (ms: number) => new Date(now.getTime() - ms);
  const minutes = (d: Date) => Math.max(0, Math.floor((now.getTime() - d.getTime()) / 60_000));
  const [total, accepted, fresh, answered, orders, next] = await Promise.all([
    db.quote.count({ where: { storeId, status: "NEW" } }),
    db.quote.count({ where: { storeId, status: "ACCEPTED" } }),
    db.quote.findMany({ where: { storeId, status: "NEW" }, orderBy: { createdAt: "asc" }, take: 3, select: { id: true, customerName: true, text: true, createdAt: true } }),
    db.quote.findMany({ where: { storeId, status: "ANSWERED", answeredAt: { gte: before(WAIT_UNTIL) } }, orderBy: { answeredAt: "desc" }, select: { id: true, customerName: true, customerPhone: true, answeredAt: true } }),
    db.order.findMany({ where: { storeId, status: { in: ["ACCEPTED", "READY"] }, preferredSlot: { gte: today } }, orderBy: { preferredSlot: "asc" }, take: 40, select: { id: true, customerName: true, preferredSlot: true, slotMinutes: true, items: true } }),
    ctx.day && nextToday(storeId, now, tz, ctx.day),
  ]);

  const at = minutesNow(now, tz);
  const jobs = orders
    .flatMap((o) => {
      const slot = parseSlot(o.preferredSlot);
      if (!slot) return [];
      const start = slot.time === undefined ? PERIOD_HOURS[slot.period][0] * 60 : toMinutes(slot.time);
      const here = slot.time !== undefined && slot.day === today && start <= at;
      // com hora, vale até terminar; só com período, até o período acabar
      const over = here ? start + (o.slotMinutes || DEFAULT_SLOT_MINUTES) <= at : slotPassed(slot, now, tz);
      return over ? [] : [{ o, day: slot.day, start, here }];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
    .slice(0, 2)
    .map(({ o, day, here }) => {
      const when = slotText(o.preferredSlot, now, { tz });
      return { id: o.id, name: o.customerName, day, when: here ? "Agora" : when.charAt(0).toUpperCase() + when.slice(1), service: secret ? "" : cartItemsText([...new Set(readOrderItems(o.items).map((i) => i.name))]) };
    });
  // dois orçamentos da mesma pessoa são uma conversa só: vale a resposta mais nova
  const seen = new Set<string>();
  const people = answered.filter((q) => {
    const key = phoneKey(q.customerPhone) ?? q.id;
    return !seen.has(key) && seen.add(key);
  });
  const quiet = people.filter((q) => q.answeredAt! <= before(REMIND_AFTER));
  const waiting = [...quiet, ...people.filter((q) => !quiet.includes(q))].slice(0, 2).map((q) => ({
    id: q.id,
    name: q.customerName,
    minutes: minutes(q.answeredAt!),
    chat:
      store.status === "ACTIVE" && quiet.includes(q)
        ? whatsappLink(q.customerPhone, `${helloName(q.customerName)} Aqui é ${store.name}. Conseguiu ver o orçamento que mandei pelo Vitraa? Se tiver dúvida, é só responder aqui.`)
        : null,
  }));

  const busy = fresh.length > 0 || jobs.length > 0 || waiting.length > 0;
  const step = busy ? null : await nextStep(ctx);
  const covers: Cover[] = [];
  if (fresh.length) covers.push("orcamento");
  if (next?.next && jobs.some((j) => j.id === next.next!.orderId)) covers.push("next");
  return {
    ...NO_LEAD,
    data: busy || step ? { toAnswer: fresh.map((q) => ({ id: q.id, name: q.customerName, text: secret ? "" : q.text.replace(/\s+/g, " ").trim().slice(0, 140), minutes: minutes(q.createdAt) })), total, jobs, waiting, waitingTotal: people.length, step } : null,
    // saúde não recebe orçamento: sem nenhum guardado, o número não existe
    cells: ctx.discreet && !(total + people.length + accepted) ? {} : { toAnswer: total, waitingClient: people.length, accepted },
    covers,
    pending: total > 0 || quiet.length > 0 || jobs.some((j) => j.day === today),
    advice: step !== null,
  };
}
