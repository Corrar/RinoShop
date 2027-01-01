import "server-only";
import type { Prisma } from "@prisma/client";
import { dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { buttonEmail, emailEnabled, sendEmail } from "@/lib/email";
import { pacedMailer } from "@/lib/email-pace";
import { inBackground } from "@/lib/google-wallet-sync";
import { notifyAdmins, sendPushToUser, type DeliveryOptions } from "@/lib/push";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { servedCityBySlug, servedCityByName } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";
import { activeStaff } from "@/lib/store-team";
import { storeZone, ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";
import { dueCares } from "./bike";
import { careLine } from "./bike-text";
import { AGAIN_EVENT } from "./deal-view";
import { network, storeCanHire } from "./gate";
import { turnsOf } from "./auto-check/state";
import { PLACES } from "./places";
import { QUEUE_MAX, waitingCount } from "./profile";
import { ANSWER_BY, courierView, dayText, employmentNotice, reais, termsSummary, whenText } from "./rules";
import { parseDealTerms, parseJobTerms } from "./terms";
import { jobWeek } from "./week";
import type { NetworkEvent, Side } from "./types";

/**
 * Avisos da rede: celular primeiro, e-mail quando nenhum aparelho recebe ou quando o assunto pede os dois.
 * Nunca CPF, documento, chave Pix, telefone, endereço de cliente, motivo escrito por alguém ou acusação: o
 * texto diz o que aconteceu e chama para a tela. Tudo é lido do banco na hora de mandar; se o fato não vale
 * mais (proposta retirada, dia já conferido), nada sai. Cada pessoa recebe um aviso só por acontecimento.
 *
 * `after` é melhor esforço e não tenta de novo: todo aviso daqui tem também um lugar numa tela.
 */

// o motoboy é chamado para dentro do app dele: o combinado e a vaga para a tela deles, a situação do cadastro para o Perfil
const APP = PLACES.app;

/** Manda em segundo plano e nunca lança */
export function announce(e: NetworkEvent): void {
  inBackground(() => deliver(e).catch((err) => warn(e.kind, err)));
}

/** só o tipo e o nome do erro: a mensagem do banco pode repetir o que foi mandado gravar */
const warn = (what: string, e: unknown) => console.error("rede de motoboys: aviso", what, e instanceof Error ? e.name : "erro");

/* ---------- uma pessoa ---------- */

type Person = { id: string; email: string; active: boolean };
/** "failed": podia ter chegado e não chegou, vale tentar de novo. "none": já foi, ou não há por onde avisar */
export type Told = "sent" | "failed" | "none";
type Notice = { title: string; body: string; url: string; button?: string; list?: string[] };
type How = {
  /** e-mail só sem aparelho (padrão), sempre, ou nunca */
  mail?: "fallback" | "always" | "never";
  delivery?: DeliveryOptions;
  /** por quanto tempo o mesmo acontecimento não avisa de novo */
  onceSec?: number;
  mailer?: typeof sendEmail;
  /** por que a pessoa recebeu este e-mail, no lugar da frase do lado dela */
  outro?: string;
};

const DAY_S = 86_400;
const DAY_MS = DAY_S * 1000;
/** com o celular desligado, o aviso espera */
const LATER: DeliveryOptions = { ttl: DAY_S / 2 };
/** maior do que qualquer reenvio do mesmo acontecimento */
const ONCE_S = 60 * DAY_S;
const EMAILS_PER_HOUR = 20;

const OUTRO: Record<Side, string> = {
  COURIER: "Você recebeu este e-mail porque tem cadastro de motoboy no Vitraa.",
  STORE: "Dica: ligue os avisos no início do painel para saber na hora, mesmo com a tela apagada.",
};

async function tell(p: Person | null | undefined, side: Side, key: string, n: Notice, how: How = {}): Promise<Told> {
  if (!p?.active) return "none";
  const once = `motoboy:${key}:${p.id}`;
  if (!(await rateLimit(once, 1, how.onceSec ?? ONCE_S)).ok) return "none";
  const push = await sendPushToUser(p.id, { title: n.title, body: n.body, url: n.url, tag: `motoboy-${key}`, quiet: true }, how.delivery ?? LATER).catch((e) => {
    warn("push", e);
    return { sent: 0, errors: 1 };
  });
  const rule = how.mail ?? "fallback";
  let mailed = false;
  let couldMail = false;
  if (rule !== "never" && (rule === "always" || !push.sent) && p.email && emailEnabled()) {
    couldMail = true;
    const m = buttonEmail({
      eyebrow: "Motoboys",
      title: n.title,
      intro: n.body,
      ...(n.list?.length ? { list: { items: n.list.map((text) => ({ text })) } } : {}),
      button: n.button ?? "Abrir no Vitraa",
      url: `${siteUrl()}${n.url}`,
      outro: how.outro ?? OUTRO[side],
    });
    if ((await rateLimit(`motoboy-email:${p.id}`, EMAILS_PER_HOUR, 3600)).ok)
      mailed = await (how.mailer ?? sendEmail)(p.email, n.title.replace(/\s+/g, " ").slice(0, 150), m.html, m.text, `motoboy-${key}-${p.id}`.slice(0, 256));
  }
  if (push.sent || mailed) return "sent";
  if (!push.errors && !couldMail) return "none";
  // nada chegou: solta a marca, quem tentar de novo consegue
  await resetRateLimit(once);
  return "failed";
}

/** O dono do Vitraa: celular e e-mail. Nada do mundo de teste chega aqui */
async function tellAdmins(test: boolean, key: string, n: Omit<Notice, "list">): Promise<void> {
  if (test || !(await rateLimit(`motoboy:${key}:admin`, 1, ONCE_S)).ok) return;
  await notifyAdmins({ title: n.title, body: n.body, url: n.url, tag: `motoboy-${key}` }, "Aviso automático da rede de motoboys.");
}

/* ---------- o que é lido do banco (nunca campo cifrado) ---------- */

const PERSON = { select: { id: true, email: true, active: true } } as const;
const STORE = { select: { id: true, name: true, slug: true, city: true, state: true, isTest: true, deletedAt: true, owner: PERSON } } as const;
const RIDER = { select: { id: true, isTest: true, user: PERSON } } as const;
const DEAL = {
  select: {
    id: true, number: true, jobId: true, status: true, waitingFor: true, version: true, countered: true, terms: true, expiresAt: true, contractHash: true,
    storeName: true, courierName: true, cancelledBy: true, store: STORE, profile: RIDER,
  },
} satisfies Prisma.CourierDealDefaultArgs;
type Deal = Prisma.CourierDealGetPayload<typeof DEAL>;
const DAY = {
  select: {
    id: true, startsAt: true, endsAt: true, goingAt: true, arrivedAt: true, doorOkAt: true, closeVersion: true, closedBy: true, agreedAt: true, totalCents: true, inssCents: true,
    lateFeeCents: true, paidAt: true, receivedAt: true, unpaidAt: true, unpaidReply: true, noShowAt: true, noShowReply: true, cancelledAt: true, cancelledBy: true, cancelKind: true,
    deal: DEAL,
  },
} satisfies Prisma.CourierDayDefaultArgs;
type Day = Prisma.CourierDayGetPayload<typeof DAY>;

/** loja de teste com motoboy comum, ou o contrário: não existe, e não avisa ninguém */
const mixed = (d: Deal) => Boolean(d.store && d.profile && d.store.isTest !== d.profile.isTest);
const personOf = (d: Deal, side: Side) => (side === "STORE" ? d.store?.owner : d.profile?.user);
const other = (side: Side): Side => (side === "STORE" ? "COURIER" : "STORE");
const dealUrl = (d: { id: string }, side: Side) => (side === "STORE" ? `/painel/motoboys/combinado/${d.id}` : APP.deal(d.id));
const zoneOf = (d: Deal) => (d.store ? storeZone(d.store.state) : parseDealTerms(d.terms).tz);
/** "sábado, 09/01, das 18h às 23h" */
const fullDay = (d: { startsAt: Date; endsAt: Date }, tz: StoreZone) => whenText([{ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }], tz);
/** "sábado, 09/01" */
const shortDay = (d: { startsAt: Date; endsAt: Date }, tz: StoreZone) => fullDay(d, tz).split(",").slice(0, 2).join(",");

/** "Hoje às 18h", "Amanhã à 1h", no relógio da loja */
function startText(at: Date, tz: StoreZone, now: Date): string {
  const [h, m] = new Date(at.getTime() - ZONE_UTC_HOURS[tz] * 3_600_000).toISOString().slice(11, 16).split(":");
  return `${localDayKey(at, tz) === localDayKey(now, tz) ? "Hoje" : "Amanhã"} ${Number(h) === 1 ? "à" : "às"} ${Number(h)}h${m === "00" ? "" : m}`;
}

/* ---------- cadastro e entrada da loja ---------- */

/** Documentos que a faxina apagou antes de alguém conferir (purge.ts) */
export const DOCS_LATE = "Demoramos para conferir e apagamos seus documentos, como prometido. Mande de novo, por favor.";

const findProfile = (id: string) =>
  db.courierProfile.findUnique({
    where: { id },
    select: { ...RIDER.select, status: true, statusUntil: true, cnhExpires: true, checkedAt: true, submittedAt: true, pixChangedAt: true, citySlug: true },
  });
const cityName = (slug: string) => servedCityBySlug(slug)?.name ?? "outra cidade";

/** O motivo fica na tela: ele pode ser um relato grave ou um texto escrito à mão */
const RESULT: Record<string, Notice> = {
  FIX: { title: "Falta corrigir seu cadastro", body: "Abra para ver o que falta e mandar de novo.", url: APP.profile, button: "Corrigir" },
  REJECTED: { title: "Seu cadastro de motoboy", body: "Não deu para aprovar agora. Abra para ver o motivo e como pedir nova análise.", url: APP.profile },
  PAUSED: { title: "Seu cadastro está pausado", body: "Isso não é decisão final. Abra para ver e contar o seu lado.", url: APP.profile },
  REMOVED: { title: "Seu cadastro saiu da rede", body: "Abra para ver o motivo e como contestar.", url: APP.profile },
  CNH_EXPIRED: { title: "Sua CNH venceu", body: "Mande a nova para voltar a aceitar trabalho.", url: APP.profile },
};

async function profileResult(profileId: string, now: Date) {
  const p = await findProfile(profileId);
  if (!p) return;
  const view = courierView({ ...p, statusReason: "" }, now);
  // quem já está na rede mandou CNH, foto ou outro dado novo: a resposta é só sobre a mudança (check.ts)
  const last = view.canAccept ? await db.courierEvent.findFirst({ where: { profileId, kind: "CHECK", createdAt: { gt: new Date(now.getTime() - 600_000) } }, orderBy: { createdAt: "desc" }, select: { data: true } }) : null;
  const check = last?.data as { action?: string; first?: boolean } | undefined;
  if (check?.first === false) {
    const good = check.action === "APPROVE";
    const n: Notice = good
      ? { title: "Mudança conferida", body: "Seu cadastro está atualizado.", url: APP.profile }
      : { title: "Não deu para aceitar a mudança", body: "Seu cadastro continua no ar como estava. Abra para ver e mandar de novo.", url: APP.profile };
    await tell(p.user, "COURIER", `mudanca-${p.id}-${check.action}`, n, { mail: "always", onceSec: 600 });
    return;
  }
  const n: Notice | undefined = view.canAccept ? { title: "Você está na rede", body: `${view.text} Veja as vagas e deixe os avisos ligados.`, url: APP.jobs.href } : RESULT[view.key];
  // a mesma situação pode voltar outro dia (corrigir duas vezes): a marca só segura o envio repetido
  if (n) await tell(p.user, "COURIER", `cadastro-${p.id}-${view.key}`, n, { mail: "always", onceSec: 600 });
}

/** O dono corrigiu nome, CPF ou nascimento (check.ts): pode ter sido outra pessoa pedindo, então ele sempre fica sabendo */
async function corrected(profileId: string) {
  const [p, last] = await Promise.all([
    findProfile(profileId),
    db.courierEvent.findFirst({ where: { profileId, kind: "CORRECTED" }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
  ]);
  if (!p || !last) return;
  // gravadas na mesma hora, na mesma transação da correção
  const back = await db.courierEvent.count({ where: { profileId, kind: AGAIN_EVENT, createdAt: last.createdAt } });
  const again = back === 1 ? "Uma proposta que você já tinha aceitado voltou para você aceitar de novo. " : back ? `${back} propostas que você já tinha aceitado voltaram para você aceitar de novo. ` : "";
  const body = `O Vitraa corrigiu um dado seu: nome, CPF ou nascimento. ${again}Contrato já fechado não muda. Se não foi você que pediu, fale com a gente.`;
  await tell(p.user, "COURIER", `corrigido-${last.id}`, { title: "Seu cadastro foi corrigido", body, url: back ? APP.deals.href : APP.profile }, { mail: "always" });
}

/* ---------- lista de espera ---------- */

/** Quem pediu o aviso, do pedido mais antigo para o mais novo. Dois pedidos da mesma pessoa valem um aviso */
async function waitlist(slug?: string) {
  const rows = await db.courierEvent.findMany({
    where: { kind: "WAITLIST", actorId: { not: null }, ...(slug ? { data: { path: ["citySlug"], equals: slug } } : {}) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, actorId: true, data: true },
  });
  const waiting = new Map<string, { userId: string; slug: string; ids: string[] }>();
  for (const r of rows) {
    const city = (r.data as { citySlug?: unknown } | null)?.citySlug;
    if (typeof city !== "string") continue;
    const key = `${r.actorId}:${city}`;
    waiting.set(key, { userId: r.actorId!, slug: city, ids: [...(waiting.get(key)?.ids ?? []), r.id] });
  }
  return [...waiting.values()];
}
type Waiting = Awaited<ReturnType<typeof waitlist>>[number];
const offList = (w: Waiting) => db.courierEvent.deleteMany({ where: { id: { in: w.ids } } });

/** Avisa e tira da lista. Não chegou, continua nela para a próxima passada */
async function tellWaiting(w: Waiting, body: string, p: Person | null | undefined, mailer: typeof sendEmail): Promise<Told> {
  const n: Notice = { title: `Cadastro de motoboy aberto em ${servedCityBySlug(w.slug)?.name}`, body: `Você pediu este aviso. ${body}`, url: "/motoboys", button: "Fazer meu cadastro" };
  const how: How = { mailer, outro: "Você recebeu este e-mail porque pediu um aviso da rede de motoboys no Vitraa." };
  const told = await tell(p, "COURIER", `cidade-${w.slug}-${w.ids.at(-1)}`, n, how).catch((e) => {
    warn("lista de espera", e);
    return "failed" as const;
  });
  if (told !== "failed") await offList(w);
  return told;
}

/**
 * Quem pediu aviso desta cidade é avisado uma vez e sai da lista. Quem não recebeu (aparelho e e-mail fora do ar)
 * continua nela: chamar de novo avisa só quem falta. A chave da rede é lida do banco: quem acabou de salvar as
 * configurações ainda tem a leitura antiga guardada neste pedido.
 */
async function cityOpen(slug: string) {
  if (!servedCityBySlug(slug)) return;
  const list = await waitlist(slug);
  const people = new Map((await db.user.findMany({ where: { id: { in: list.map((w) => w.userId) } }, ...PERSON })).map((u) => [u.id, u]));
  const mailer = pacedMailer();
  for (const [i, w] of list.entries()) {
    if (i % JOB_BATCH === 0) {
      const net = await network(db);
      if (net.mode === "OFF" || net.signupPaused || !net.cities.includes(slug)) return;
    }
    // um por vez, por causa da folga entre e-mails
    await tellWaiting(w, "Já dá para fazer seu cadastro pelo celular.", people.get(w.userId), mailer);
  }
}

/** As lojas da cidade já podem contratar: quem está aprovado nela fica sabendo, uma vez. Sem prometer trabalho */
async function networkOn(slug: string) {
  const city = servedCityBySlug(slug);
  if (!city) return;
  const riders = await db.courierProfile.findMany({ where: { citySlug: slug, status: "APPROVED" }, orderBy: { id: "asc" }, select: { user: PERSON } });
  const mailer = pacedMailer();
  const n: Notice = { title: `Rede de motoboys aberta em ${city.name}`, body: "As lojas já podem publicar dias de entrega. Quando houver, aparecem em Trabalhos, e você escolhe. Deixe os avisos ligados.", url: APP.jobs.href, button: "Ver trabalhos" };
  for (const [i, r] of riders.entries()) {
    if (i % JOB_BATCH === 0) {
      const net = await network(db);
      if (net.mode !== "ON" || !net.cities.includes(slug)) return;
    }
    await tell(r.user, "COURIER", `rede-${slug}`, n, { mailer }).catch((e) => warn("rede ligada", e));
  }
}

/* ---------- vaga ---------- */

const JOB_PEOPLE_MAX = 200;
const JOB_BATCH = 20;
/** o "Chamar agora" vale 30 minutos (seção 8.3 do desenho) */
const URGENT_MS = 30 * 60_000;

async function jobOpen(jobId: string, now: Date) {
  const job = await db.courierJob.findUnique({ where: { id: jobId }, include: { store: STORE } });
  if (!job || job.kind === "INVITE" || job.closedAt || job.firstAt <= now) return;
  const urgent = job.kind === "URGENT";
  if (urgent && job.createdAt.getTime() + URGENT_MS <= now.getTime()) return;
  // rede ligada, cidade aberta, loja no ar e sem pausa
  if (!(await storeCanHire(job.storeId, now)).ok) return;
  const { store } = job;
  const city = servedCityByName(store.city, store.state);
  if (!city) return;
  const t = parseJobTerms(job.terms);
  const sum = termsSummary(t);
  const today = new Date(`${localDayKey(now, t.tz)}T00:00:00.000Z`);
  const people = await db.courierProfile.findMany({
    where: {
      isTest: store.isTest,
      available: true,
      cnhExpires: { gte: today },
      AND: [
        // pausa com data que já passou não vale mais (courierView)
        { OR: [{ status: "APPROVED" }, { status: "PAUSED", statusUntil: { lte: now } }] },
        { OR: [{ citySlug: city.slug }, { alsoCities: { has: city.slug } }] },
        { OR: [{ awayUntil: null }, { awayUntil: { lte: now } }] },
        // quem marcou os dias só é chamado nos dele; quem não marcou recebe todas
        { OR: [{ week: { isEmpty: true } }, { week: { hasSome: jobWeek(t.days, t.tz) } }] },
      ],
      mutes: { none: { storeId: store.id } },
      // vaga de um dia só: quem já tem combinado nesse horário não é chamado (pode estar pilotando)
      ...(t.days.length === 1 ? { days: { none: { cancelledAt: null, endedAt: null, startsAt: { lt: job.lastAt }, endsAt: { gt: job.firstAt } } } } : {}),
      user: {
        active: true,
        id: { not: store.owner.id },
        pushSubscriptions: { some: {} },
        staffOf: { none: { storeId: store.id, role: "ATTENDANT", ...activeStaff(now) } },
      },
    },
    orderBy: { id: "asc" },
    take: JOB_PEOPLE_MAX,
    select: { user: PERSON },
  });
  const n: Notice = {
    title: urgent ? `Chamado urgente em ${city.name}` : `Vaga para motoboy em ${city.name}`,
    body: `${store.name} · ${sum.when}\n${sum.pay}`,
    url: APP.job(job.code),
  };
  const delivery: DeliveryOptions = urgent ? { ttl: URGENT_MS / 1000 } : { ...LATER, urgency: "normal" };
  for (let i = 0; i < people.length; i += JOB_BATCH) {
    const some = people.slice(i, i + JOB_BATCH);
    await Promise.all(some.map((p) => tell(p.user, "COURIER", `vaga-${job.id}`, n, { mail: "never", delivery }).catch((e) => warn("vaga", e))));
  }
}

/* ---------- proposta e contrato ---------- */

async function proposal(kind: "APPLIED" | "INVITED" | "COUNTERED" | "CHANGED", dealId: string, now: Date) {
  const d = await db.courierDeal.findUnique({ where: { id: dealId }, ...DEAL });
  if (!d || mixed(d) || d.status !== "PROPOSED" || d.expiresAt <= now) return;
  const to = d.waitingFor;
  if (((kind === "APPLIED" || kind === "CHANGED") && to !== "STORE") || (kind === "INVITED" && to !== "COURIER")) return;
  const sum = termsSummary(parseDealTerms(d.terms));
  const what = `${sum.when}\n${sum.pay}`;
  const n: Notice =
    kind === "CHANGED"
      ? { title: `${d.courierName} aceitou: falta você confirmar`, body: `A moto, o cadastro dele ou o texto do contrato mudou depois do seu convite. Confira para fechar.\n${what}`, url: dealUrl(d, to), button: "Conferir" }
      : to === "STORE"
        ? {
            title: kind === "COUNTERED" ? `${d.courierName} propôs outro valor` : `${d.courierName} quer a sua vaga`,
            body: `${what}${kind === "APPLIED" && d.countered ? " (outro valor)" : ""}`,
            url: d.jobId && kind === "APPLIED" ? `/painel/motoboys/vaga/${d.jobId}` : dealUrl(d, to),
            button: "Ver e responder",
          }
        : { title: `${d.storeName} ${kind === "COUNTERED" ? "propôs outro valor" : "te convidou"}`, body: what, url: dealUrl(d, to), button: "Ver e responder" };
  await tell(personOf(d, to), to, `proposta-${d.id}-${d.version}`, n);
}

async function closed(dealId: string) {
  const d = await db.courierDeal.findUnique({ where: { id: dealId }, ...DEAL });
  if (!d || mixed(d) || d.status !== "ACCEPTED") return;
  const sum = termsSummary(parseDealTerms(d.terms));
  const list = [`Quando: ${sum.when}`, `Pagamento: ${sum.pay}, ${sum.payWhen}`, `Moto: ${sum.bike}`, `Gasolina: ${sum.fuel}`, `Código do contrato nº ${d.number}: ${d.contractHash}`];
  for (const side of ["STORE", "COURIER"] as const)
    await tell(
      personOf(d, side), side, `fechado-${d.id}`,
      { title: `Contrato fechado com ${side === "STORE" ? d.courierName : d.storeName}`, body: `${sum.when}. A cópia do contrato fica no app.`, url: dealUrl(d, side), button: "Ver o contrato", list },
      { mail: "always" },
    );
}

async function undone(dealId: string) {
  const d = await db.courierDeal.findUnique({ where: { id: dealId }, ...DEAL });
  if (!d || mixed(d) || d.status === "ACCEPTED" || d.status === "PROPOSED") return;
  const sum = termsSummary(parseDealTerms(d.terms));
  for (const side of d.cancelledBy ? [other(d.cancelledBy)] : (["STORE", "COURIER"] as const))
    await tell(
      personOf(d, side), side, `desfeito-${d.id}`,
      { title: "Combinado desfeito", body: `${side === "STORE" ? d.courierName : d.storeName} desfez o combinado de ${sum.when}. Fica sem registro para os dois.`, url: side === "STORE" ? "/painel/motoboys" : APP.deals.href },
      { mail: "always" },
    );
}

/* ---------- o dia ---------- */

function cancelText(d: Day, side: Side, when: string): Pick<Notice, "title" | "body"> {
  const { deal } = d;
  if (side === "STORE") {
    if (!deal.profile) return { title: "Um motoboy saiu da rede", body: `O motoboy combinado para ${when} saiu da rede. Chame outra pessoa.` };
    return { title: "Dia desmarcado", body: `${deal.courierName} não vai ${when}. Chame outra pessoa.` };
  }
  if (d.cancelKind === "REPLACED") return { title: "Outro motoboy vai no seu lugar", body: `${deal.storeName}, ${when}. Você não precisa ir, e não fica registro de falta.` };
  if (d.cancelKind === "NOT_SAME_PERSON") return { title: "Dia encerrado", body: `${deal.storeName}, ${when}. Abra para ver e contar o seu lado.` };
  const fee = d.lateFeeCents ? ` Pelo contrato, a loja paga ${reais(d.lateFeeCents)}.` : "";
  if (deal.store?.deletedAt || !deal.store) return { title: "Dia desmarcado", body: `${deal.storeName} saiu do Vitraa. O dia ${when} foi desmarcado.${fee}` };
  // saída decidida pelo Vitraa: não foi a loja que quis
  if (d.cancelKind === "ADMIN") return { title: "Dia desmarcado", body: `O dia ${when} com ${deal.storeName} foi desmarcado.${fee}` };
  return { title: "Dia desmarcado", body: `${deal.storeName} desmarcou: ${when}.${fee}` };
}

type DayKind = Extract<NetworkEvent, { dayId: string }>["kind"];

async function dayNotice(kind: DayKind, dayId: string) {
  const d = await db.courierDay.findUnique({ where: { id: dayId }, ...DAY });
  if (!d || mixed(d.deal)) return;
  const { deal } = d;
  const tz = zoneOf(deal);
  const day = shortDay(d, tz);
  const net = d.totalCents === null ? null : reais(d.totalCents - (d.inssCents ?? 0));
  const send = (side: Side, key: string, n: Pick<Notice, "title" | "body"> & Partial<Notice>, how?: How) =>
    tell(personOf(deal, side), side, `${key}-${d.id}`, { url: dealUrl(deal, side), ...n }, how);

  switch (kind) {
    case "DAY_CANCELLED": {
      if (!d.cancelledAt) return;
      // quem desmarcou já sabe; sem lado (dono do Vitraa), os dois precisam saber
      // "não era ele": com caso para responder, abre direto onde ele conta o seu lado
      const defend = d.cancelKind === "NOT_SAME_PERSON" && (await db.courierCase.count({ where: { dayId, target: "COURIER", defenseDue: { not: null }, status: { not: "CLOSED" } } })) > 0;
      for (const side of d.cancelledBy ? [other(d.cancelledBy)] : (["STORE", "COURIER"] as const)) await send(side, "desmarcado", { ...cancelText(d, side, fullDay(d, tz)), ...(defend && side === "COURIER" ? { url: APP.defend } : {}) }, { mail: "always" });
      return;
    }
    case "REPLACE_ASKED": {
      if (d.cancelledAt || d.arrivedAt) return;
      await send("STORE", "troca", { title: `${deal.courierName} quer mandar outro no lugar`, body: `Para ${fullDay(d, tz)}. Escolha outra pessoa da rede. Até lá, o dia continua dele.` });
      return;
    }
    case "ARRIVED": {
      if (!d.arrivedAt || d.doorOkAt || d.cancelledAt || !deal.store) return;
      const n = { title: `${deal.courierName} chegou`, body: "Confira na porta se é a pessoa da CNH. Só depois ele vê as entregas." };
      const delivery: DeliveryOptions = { ttl: 3600 };
      await send("STORE", "chegou", n, { delivery });
      // o atendente também confere, na página da equipe
      const team = await db.storeStaff.findMany({ where: { storeId: deal.store.id, role: "ATTENDANT", ...activeStaff() }, select: { user: PERSON } });
      for (const m of team) if (m.user?.id !== deal.store.owner.id) await tell(m.user, "STORE", `chegou-${d.id}`, { ...n, url: `/equipe/${deal.store.slug}` }, { mail: "never", delivery });
      return;
    }
    case "SETTLE": {
      if (!d.closedBy || !d.closeVersion) return;
      const side = d.agreedAt ? d.closedBy : other(d.closedBy);
      const who = side === "STORE" ? deal.courierName : deal.storeName;
      await send(side, `acerto-${d.closeVersion}${d.agreedAt ? "-ok" : ""}`, {
        title: d.agreedAt ? "Acerto conferido" : "Confira o acerto",
        body: `${who} ${d.agreedAt ? "conferiu" : "mandou"} o acerto de ${day}${net ? `: ${net}` : ""}.${d.agreedAt ? "" : " Veja se está certo."}`,
      });
      return;
    }
    case "PAID": {
      if (!net) return;
      // ele pode tocar em Recebi antes de a loja marcar que pagou
      if (d.receivedAt) await send("STORE", "recebeu", { title: "Pagamento confirmado", body: `${deal.courierName} confirmou que recebeu ${net} de ${day}.` });
      else if (d.paidAt) await send("COURIER", `pagou-${d.paidAt.getTime()}`, { title: "Pagamento marcado", body: `${deal.storeName} marcou que pagou ${net}. Confira no banco antes de tocar em Recebi.` });
      return;
    }
    case "UNPAID": {
      if (!d.unpaidAt || d.receivedAt) return;
      if (d.unpaidReply) await send("COURIER", `resposta-pagamento-${d.unpaidAt.getTime()}`, { title: "A loja respondeu sobre o pagamento", body: `${deal.storeName} respondeu sobre ${day}. Abra para ver.` });
      else await send("STORE", `falta-pagar-${d.unpaidAt.getTime()}`, { title: "Pagamento ainda não confirmado", body: `${deal.courierName} ainda não recebeu${net ? ` ${net}` : ""} de ${day}. Responda em até 3 dias.`, button: "Responder" });
      return;
    }
    case "NO_SHOW": {
      if (!d.noShowAt || d.cancelledAt) return;
      if (d.noShowReply) await send("STORE", "resposta-presenca", { title: `${deal.courierName} respondeu`, body: `Sobre ${day}. Abra para ver.` });
      else await send("COURIER", "presenca", { title: "Conte como foi o dia", body: `${deal.storeName} tem uma dúvida sobre ${day}. Responda em até 48 horas.`, button: "Responder" });
    }
  }
}

/** Lembretes de 3 h ("ask") e de 1 h ("nudge"), chamados pela fila (queue.ts), que já conferiu se ainda valem */
export async function remindGoing(dayId: string, stage: "ask" | "nudge", now: Date): Promise<Told> {
  const d = await db.courierDay.findUnique({ where: { id: dayId }, ...DAY });
  if (!d || mixed(d.deal)) return "none";
  const { deal } = d;
  const start = startText(d.startsAt, zoneOf(deal), now);
  const delivery: DeliveryOptions = { ttl: Math.max(60, Math.round((d.startsAt.getTime() - now.getTime()) / 1000)) };
  const rider: Notice = {
    title: `${start}: ${deal.storeName}`,
    body: stage === "ask" ? "Você vai? Toque para responder." : "Você ainda não confirmou. Você vai?",
    url: dealUrl(deal, "COURIER"),
  };
  const told = [await tell(deal.profile?.user, "COURIER", `lembrete-${stage}-${d.id}`, rider, { mail: "never", delivery })];
  if (stage === "nudge")
    told.push(await tell(deal.store?.owner, "STORE", `lembrete-loja-${d.id}`, { title: `${deal.courierName} ainda não confirmou`, body: `${start}. Quer falar com ele?`, url: dealUrl(deal, "STORE") }, { delivery }));
  return told.includes("failed") ? "failed" : told.includes("sent") ? "sent" : "none";
}

/* ---------- caso ---------- */

async function caseNotice(kind: "CASE_OPEN" | "CASE_CLOSED", caseId: string, now: Date) {
  const c = await db.courierCase.findUnique({ where: { id: caseId } });
  if (!c || (c.status === "CLOSED") !== (kind === "CASE_CLOSED")) return;
  const [profile, store] = await Promise.all([
    c.profileId ? findProfile(c.profileId) : null,
    c.storeId ? db.store.findUnique({ where: { id: c.storeId }, select: { ...STORE.select, courierEntry: { select: { pausedAt: true, pausedUntil: true } } } }) : null,
  ]);
  if (profile && store && profile.isTest !== store.isTest) return;
  const test = Boolean(profile?.isTest || store?.isTest);
  const target: Side = c.target === "COURIER" ? "COURIER" : "STORE";
  const person = (side: Side) => (side === "COURIER" ? profile?.user : store?.owner);
  const home = (side: Side) => (side === "COURIER" ? APP.profile : "/painel/motoboys");

  if (kind === "CASE_CLOSED") {
    // relato comum nunca foi contado a quem foi relatado: não é aqui que ele fica sabendo
    const knew = c.autoPaused || c.defenseDue !== null || c.kind === "APPEAL";
    // tirado da rede, ou de volta depois da nova análise: o aviso do cadastro já conta (PROFILE_RESULT)
    const told = target === "COURIER" && (c.kind === "APPEAL" ? profile?.status === "APPROVED" : profile?.status === "REMOVED");
    if (knew && !told) await tell(person(target), target, `caso-fim-${c.id}`, { title: "Terminamos a análise", body: "Abra para ver a decisão.", url: home(target) }, { mail: "always" });
    const from = other(target);
    if (c.kind !== "APPEAL" && c.openedById && c.openedById === person(from)?.id)
      await tell(person(from), from, `caso-relato-${c.id}`, { title: "Terminamos a análise", body: "Vimos o que você contou para a gente. Obrigado por avisar.", url: home(from) });
    return;
  }

  const title = c.kind === "APPEAL" ? "Pedido de nova análise" : c.autoPaused || c.kind === "IDENTITY" ? "Caso urgente na rede de motoboys" : "Relato novo na rede de motoboys";
  await tellAdmins(test, `caso-${c.id}`, { title, body: "Abra para ver os dois lados.", url: "/admin/motoboys" });
  // pausa automática, ou o dono do Vitraa pediu a defesa antes de decidir
  if (!c.autoPaused && !c.defenseDue) return;

  // quem foi pausado sabe que foi, nunca por quem; quem tem dia marcado com ele pode desmarcar
  if (target === "COURIER" && profile) await profileResult(profile.id, now);
  const e = store?.courierEntry;
  if (target === "STORE" && store && e?.pausedAt && (!e.pausedUntil || e.pausedUntil > now))
    await tell(store.owner, "STORE", `loja-pausada-${c.id}`, { title: "Sua loja está pausada na rede", body: "Isso não é decisão final. Abra para ver e contar o seu lado.", url: "/painel/motoboys" }, { mail: "always" });
  const id = target === "COURIER" ? c.profileId : c.storeId;
  if (!id) return;
  const days = await db.courierDay.findMany({
    where: { cancelledAt: null, endedAt: null, endsAt: { gt: now }, ...(target === "COURIER" ? { profileId: id } : { deal: { storeId: id } }) },
    orderBy: { startsAt: "asc" },
    take: 50,
    ...DAY,
  });
  const side = other(target);
  for (const d of days) {
    const to = personOf(d.deal, side);
    if (mixed(d.deal) || !to || to.id === c.openedById) continue;
    await tell(to, side, `em-conferencia-${c.id}`, {
      title: "Confira um dia marcado",
      body: `O cadastro de ${side === "STORE" ? d.deal.courierName : d.deal.storeName} está em conferência. Se preferir, desmarque ${shortDay(d, zoneOf(d.deal))} sem registro.`,
      url: dealUrl(d.deal, side),
    });
  }
}

/* ---------- entrada ---------- */

/** Lança só se o banco falhar; envio que não saiu solta a marca e não lança */
export async function deliver(e: NetworkEvent, now = new Date()): Promise<void> {
  switch (e.kind) {
    case "PROFILE_SENT": {
      // o agente começa aqui, já em segundo plano. Import tardio: run.ts importa este arquivo
      const { checkSent } = await import("./auto-check/run");
      await checkSent(e.profileId);
      return;
    }
    case "PROFILE_WAITING": {
      const p = await findProfile(e.profileId);
      if (!p?.submittedAt) return;
      const fresh = p.status === "PENDING";
      // quem já está na rede e manda vários arquivos no mesmo dia: um aviso só
      return tellAdmins(p.isTest, `enviado-${p.id}-${fresh ? p.submittedAt.getTime() : localDayKey(now)}`, {
        title: fresh ? "Cadastro de motoboy para conferir" : "Documento novo de motoboy para conferir",
        body: `De ${cityName(p.citySlug)}. Responda ${ANSWER_BY}: depois disso as imagens são apagadas.`,
        url: `/admin/motoboys/${p.id}`,
      });
    }
    case "PROFILE_RESULT":
      return profileResult(e.profileId, now);
    case "PROFILE_CORRECTED":
      return corrected(e.profileId);
    case "CITY_OPEN":
      return cityOpen(e.citySlug);
    case "NETWORK_ON":
      return networkOn(e.citySlug);
    case "PIX_CHANGED": {
      const p = await findProfile(e.profileId);
      if (!p?.pixChangedAt) return;
      await tell(
        p.user, "COURIER", `pix-${p.id}-${p.pixChangedAt.getTime()}`,
        { title: "Sua chave Pix foi trocada", body: "Se foi você, está tudo certo. Se não foi você, troque a senha da conta e fale com a gente agora.", url: APP.profile },
        { mail: "always" },
      );
      return;
    }
    case "CPF_CLASH": {
      const p = await findProfile(e.profileId);
      if (p) await tellAdmins(p.isTest, `cpf-${p.id}-${localDayKey(now)}`, { title: "Cadastro de motoboy parado", body: "O CPF informado não pôde ser usado. Abra para conferir com a pessoa.", url: `/admin/motoboys/${p.id}` });
      return;
    }
    case "STORE_ASKED":
    case "STORE_ALLOWED": {
      const s = await db.store.findUnique({ where: { id: e.storeId }, select: { ...STORE.select, courierEntry: { select: { askedAt: true, allowedAt: true } } } });
      if (!s?.courierEntry || s.deletedAt) return;
      const { askedAt, allowedAt } = s.courierEntry;
      if (e.kind === "STORE_ASKED") {
        if (!allowedAt) await tellAdmins(s.isTest, `entrada-${s.id}-${askedAt.getTime()}`, { title: "Loja pedindo entrada na rede", body: `${s.name}, de ${s.city}. Abra para liberar.`, url: "/admin/motoboys" });
      } else if (allowedAt)
        await tell(s.owner, "STORE", `liberada-${s.id}-${allowedAt.getTime()}`, { title: "Sua loja já pode chamar motoboy", body: `${s.name} entrou na rede. Convide alguém ou publique uma vaga.`, url: "/painel/motoboys", button: "Chamar motoboy" });
      return;
    }
    case "JOB_OPEN":
      return jobOpen(e.jobId, now);
    case "APPLIED":
    case "INVITED":
    case "COUNTERED":
    case "CHANGED":
      return proposal(e.kind, e.dealId, now);
    case "CLOSED":
      return closed(e.dealId);
    case "UNDONE":
      return undone(e.dealId);
    case "CASE_OPEN":
    case "CASE_CLOSED":
      return caseNotice(e.kind, e.caseId, now);
    default:
      return dayNotice(e.kind, e.dayId);
  }
}

/* ---------- passada diária ---------- */

/** dias de calendário entre dois instantes, no relógio de São Paulo */
const daysBetween = (from: Date, to: Date) => Math.round((dayStart(localDayKey(to)).getTime() - dayStart(localDayKey(from)).getTime()) / DAY_MS);

/** Cadastro esperando uma pessoa: o dono do Vitraa é lembrado no 1º e no 3º dia, num aviso só */
async function waitingProfiles(now: Date): Promise<number> {
  const rows = await db.courierProfile.findMany({ where: { submittedAt: { not: null, lt: now }, isTest: false }, select: { id: true, isTest: true, submittedAt: true }, take: 200 });
  const turns = await turnsOf(rows, now);
  let due = 0;
  let late = false;
  for (const p of rows) {
    if (turns.get(p.id)?.by !== "PERSON") continue;
    const days = daysBetween(p.submittedAt!, now);
    const stage = days >= 3 ? 3 : days >= 1 ? 1 : 0;
    if (!stage || !(await rateLimit(`motoboy:espera-${stage}:${p.id}:${p.submittedAt!.getTime()}`, 1, ONCE_S)).ok) continue;
    due++;
    late ||= stage === 3;
  }
  if (due)
    await notifyAdmins(
      {
        title: due === 1 ? "Um cadastro de motoboy espera você" : `${due} cadastros de motoboy esperam você`,
        body: late ? "As imagens estão perto de ser apagadas. Depois disso, a pessoa precisa mandar de novo." : `A resposta sai ${ANSWER_BY} depois do envio. Passado o prazo, as imagens são apagadas.`,
        url: "/admin/motoboys",
        tag: "motoboy-espera",
      },
      "Aviso automático da rede de motoboys.",
    );
  return due;
}

type Run = { now: Date; mailer: typeof sendEmail; left: () => boolean };

/** CNH que vence em 30 e em 7 dias */
async function cnhEnding({ now, mailer, left }: Run): Promise<number> {
  const date = (plus: number) => new Date(new Date(`${localDayKey(now)}T00:00:00.000Z`).getTime() + plus * DAY_MS);
  const rows = await db.courierProfile.findMany({
    where: { status: { in: ["APPROVED", "PAUSED"] }, cnhExpires: { gte: date(0), lte: date(30) } },
    orderBy: { cnhExpires: "asc" },
    select: { id: true, cnhExpires: true, user: PERSON },
  });
  let sent = 0;
  for (const p of rows) {
    if (!left()) break;
    const day = p.cnhExpires!.toISOString().slice(0, 10);
    const stage = p.cnhExpires! <= date(7) ? 7 : 30;
    const n: Notice = { title: "Sua CNH está para vencer", body: `Ela vale até ${dayText(day)}. Renove e mande a nova para continuar aceitando trabalho.`, url: APP.profile };
    if ((await tell(p.user, "COURIER", `cnh-${stage}-${day}-${p.id}`, n, { mail: "always", mailer })) === "sent") sent++;
  }
  return sent;
}

/** Véspera do trabalho: dá tempo de se organizar ou de avisar a loja. Só no celular; no dia, a fila pergunta "Você vai?" */
async function workTomorrow({ now, left }: Run): Promise<number> {
  const rows = await db.courierDay.findMany({
    where: { cancelledAt: null, arrivedAt: null, endedAt: null, startsAt: { gt: now, lt: new Date(now.getTime() + 2 * DAY_MS) }, profileId: { not: null } },
    orderBy: { startsAt: "asc" },
    ...DAY,
  });
  let sent = 0;
  for (const d of rows) {
    if (!left()) break;
    const tz = zoneOf(d.deal);
    if (mixed(d.deal) || localDayKey(d.startsAt, tz) !== localDayKey(new Date(now.getTime() + DAY_MS), tz)) continue;
    const when = fullDay(d, tz);
    const n: Notice = { title: `Amanhã tem trabalho: ${d.deal.storeName}`, body: `${when.charAt(0).toUpperCase()}${when.slice(1)}. Não vai poder? Avise a loja hoje.`, url: dealUrl(d.deal, "COURIER") };
    if ((await tell(d.deal.profile?.user, "COURIER", `vespera-${d.id}`, n, { mail: "never", onceSec: 3 * DAY_S })) === "sent") sent++;
  }
  return sent;
}

/** Lembretes da moto, criados pela própria pessoa: um aviso por dia no máximo, e só no celular */
async function bikeDue({ now, left }: Run): Promise<number> {
  const rows = await db.riderBike.findMany({ where: { care: { not: {} }, user: { active: true, pushSubscriptions: { some: {} } } }, include: { user: PERSON }, orderBy: { userId: "asc" } });
  let sent = 0;
  for (const { user, ...bike } of rows) {
    if (!left()) break;
    for (const c of await dueCares(bike, now)) {
      const told = await tell(user, "COURIER", `moto-${c.mark}`, { title: "Lembrete da sua moto", body: `${careLine(c)}.`, url: "/motoboy/moto" }, { mail: "never", onceSec: 365 * DAY_S });
      if (told === "none") continue;
      if (told === "sent") sent++;
      break;
    }
  }
  return sent;
}

/** Aviso de emprego (seção 8.4 do desenho): os dois lados, no máximo uma vez por mês por dupla */
async function oftenTogether({ now, mailer, left }: Run): Promise<number> {
  const since = new Date(now.getTime() - 31 * DAY_MS);
  const pairs = await db.$queryRaw<{ storeId: string; profileId: string }[]>`
    SELECT d."storeId", d."profileId" FROM "CourierDay" y JOIN "CourierDeal" d ON d."id" = y."dealId"
    WHERE y."cancelledAt" IS NULL AND y."startsAt" > ${since} AND d."status" IN ('ACCEPTED', 'DONE') AND d."storeId" IS NOT NULL AND d."profileId" IS NOT NULL
    GROUP BY 1, 2 HAVING COUNT(*) >= 8`;
  let sent = 0;
  for (const p of pairs) {
    if (!left()) break;
    const [store, profile, days] = await Promise.all([
      db.store.findUnique({ where: { id: p.storeId }, ...STORE }),
      db.courierProfile.findUnique({ where: { id: p.profileId }, ...RIDER }),
      db.courierDay.findMany({ where: { cancelledAt: null, startsAt: { gt: since }, deal: { ...p, status: { in: ["ACCEPTED", "DONE"] } } }, select: { startsAt: true } }),
    ]);
    if (!store || !profile || store.deletedAt || store.isTest !== profile.isTest) continue;
    const text = employmentNotice(days.map((d) => d.startsAt), now, storeZone(store.state));
    if (!text) continue;
    const key = `emprego-${p.storeId}-${p.profileId}`;
    const how: How = { mailer, onceSec: 30 * DAY_S };
    const told = [
      await tell(store.owner, "STORE", key, { title: "Muitos dias com o mesmo motoboy", body: text, url: "/painel/motoboys" }, how),
      await tell(profile.user, "COURIER", key, { title: `Muitos dias com ${store.name}`, body: text, url: APP.deals.href }, how),
    ];
    if (told.includes("sent")) sent++;
  }
  return sent;
}

/** A faxina roda de madrugada e não acorda ninguém: o aviso de que os documentos sumiram sai aqui */
async function docsGone({ now, mailer, left }: Run): Promise<number> {
  const rows = await db.courierProfile.findMany({ where: { statusReason: DOCS_LATE, updatedAt: { gt: new Date(now.getTime() - 7 * DAY_MS) } }, select: { id: true, user: PERSON } });
  let sent = 0;
  for (const p of rows) {
    if (!left()) break;
    const n: Notice = { title: "Mande seus documentos de novo", body: DOCS_LATE, url: APP.profile, button: "Mandar de novo" };
    if ((await tell(p.user, "COURIER", `apagados-${p.id}`, n, { mail: "always", mailer, onceSec: 7 * DAY_S })) === "sent") sent++;
  }
  return sent;
}

/**
 * Quem pediu aviso porque a fila de conferência estava cheia, numa cidade já aberta. Avisa os mais antigos, um
 * por lugar livre: chamar a lista inteira encheria a fila de novo e quase todos achariam a porta fechada.
 */
async function roomAgain({ mailer, left }: Run): Promise<number> {
  const net = await network(db);
  if (net.mode === "OFF" || net.signupPaused || !net.cities.length) return 0;
  let room = QUEUE_MAX - (await waitingCount(db, false));
  let sent = 0;
  for (const w of room > 0 ? await waitlist() : []) {
    if (room <= 0 || !left()) break;
    if (!net.cities.includes(w.slug) || !servedCityBySlug(w.slug)) continue;
    const p = await db.user.findUnique({ where: { id: w.userId }, select: { ...PERSON.select, courierProfile: { select: { status: true } } } });
    if (p?.courierProfile && p.courierProfile.status !== "DRAFT") {
      // já mandou o cadastro: não há o que avisar
      await offList(w);
      continue;
    }
    if ((await tellWaiting(w, "Abriu lugar para mandar seu cadastro. São poucos por vez.", p, mailer)) !== "sent") continue;
    sent++;
    room--;
  }
  return sent;
}

/**
 * O que depende da data e não de um toque. Uma vez cada, mesmo rodando duas vezes no dia; uma parte que falha
 * não segura as outras. Passou de `budgetMs`, o resto fica para amanhã. Nunca lança.
 */
export async function sendDailyNotices(now = new Date(), budgetMs = 25_000) {
  const started = Date.now();
  const run: Run = { now, mailer: pacedMailer(), left: () => Date.now() - started < budgetMs };
  const part = (name: string, job: Promise<number>) =>
    job.catch((e) => {
      warn(name, e);
      return 0;
    });
  return {
    waiting: await part("espera", waitingProfiles(now)),
    tomorrow: await part("véspera", workTomorrow(run)),
    docs: await part("documentos", docsGone(run)),
    cnh: await part("cnh", cnhEnding(run)),
    bike: await part("moto", bikeDue(run)),
    often: await part("emprego", oftenTogether(run)),
    list: await part("lista de espera", roomAgain(run)),
  };
}
