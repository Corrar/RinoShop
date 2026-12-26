import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { IncomingEmail, SupportDecision } from "./agent";
import { cleanBody } from "./agent";
import type { InboxApi } from "./resend";

/**
 * O que acontece com cada e-mail que chega em atendimento@:
 * 1. guarda (uma vez só por e-mail, mesmo com a entrega repetida);
 * 2. ignora o que é nosso ou automático (resposta de férias, no-reply) para não virar conversa de robôs;
 * 3. o agente classifica e escreve a resposta, que sai na hora;
 * 4. casos sensíveis (ou falha do agente) vão para o responsável, com o resumo.
 */

export const SIGNATURE = "Atenciosamente,\nAtendimento Vitraa\nvitraa.com.br\n\nResposta escrita com apoio de um assistente automático. Se preferir falar com uma pessoa da equipe, é só responder pedindo.";
/** respostas automáticas para o mesmo remetente em 24 h; depois, só uma pessoa responde */
export const MAX_AUTO_REPLIES_PER_DAY = 3;
/** e-mails do mesmo remetente em 24 h que ainda passam pelo agente; depois, só o resumo */
export const MAX_EMAILS_PER_SENDER_PER_DAY = 6;
/** notas dos tetos começam com "Limite": não contam como uso do agente */
const CAP_PREFIX = "Limite";
const AGENT_CAP_NOTE = `${CAP_PREFIX} diário do atendimento automático`;
const SENDER_CAP_NOTE = `${CAP_PREFIX} por remetente`;
/** começo da nota do caso que pedia o responsável e não chegou a ele: é por aqui que o resumo o encontra */
export const OWNER_PENDING = "Precisa do responsável e não foi encaminhado";
const envInt = (v: string | undefined, d: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

export type HandleDeps = {
  api: InboxApi;
  agent: (e: IncomingEmail) => Promise<SupportDecision>;
  /** e-mail do responsável (SUPPORT_OWNER_EMAIL) */
  owner: string | null;
  /**
   * Aviso direto ao responsável, por fora da caixa (e-mail comum do Vitraa). Usado quando a
   * caixa não deixa ler ou encaminhar: sem isso, o e-mail ficaria parado sem ninguém saber.
   */
  alert?: (msg: { subject: string; text: string }) => Promise<boolean>;
  now?: Date;
  /** tetos de 24 h (custo e caixa do responsável); padrão vem do ambiente */
  limits?: { agentPerDay?: number; forwardsPerDay?: number };
};

/** Um aviso de "não deu para ler" por hora: com a chave quebrada, todo e-mail falharia igual */
export const READ_ALERT_WINDOW_MS = 60 * 60_000;
const READ_FAIL = "Não deu para ler o e-mail";
/** e-mail ainda "recebido" depois disso parou no meio (função encerrada pela Vercel) */
export const STUCK_MS = 10 * 60_000;
const STUCK_NOTE = "O atendimento automático parou no meio (função encerrada): ninguém respondeu.";

export type HandleResult = { status: "DONE" | "SKIPPED" | "ERROR" | "DUPLICATE"; replied: boolean; escalated: boolean };

export function parseAddress(raw: string): { name: string; email: string } {
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const email = (m ? m[2] : raw).trim().toLowerCase();
  return { name: (m?.[1] ?? "").trim(), email };
}

/** Remetente automático ou nosso: não responder */
export function automatedSender(email: string, subject: string): string | null {
  const [local = "", domain = ""] = email.split("@");
  if (domain === "vitraa.com.br" || domain.endsWith(".vitraa.com.br")) return "remetente do próprio Vitraa";
  if (/^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifica(c|ç)(ao|oes)|notifications?|alerts?)([+.\-_]|$)/i.test(local))
    return "remetente automático";
  if (/^\s*(auto(matic)?[ -]?reply|resposta autom[aá]tica|out of office|fora do escrit[oó]rio|ausente|undeliverable|delivery status notification|mail delivery failed)/i.test(subject))
    return "resposta automática";
  return null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const toHtml = (text: string) =>
  text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;font:15px/1.55 Arial,sans-serif;color:#2c2b29">${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

export async function handleSupportEmail(ev: { threadId: string; emailId: string; from?: string; subject?: string }, deps: HandleDeps): Promise<HandleResult> {
  const now = deps.now ?? new Date();
  const hint = parseAddress(ev.from ?? "");
  let mine: { createdAt: Date };
  try {
    mine = await db.supportEmail.create({
      data: { emailId: ev.emailId, threadId: ev.threadId, fromEmail: hint.email, fromName: hint.name },
      select: { createdAt: true },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { status: "DUPLICATE", replied: false, escalated: false };
    throw e;
  }
  const save = (data: Prisma.SupportEmailUpdateInput) => db.supportEmail.update({ where: { emailId: ev.emailId }, data });
  await sweepStuck(deps, now, ev.emailId).catch((e) => console.error("[atendimento] varredura dos parados falhou", e));

  let mail;
  try {
    mail = await deps.api.getEmail(ev.threadId, ev.emailId);
  } catch (e) {
    const err = String(e).slice(0, 200);
    const subject = (ev.subject ?? "").slice(0, 300);
    await save({ status: "ERROR", subject, note: `${READ_FAIL}: ${err}` });
    const earlier = await db.supportEmail.count({
      where: {
        status: "ERROR",
        note: { startsWith: READ_FAIL },
        createdAt: { gte: new Date(now.getTime() - READ_ALERT_WINDOW_MS) },
        NOT: { emailId: ev.emailId },
      },
    });
    let escalated = false;
    if (!earlier && deps.owner && deps.alert) {
      const key = /\b(401|403)\b|restricted|api key/i.test(err);
      escalated = await deps
        .alert({
          subject: "Atendimento: e-mail sem resposta",
          text: [
            "Chegou um e-mail em atendimento@vitraa.com.br, mas o atendimento automático não conseguiu ler o conteúdo. Ninguém respondeu.",
            "",
            `De: ${hint.email || "(não informado)"}`,
            `Assunto: ${subject || "(não informado)"}`,
            `Erro: ${err}`,
            "",
            "Abra a caixa atendimento@ no painel do Resend e responda por lá.",
            key ? "O erro é da chave do Resend: a RESEND_API_KEY da Vercel precisa ter acesso completo (não só envio)." : "",
            "Se outros e-mails falharem do mesmo jeito na próxima hora, não chega aviso novo: confira a caixa.",
          ]
            .filter((l, i, a) => l !== "" || a[i - 1] !== "")
            .join("\n"),
        })
        .catch(() => false);
    }
    if (escalated) await save({ escalated: true });
    return { status: "ERROR", replied: false, escalated };
  }
  // nossas próprias respostas também passam pela caixa
  if (mail.direction !== "inbound") {
    await save({ status: "SKIPPED", note: "mensagem enviada pelo Vitraa" });
    return { status: "SKIPPED", replied: false, escalated: false };
  }
  const from = parseAddress(mail.from);
  const subject = (mail.subject ?? "").slice(0, 300);
  await save({ fromEmail: from.email, fromName: from.name.slice(0, 120), subject });

  // o responsável respondendo um encaminhamento cai aqui de novo: não é cliente
  const auto = deps.owner && from.email === deps.owner.toLowerCase() ? "mensagem do responsável" : automatedSender(from.email, subject);
  if (auto) {
    await save({ status: "SKIPPED", category: "spam", summary: subject.slice(0, 200), note: auto });
    await deps.api.markRead(ev.threadId).catch(() => {});
    return { status: "SKIPPED", replied: false, escalated: false };
  }

  const dayAgo = new Date(now.getTime() - 86_400_000);
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const agentPerDay = deps.limits?.agentPerDay ?? envInt(process.env.SUPPORT_AGENT_DAILY_LIMIT, 100);
  const forwardsPerDay = deps.limits?.forwardsPerDay ?? envInt(process.env.SUPPORT_FORWARDS_DAILY_LIMIT, 20);
  const [repliedToday, recent, fromSenderToday, agentToday] = await Promise.all([
    db.supportEmail.count({ where: { fromEmail: from.email, replied: true, createdAt: { gte: dayAgo } } }),
    db.supportEmail.count({ where: { fromEmail: from.email, createdAt: { gte: weekAgo }, NOT: { emailId: ev.emailId } } }),
    db.supportEmail.count({ where: { fromEmail: from.email, createdAt: { gte: dayAgo }, NOT: { emailId: ev.emailId } } }),
    // uso do agente: os que chegaram antes deste, incluindo os que ainda estão no meio
    // (RECEIVED). Numa rajada, os primeiros pela ordem de chegada passam e o resto não fura o teto.
    db.supportEmail.count({
      where: {
        createdAt: { gte: dayAgo, lte: mine.createdAt },
        status: { in: ["DONE", "ERROR", "RECEIVED"] },
        OR: [{ note: null }, { NOT: { note: { startsWith: CAP_PREFIX } } }],
        NOT: { emailId: ev.emailId },
      },
    }),
  ]);

  // enxurrada do mesmo remetente: não gasta o agente nem a caixa do responsável (fica no resumo)
  if (fromSenderToday >= MAX_EMAILS_PER_SENDER_PER_DAY) {
    await save({ status: "DONE", summary: subject.slice(0, 200), note: `${SENDER_CAP_NOTE}: já mandou ${fromSenderToday} e-mails hoje; sem resposta automática, aparece no resumo.` });
    return { status: "DONE", replied: false, escalated: false };
  }
  // encaminhamento com teto diário: passou dele, o caso fica no resumo. Reserva antes de enviar
  // (marca e depois conta): e-mails chegando juntos não passam do teto
  const FORWARD_CAP = "Teto diário de encaminhamentos atingido: fica para o resumo.";
  let forwardCapped = false;
  const escalate = async (info: Parameters<typeof forward>[4]) => {
    if (!deps.owner) return false;
    await save({ escalated: true });
    const used = await db.supportEmail.count({ where: { escalated: true, createdAt: { gte: dayAgo } } });
    const sent = used <= forwardsPerDay ? await forward(deps, ev, from.email, subject, info) : ((forwardCapped = true), false);
    if (!sent) await save({ escalated: false });
    return sent;
  };

  // teto de custo do dia: uma pessoa responde
  if (agentToday >= agentPerDay) {
    const escalated = await escalate({
      category: "outros",
      summary: subject || "(sem assunto)",
      note: `${AGENT_CAP_NOTE} atingido: responda manualmente.`,
      replied: false,
    });
    await save({ status: "DONE", escalated, summary: subject.slice(0, 200), note: `${AGENT_CAP_NOTE} atingido.${forwardCapped ? ` ${FORWARD_CAP}` : ""}` });
    return { status: "DONE", replied: false, escalated };
  }
  const text = cleanBody(mail.text || (mail.html ?? "").replace(/<[^>]+>/g, " "));

  let decision: SupportDecision;
  try {
    decision = await deps.agent({ fromName: from.name, fromEmail: from.email, subject, text, recentFromSender: recent });
  } catch (e) {
    // sem parecer: ninguém fica sem resposta, vai para o responsável
    const escalated = await escalate({
      category: "outros",
      summary: "O atendimento automático falhou neste e-mail.",
      note: `Erro: ${String(e).slice(0, 200)}. Responda manualmente.`,
      replied: false,
    });
    await save({ status: "ERROR", escalated, note: `Agente falhou: ${String(e).slice(0, 200)}` });
    return { status: "ERROR", replied: false, escalated };
  }

  if (decision.category === "spam") {
    await deps.api.moveTo(ev.threadId, "spam").catch(() => {});
    await save({ status: "DONE", category: "spam", summary: decision.summary.slice(0, 300) });
    return { status: "DONE", replied: false, escalated: false };
  }

  const tooMany = repliedToday >= MAX_AUTO_REPLIES_PER_DAY;
  let replied = false;
  let note: string | null = tooMany ? `Já recebeu ${repliedToday} respostas automáticas hoje: aguardando uma pessoa.` : null;
  if (decision.reply.trim() && !tooMany) {
    const body = `${decision.reply.trim()}\n\n${SIGNATURE}`;
    try {
      await deps.api.reply(ev.threadId, ev.emailId, { text: body, html: toHtml(body) });
      replied = true;
    } catch (e) {
      note = `Resposta não saiu: ${String(e).slice(0, 200)}`;
    }
  }

  const needsOwner = decision.escalate || tooMany || !replied;
  const escalated = needsOwner
    ? await escalate({
        category: decision.category,
        summary: decision.summary,
        note: [decision.note_for_owner, note].filter(Boolean).join(" "),
        replied,
      })
    : false;
  if (needsOwner && !escalated)
    note = [`${OWNER_PENDING}.`, forwardCapped && FORWARD_CAP, note, decision.note_for_owner].filter(Boolean).join(" ").slice(0, 500);
  // a pessoa leu que o responsável vai retornar: a conversa só conta como lida quando não precisava dele
  if (replied && !needsOwner) await deps.api.markRead(ev.threadId).catch(() => {});

  await save({
    status: "DONE",
    category: decision.category,
    replied,
    escalated,
    summary: decision.summary.slice(0, 300),
    note: note ?? (decision.escalate ? decision.note_for_owner.slice(0, 500) || null : null),
  });
  return { status: "DONE", replied, escalated };
}

/**
 * E-mails que ficaram "recebidos" além de STUCK_MS: a função foi encerrada no meio e ninguém
 * respondeu. Viram ERROR (uma vez só: quem marcar primeiro avisa) e o responsável recebe a lista.
 * Roda a cada e-mail novo; o resumo também lista os parados.
 */
async function sweepStuck(deps: HandleDeps, now: Date, self: string) {
  const stuck = await db.supportEmail.findMany({
    where: { status: "RECEIVED", createdAt: { lt: new Date(now.getTime() - STUCK_MS), gte: new Date(now.getTime() - 7 * 86_400_000) }, NOT: { emailId: self } },
    select: { id: true, fromEmail: true, subject: true },
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  const mine: typeof stuck = [];
  for (const r of stuck) {
    const claimed = await db.supportEmail.updateMany({ where: { id: r.id, status: "RECEIVED" }, data: { status: "ERROR", note: STUCK_NOTE } });
    if (claimed.count) mine.push(r);
  }
  if (!mine.length || !deps.owner || !deps.alert) return;
  const text = [
    `${mine.length === 1 ? "Um e-mail" : `${mine.length} e-mails`} em atendimento@vitraa.com.br ficou sem resposta: o atendimento automático parou no meio.`,
    "",
    ...mine.map((r) => `- ${r.fromEmail || "(remetente não informado)"}: ${r.subject || "(sem assunto)"}`),
    "",
    "Abra a caixa atendimento@ no painel do Resend e responda por lá.",
  ].join("\n");
  await deps.alert({ subject: "Atendimento: e-mail sem resposta", text }).catch(() => false);
}

async function forward(
  deps: HandleDeps,
  ev: { threadId: string; emailId: string },
  fromEmail: string,
  subject: string,
  info: { category: string; summary: string; note: string; replied: boolean },
): Promise<boolean> {
  if (!deps.owner) return false;
  const text = [
    "Encaminhado pelo atendimento automático do Vitraa.",
    "",
    `De: ${fromEmail}`,
    `Assunto: ${subject || "(sem assunto)"}`,
    `Categoria: ${info.category}`,
    `O que a pessoa quer: ${info.summary || "-"}`,
    info.note ? `Recomendação: ${info.note}` : "",
    `Resposta automática enviada: ${info.replied ? "sim" : "não"}`,
    "",
    `Para responder, escreva direto para ${fromEmail} ou use a caixa atendimento@ no painel do Resend.`,
    "Não responda a este encaminhamento: a resposta voltaria para a caixa de atendimento.",
  ]
    .filter((l) => l !== "")
    .join("\n");
  try {
    await deps.api.forward(ev.threadId, ev.emailId, { to: deps.owner, text, html: toHtml(text) });
    return true;
  } catch (e) {
    console.error("[atendimento] encaminhar falhou", e);
    // sem encaminhar pela caixa, o resumo vai como e-mail comum (sem a mensagem original anexada)
    if (!deps.alert) return false;
    const fallback = `${text}\n\nO encaminhamento pela caixa falhou (${String(e).slice(0, 160)}): a mensagem original está na caixa atendimento@ no painel do Resend.`;
    return deps.alert({ subject: `Atendimento: ${subject || "e-mail para você"}`.slice(0, 120), text: fallback }).catch(() => false);
  }
}
