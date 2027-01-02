import "server-only";
import { orderNumber } from "./constants";
import { db } from "./db";
import { buttonEmail, emailEnabled, sendEmail } from "./email";
import { emailProof, emailProofSelect } from "./email-proof";
import { mailsStatus, nextStatus, type StatusNews } from "./order-reach";
import { giveBackRateLimit, rateLimit, rateLimitStoreKey, resetRateLimit } from "./rate-limit";
import { siteUrl } from "./site";

/**
 * Mudança do pedido por e-mail, para quem tem conta e não recebeu nem no celular nem no WhatsApp da loja.
 * O plano grátis do Resend são 100 por dia no app inteiro, e o "Esqueci minha senha" sai pelo mesmo lugar: passou
 * do limite, o painel da loja volta a mostrar "Avisar pelo WhatsApp".
 */
export const STATUS_EMAILS_PER_PERSON = 6;
export const STATUS_EMAILS_PER_DAY = 60;
const DAY_S = 86_400;
/** maior do que o tempo que um pedido fica aberto */
const ONCE_S = 90 * DAY_S;
/** o aviso sai logo depois da mudança: até aqui, "ainda não saiu" não é "não chegou" */
const LEAVING_MS = 60_000;

const personKey = (userId: string) => `order-status-email:pessoa:${userId}`;
export const STATUS_EMAIL_ALL = "order-status-email:todos";
const sentKey = (orderId: string, news: string) => `order-status-email:${orderId}:${news}`;
const failedKey = (orderId: string, news: string) => `order-status-email-falhou:${orderId}:${news}`;

type News = StatusNews & { id: string; userId: string | null; total: number; readyAt: Date | null };
/** O mesmo assunto não repete. Aceite de outro horário (remarcado), valor corrigido e pronto de novo (a entrega voltou para a loja) são assuntos novos */
const newsOf = (o: News, corrected: boolean) =>
  o.status === "READY" ? (corrected ? `READY-valor-${o.total}` : `READY-${o.readyAt?.getTime() ?? ""}`) : o.status === "ACCEPTED" && o.preferredSlot ? `ACCEPTED-${o.preferredSlot}` : o.status;

/** Contas ativas com o e-mail provado, e o e-mail de cada uma. Conta apagada fica desativada */
async function provedEmails(userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map();
  const users = await db.user.findMany({ where: { id: { in: [...new Set(userIds)] }, active: true }, select: { id: true, ...emailProofSelect } });
  return new Map(users.filter((u) => emailProof(u)).map((u) => [u.id, u.email]));
}

/** A conta recebe por e-mail as mudanças dos pedidos dela? Para as telas do cliente só prometerem o que sai. Nunca lança */
export async function mailsOrdersTo(userId: string | null | undefined): Promise<boolean> {
  if (!userId || !emailEnabled()) return false;
  return (await provedEmails([userId]).catch(() => new Map())).size > 0;
}

export type MailRow = News;

/** O Pronto não chegou ao aparelho inscrito: sem o e-mail, o painel oferece o WhatsApp à loja */
export const markUndelivered = (o: News) => rateLimit(failedKey(o.id, newsOf(o, false)), 1, ONCE_S);

/** Pedidos prontos em que o aviso não chegou, e desde quando. Uma consulta, qualquer que seja a lista */
export async function undeliveredOrders(rows: readonly MailRow[], now = new Date()): Promise<Map<string, Date>> {
  const asked = rows.filter((o) => o.status === "READY").map((o) => ({ id: o.id, key: rateLimitStoreKey(failedKey(o.id, newsOf(o, false))) }));
  if (!asked.length) return new Map();
  const failed = new Map((await db.rateLimit.findMany({ where: { key: { in: asked.map((o) => o.key) }, resetAt: { gte: now } }, select: { key: true, resetAt: true } })).map((r) => [r.key, new Date(r.resetAt.getTime() - ONCE_S * 1000)]));
  return new Map(asked.flatMap((o) => (failed.has(o.key) ? [[o.id, failed.get(o.key)!] as const] : [])));
}

/**
 * Pedidos em que o e-mail avisa o cliente (ids). `current`: a mudança que acabou de ser gravada. Sem ele, a próxima
 * do pedido aberto; no que já está pronto, se o e-mail do Pronto saiu. Duas consultas, qualquer que seja a lista.
 */
export async function mailedOrders(rows: readonly MailRow[], { current = false, corrected = false, now = new Date() } = {}): Promise<Set<string>> {
  if (!emailEnabled()) return new Set();
  const asked = rows.flatMap((o) => {
    const status = current ? o.status : nextStatus(o.status);
    const news = status && { ...o, status };
    return news && o.userId && mailsStatus(news) ? [{ ...o, userId: o.userId, past: !current && o.status === "READY", key: newsOf(news, corrected) }] : [];
  });
  if (!asked.length) return new Set();
  const keys = [STATUS_EMAIL_ALL, ...asked.flatMap((o) => [personKey(o.userId), sentKey(o.id, o.key), failedKey(o.id, o.key)])];
  const [emails, counts] = await Promise.all([
    provedEmails(asked.map((o) => o.userId)),
    db.rateLimit.findMany({ where: { key: { in: [...new Set(keys)].map(rateLimitStoreKey) }, resetAt: { gte: now } }, select: { key: true, count: true } }),
  ]);
  const used = new Map(counts.map((c) => [c.key, c.count]));
  const count = (key: string) => used.get(rateLimitStoreKey(key)) ?? 0;
  const leaves = (o: (typeof asked)[number]) => {
    const sent = count(sentKey(o.id, o.key)) > 0;
    if (o.past && sent) return true;
    // já saiu uma vez (o pedido voltou para a loja, por exemplo): não sai de novo
    if (sent || !emails.has(o.userId) || count(personKey(o.userId)) >= STATUS_EMAILS_PER_PERSON || count(STATUS_EMAIL_ALL) >= STATUS_EMAILS_PER_DAY) return false;
    return !o.past || (!count(failedKey(o.id, o.key)) && o.readyAt !== null && now.getTime() - o.readyAt.getTime() < LEAVING_MS);
  };
  return new Set(asked.filter(leaves).map((o) => o.id));
}

/**
 * Manda o e-mail desta mudança. Um por assunto do pedido; `null` = não era o caso (sem conta, sem e-mail provado,
 * mudança que não vai por e-mail). Nunca lança. O código de entrega não vai: só avisa onde ele está.
 */
export async function emailOrderStatus(
  o: News & { number: number | null; cancelReason: string | null; storeName: string; hasCode: boolean; /** saúde e farmácia: nem a loja, nem o motivo */ discreet: boolean },
  msg: { title: string; body: string },
  path: string,
  { corrected = false, mailer = sendEmail } = {},
): Promise<boolean | null> {
  try {
    if (!o.userId || !mailsStatus(o) || !emailEnabled()) return null;
    const to = (await provedEmails([o.userId])).get(o.userId);
    if (!to) return null;
    const news = newsOf(o, corrected);
    const once = sentKey(o.id, news);
    if (!(await rateLimit(once, 1, ONCE_S)).ok) return null;
    const limits = [[personKey(o.userId), STATUS_EMAILS_PER_PERSON], [STATUS_EMAIL_ALL, STATUS_EMAILS_PER_DAY]] as const;
    const counted = await Promise.all(limits.map(([key, max]) => rateLimit(key, max, DAY_S)));
    const about = `Pedido ${orderNumber(o.number)}`;
    const mail = buttonEmail({
      eyebrow: about,
      title: msg.title,
      intro:
        o.status === "CANCELLED"
          ? o.cancelReason && !o.discreet
            ? `Motivo: ${o.cancelReason}`
            : "Abra o pedido para ver os detalhes."
          : `${msg.body.replace(/\s*\n\s*/g, " ")}${o.status === "READY" && o.hasCode ? " O código de entrega está na tela do pedido." : ""}`,
      button: "Ver meu pedido",
      url: `${siteUrl()}${path}`,
      outro: `Você recebeu este e-mail porque fez este pedido ${o.discreet ? "" : `em ${o.storeName}, `}pelo Vitraa. Para saber na hora pelo celular, ligue os avisos na tela do pedido.`,
    });
    const subject = `${msg.title}${o.discreet || msg.title.includes(o.storeName) ? "" : ` · ${o.storeName}`}`.replace(/\s+/g, " ").slice(0, 150);
    const sent = counted.every((c) => c.ok) && (await mailer(to, subject, mail.html, mail.text, `pedido-status-${o.id}-${news}`).catch((e) => (console.error("e-mail: status do pedido", e), false)));
    if (sent) return true;
    // não saiu: não gasta a vez de ninguém, e o painel mostra à loja que o cliente não foi avisado
    await Promise.all([resetRateLimit(once), rateLimit(failedKey(o.id, news), 1, ONCE_S), ...limits.map(([key]) => giveBackRateLimit(key))]);
    return false;
  } catch (e) {
    console.error("e-mail: status do pedido", e);
    return false;
  }
}
