import "server-only";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { buttonEmail, emailEnabled, sendEmail } from "./email";
import { pacedMailer } from "./email-pace";
import { emailProofSelect, mailPath } from "./email-proof";
import { deliverPush, sendPushToDesk, sendPushToUser, type DeliveryOptions, type PushPayload } from "./push";
import { photosText, quoteHref, quotePanelUrl, quotePriceText } from "./quote";
import { quoteToken } from "./quotes";
import { rateLimit, resetRateLimit } from "./rate-limit";
import { siteUrl } from "./site";

/**
 * Avisos do pedido de orçamento. Nenhum lança: o orçamento já está gravado. O e-mail leva só o primeiro
 * nome do cliente; o texto, o telefone e as fotos ficam no app.
 */

/** orçamento não é urgente como um pedido na cozinha: com o celular desligado, o aviso espera */
const LATER: DeliveryOptions = { ttl: 12 * 3600 };
const EMAILS_PER_HOUR = 20;
/** ao cliente: por orçamento por dia (cada correção avisa de novo) e por loja por hora */
const CUSTOMER_EMAILS_DAY = 3;
const CUSTOMER_EMAILS_PER_HOUR = 40;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || "Um cliente";
/** um por orçamento: dois pedidos não se substituem na tela do celular */
const tagOf = (id: string) => `orc-${id}`;

const deskSelect = {
  id: true,
  status: true,
  text: true,
  wishDate: true,
  customerName: true,
  priceMin: true,
  priceMax: true,
  storeId: true,
  store: { select: { ...discreetSelect, owner: { select: { email: true, active: true } } } },
  _count: { select: { photos: true } },
} as const;
const deskQuote = (id: string) => db.quote.findUnique({ where: { id }, select: deskSelect });
type DeskQuote = NonNullable<Awaited<ReturnType<typeof deskQuote>>>;

/** Loja de saúde ou farmácia: o aviso não diz quem pediu nem o quê */
const who = (q: DeskQuote, name: string) => (discreetStore(q.store) ? "Um cliente" : name);
const ofStore = (q: DeskQuote) => (discreetStore(q.store) ? "" : ` · ${q.store.name}`);

/** "failed": podia ter chegado e não chegou, vale tentar de novo. "none": não há por onde avisar, ou o e-mail já foi */
type Told = "sent" | "failed" | "none";

/** Push para dono e atendentes; se não chegou a nenhum aparelho, e-mail ao dono (um por orçamento e assunto) */
async function tellDesk(
  q: DeskQuote,
  kind: string,
  push: Pick<PushPayload, "title" | "body">,
  mail: { title: string; intro: string; button: string },
  mailer = sendEmail,
): Promise<Told> {
  const url = quotePanelUrl(q.id);
  const { sent, errors } = await sendPushToDesk(q.storeId, { ...push, url, tag: tagOf(q.id) }, LATER).catch((e) => {
    console.error("orçamento: push da loja", e);
    return { sent: 0, errors: 1 };
  });
  if (sent) return "sent";
  if (!q.store.owner.active || !q.store.owner.email || !emailEnabled()) return errors ? "failed" : "none";
  const once = `quote-email-once:${kind}:${q.id}`;
  if (!(await rateLimit(once, 1, 7 * 86_400)).ok) return "none";
  const m = buttonEmail({
    eyebrow: q.store.name,
    ...mail,
    url: `${siteUrl()}${url}`,
    outro: "Dica: ligue os avisos no início do painel para saber de cada pedido na hora, mesmo com a tela apagada.",
  });
  const subject = `${mail.title} · ${q.store.name}`.replace(/\s+/g, " ").slice(0, 150);
  const allowed = (await rateLimit(`quote-email:${q.storeId}`, EMAILS_PER_HOUR, 3600)).ok;
  const mailed = allowed && (await mailer(q.store.owner.email, subject, m.html, m.text, `orcamento-${kind}-${q.id}`));
  if (!mailed) await resetRateLimit(once);
  return mailed ? "sent" : "failed";
}

/** Pedido de orçamento novo: avisa a loja */
export async function notifyNewQuote(id: string) {
  try {
    const q = await deskQuote(id);
    if (!q || q.status !== "NEW") return;
    const text = q.text.replace(/\s+/g, " ");
    const extra = [q.wishDate && `Para: ${q.wishDate}`, q._count.photos && photosText(q._count.photos)].filter(Boolean).join(" · ");
    await tellDesk(
      q,
      "novo",
      { title: `Pedido de orçamento${ofStore(q)}`, body: discreetStore(q.store) ? "Toque para ver e responder." : `${q.customerName}: ${text.length > 140 ? `${text.slice(0, 139)}…` : text}${extra ? `\n${extra}` : ""}\nToque para responder.` },
      { title: "Pedido de orçamento novo", intro: `${who(q, firstName(q.customerName))} pediu um orçamento pelo Vitraa. Abra para ver o que a pessoa precisa e responder com preço e prazo.`, button: "Ver e responder" },
    );
  } catch (e) {
    console.error("orçamento: aviso de pedido novo", e);
  }
}

/** O cliente aceitou, recusou ou desistiu: avisa a loja */
export async function notifyQuoteDecision(id: string) {
  try {
    const q = await deskQuote(id);
    if (!q) return;
    const name = who(q, firstName(q.customerName));
    const full = who(q, q.customerName);
    const price = quotePriceText(q);
    if (q.status === "ACCEPTED")
      await tellDesk(
        q,
        "aceito",
        { title: `Orçamento aceito${ofStore(q)}`, body: `${full} aceitou (${price}). Toque para combinar.` },
        { title: "Orçamento aceito", intro: `${name} aceitou o seu orçamento (${price}). Abra para ver os detalhes e chamar no WhatsApp.`, button: "Abrir o orçamento" },
      );
    // recusa e desistência não pedem nada da loja: só o aviso no aparelho, sem ficar preso na tela
    else if (q.status === "DECLINED" || q.status === "CANCELLED")
      await sendPushToDesk(
        q.storeId,
        {
          title: `${q.status === "DECLINED" ? "Orçamento recusado" : "Cliente desistiu do orçamento"}${ofStore(q)}`,
          body: q.status === "DECLINED" ? `${full} não aceitou (${price}).` : `${full} não precisa mais da resposta.`,
          url: quotePanelUrl(q.id),
          tag: tagOf(q.id),
          quiet: true,
        },
        LATER,
      );
  } catch (e) {
    console.error("orçamento: aviso da decisão", e);
  }
}

/**
 * A loja respondeu ou recusou: avisa o cliente nos aparelhos que pediram aviso neste orçamento e, com
 * conta, nos aparelhos dela; se não chegou a nenhum, por e-mail. O link leva o segredo do orçamento.
 * Quem avisa vários clientes seguidos passa o `mailer` com folga.
 */
export async function notifyQuoteCustomer(id: string, mailer = sendEmail) {
  try {
    const q = await db.quote.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        priceMin: true,
        priceMax: true,
        term: true,
        reason: true,
        idemKey: true,
        answeredAt: true,
        userId: true,
        storeId: true,
        user: { select: { ...emailProofSelect, active: true } },
        store: { select: { name: true, deletedAt: true } },
        watches: { select: { id: true, endpoint: true, p256dh: true, auth: true } },
      },
    });
    if (!q || (q.status !== "ANSWERED" && q.status !== "REFUSED")) return;
    const answered = q.status === "ANSWERED";
    const title = answered ? `${q.store.name} respondeu seu orçamento` : `${q.store.name} não vai atender este orçamento`;
    const body = answered ? `${quotePriceText(q)}${q.term ? ` · ${q.term}` : ""}\nToque para aceitar ou recusar.` : q.reason || "Toque para ver os detalhes.";
    const url = quoteHref(q.id, quoteToken(q.idemKey));
    const payload: PushPayload = { title, body, url, tag: tagOf(q.id), quiet: true };
    const seen = new Set(q.watches.map((w) => w.endpoint));
    const { sent, dead } = q.watches.length ? await deliverPush(q.watches, payload, LATER) : { sent: 0, dead: [] };
    if (dead.length) await db.quoteWatch.deleteMany({ where: { id: { in: dead } } });
    if (!answered) await db.quoteWatch.deleteMany({ where: { quoteId: q.id } });
    if (sent || !q.userId) return;
    // o aparelho deste orçamento falhou ou não existe: tenta os da conta e, por último, o e-mail
    const others = await db.pushSubscription.count({ where: { userId: q.userId, endpoint: { notIn: [...seen] } } });
    if (others && (await sendPushToUser(q.userId, payload, LATER)).sent) return;
    if (!q.user?.active || !q.user.email) return;
    if (!(await rateLimit(`quote-answer-email:${q.id}`, CUSTOMER_EMAILS_DAY, 86_400)).ok) return;
    // loja que saiu do app encerra todos de uma vez: aí cada cliente precisa saber
    if (!q.store.deletedAt && !(await rateLimit(`quote-answer-email:store:${q.storeId}`, CUSTOMER_EMAILS_PER_HOUR, 3600)).ok) return;
    const m = buttonEmail({
      eyebrow: q.store.name,
      title,
      intro: answered ? `Preço: ${quotePriceText(q)}.${q.term ? ` Prazo: ${q.term}.` : ""} Abra para ver a resposta e aceitar ou recusar.` : "Abra para ver os detalhes ou procurar outra loja.",
      button: "Ver a resposta",
      url: `${siteUrl()}${mailPath(q.user, url)}`,
      outro: "Você recebeu este e-mail porque pediu um orçamento pelo Vitraa.",
    });
    await mailer(q.user.email, title.replace(/\s+/g, " ").slice(0, 150), m.html, m.text, `orcamento-resposta-${q.id}-${q.answeredAt?.getTime() ?? 0}-${q.status}`);
  } catch (e) {
    console.error("orçamento: aviso ao cliente", e);
  }
}

const REMIND_AFTER_MS = 12 * 3600_000;
const REMIND_UNTIL_MS = 7 * 86_400_000;

/**
 * Lembrete da manhã (cron de /api/cron/resumo-do-dia): pedido de orçamento sem resposta há mais de 12 h
 * lembra a loja uma vez. Pedido com mais de uma semana não toca mais. Se o aviso não saiu, ou se passou de
 * `budgetMs` (a mesma rota ainda manda o resumo do dia), fica para a manhã seguinte. Devolve quantos lembrou.
 */
export async function remindUnansweredQuotes({
  now = new Date(),
  storeIds,
  budgetMs = 25_000,
}: { now?: Date; storeIds?: string[]; budgetMs?: number } = {}): Promise<number> {
  const started = Date.now();
  const rows = await db.quote.findMany({
    where: {
      status: "NEW",
      storeRemindedAt: null,
      createdAt: { lt: new Date(now.getTime() - REMIND_AFTER_MS), gt: new Date(now.getTime() - REMIND_UNTIL_MS) },
      store: { deletedAt: null, status: "ACTIVE" },
      ...(storeIds ? { storeId: { in: storeIds } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true },
  });
  const mailer = pacedMailer();
  let sent = 0;
  for (const { id } of rows) {
    if (Date.now() - started >= budgetMs) break;
    // a marca vem antes do envio: duas execuções juntas não lembram duas vezes
    const mine = await db.quote.updateMany({ where: { id, status: "NEW", storeRemindedAt: null }, data: { storeRemindedAt: now } });
    if (!mine.count) continue;
    let told: Told = "failed";
    try {
      const q = await deskQuote(id);
      if (!q) continue;
      told = await tellDesk(
        q,
        "lembrete",
        { title: `Orçamento esperando resposta${ofStore(q)}`, body: `${who(q, q.customerName)} ainda espera seu preço. Toque para responder.` },
        {
          title: "Um cliente espera seu orçamento",
          intro: `${who(q, firstName(q.customerName))} pediu um orçamento e ainda não teve resposta. Responda com preço e prazo, ou recuse se não puder atender.`,
          button: "Ver e responder",
        },
        mailer,
      );
    } catch (e) {
      console.error("orçamento: lembrete", id, e);
    }
    if (told === "sent") sent++;
    // nada chegou: solta a marca, a próxima manhã tenta de novo
    if (told === "failed") await db.quote.updateMany({ where: { id, status: "NEW", storeRemindedAt: now }, data: { storeRemindedAt: null } }).catch(() => {});
  }
  return sent;
}
