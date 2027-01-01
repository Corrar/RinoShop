/** Avisos da rede de motoboys: quem recebe, por onde, uma vez só, e o que nunca aparece no texto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourierProfile } from "@prisma/client";
import type { NetworkEvent } from "@/lib/courier/types";
import { db } from "@/lib/db";
import { courierWorld, CPF, type TestUser } from "./courier-fixtures";
import { makeDay, makeDeal, makeJob, PROPOSAL, subscribe } from "./courier-ops-kit";

type Push = { to: string; title: string; body: string; url: string };
const out = vi.hoisted(() => ({ push: [] as { to: string; title: string; body: string; url: string }[], mail: [] as { to: string; subject: string; text: string }[], down: false, mailOk: true }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 503;
    body = "";
  }
  const sendNotification = async (s: { endpoint: string }, body: string) => {
    if (out.down) throw new WebPushError();
    out.push.push({ to: s.endpoint.split("/").pop()!, ...JSON.parse(body) });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => {
    if (!out.mailOk) return false;
    out.mail.push({ to, subject, text });
    return true;
  },
}));
// a folga entre e-mails não interessa aqui
vi.mock("@/lib/email-pace", async () => {
  const { sendEmail } = await import("@/lib/email");
  return { pacedMailer: () => sendEmail };
});

const { deliver, announce, sendDailyNotices, DOCS_LATE } = await import("@/lib/courier/notify");
const { saveCare, setKm } = await import("@/lib/courier/bike");
const { bannedIn } = await import("@/lib/courier/rules");
const { parseJobTerms } = await import("@/lib/courier/terms");
const { jobShifts, WEEK_CODES } = await import("@/lib/courier/week");

const w = courierWorld(`moto-aviso-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const soon = new Date(Date.now() + 2 * DAY);
let admin: TestUser;
/** tudo o que saiu no arquivo inteiro, para conferir as palavras no fim */
const all: string[] = [];

const SECRETS = { cpf: CPF, pix: "chave-pix-de-exemplo", phone: "18900000002", address: "Rua do Cliente, 99", blame: "furtou o celular", legal: "João Pereira", plate: "ABC1D23" };

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  await w.network();
  admin = await w.user("Dona do Vitraa", "ADMIN");
});
const flush = () => {
  all.push(...out.push.map((p) => `${p.title}\n${p.body}\n${p.url}`), ...out.mail.map((m) => `${m.subject}\n${m.text}`));
  out.push.length = out.mail.length = 0;
};
beforeEach(() => {
  flush();
  out.down = false;
  out.mailOk = true;
});
afterAll(async () => {
  await db.courierEvent.deleteMany({ where: { kind: "WAITLIST" } });
  await w.clean();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

const toMail = (u: { email: string }) => out.mail.filter((m) => m.to === u.email);
const toPush = (u: { id: string }): Push[] => out.push.filter((p) => p.to === u.id);
/** loja e motoboy de verdade (não de teste), os dois com aparelho */
async function pair(more: { store?: object; rider?: object; quiet?: boolean } = {}) {
  const { owner, store } = await w.store({ isTest: false, ...more.store });
  const { user, profile } = await w.rider({ isTest: false, pixSealed: "x", ...more.rider });
  if (!more.quiet) await Promise.all([subscribe(owner.id), subscribe(user.id)]);
  return { owner, store, user, profile };
}
const setProfile = (id: string, data: Partial<CourierProfile>) => db.courierProfile.update({ where: { id }, data: data as object });

describe("cadastro", () => {
  it("enviado e sem agente (aqui não há chave): vai para uma pessoa, e o dono do Vitraa recebe uma vez; já decidido, ninguém recebe", async () => {
    const { profile } = await pair({ rider: { status: "PENDING", submittedAt: new Date() } });
    await deliver({ kind: "PROFILE_SENT", profileId: profile.id });
    await vi.waitFor(() => expect(toMail(admin)).toHaveLength(1));
    await deliver({ kind: "PROFILE_SENT", profileId: profile.id });
    await deliver({ kind: "PROFILE_WAITING", profileId: profile.id });
    expect(toMail(admin)).toHaveLength(1);
    expect(toMail(admin)[0].text).toContain(`/admin/motoboys/${profile.id}`);
    // os documentos podem ter um dia quando o cadastro chega: sobram 3 para responder, não 4
    expect(toMail(admin)[0].text).toContain("Responda em até 3 dias");
    const { profile: done } = await pair({ rider: { submittedAt: null } });
    await deliver({ kind: "PROFILE_SENT", profileId: done.id });
    await deliver({ kind: "PROFILE_WAITING", profileId: done.id });
    expect(toMail(admin)).toHaveLength(1);
  });

  it("resultado: celular e e-mail, sem o motivo; em conferência, nada", async () => {
    for (const status of ["APPROVED", "FIX", "REJECTED", "PAUSED", "REMOVED"] as const) {
      const { user, profile } = await pair({ rider: { status, statusReason: SECRETS.blame } });
      await deliver({ kind: "PROFILE_RESULT", profileId: profile.id });
      expect([toPush(user).length, toMail(user).length], status).toEqual([1, 1]);
      expect(toPush(user)[0].url).toMatch(/^\/motoboy\//);
    }
    const { user, profile } = await pair({ rider: { status: "PENDING", submittedAt: new Date() } });
    await deliver({ kind: "PROFILE_RESULT", profileId: profile.id });
    expect(toPush(user)).toEqual([]);
  });

  it("mudança de quem já está na rede: a resposta fala da mudança, não do cadastro", async () => {
    for (const [action, title] of [["APPROVE", "Mudança conferida"], ["FIX", "Não deu para aceitar a mudança"]] as const) {
      const { user, profile } = await pair();
      await db.courierEvent.create({ data: { profileId: profile.id, kind: "CHECK", data: { action, first: false, reason: SECRETS.blame } } });
      await deliver({ kind: "PROFILE_RESULT", profileId: profile.id });
      // o motivo e o que foi conferido ficam na aba Perfil
      expect(toPush(user).map((p) => [p.title, p.url])).toEqual([[title, "/motoboy/perfil"]]);
    }
  });

  it("chave Pix trocada: celular e e-mail, sem a chave", async () => {
    const { user, profile } = await pair({ rider: { pixChangedAt: new Date() } });
    await deliver({ kind: "PIX_CHANGED", profileId: profile.id });
    expect([toPush(user).length, toMail(user).length]).toEqual([1, 1]);
    expect(toMail(user)[0].text).toContain("Se não foi você");
    expect(toPush(user)[0].url).toBe("/motoboy/perfil");
  });

  it("CPF repetido: só o dono do Vitraa", async () => {
    const { user, profile } = await pair({ rider: { status: "DRAFT" } });
    await deliver({ kind: "CPF_CLASH", profileId: profile.id });
    expect(toMail(admin)).toHaveLength(1);
    expect(toPush(user)).toEqual([]);
  });

  it("loja pede entrada e é liberada", async () => {
    const { owner, store } = await w.store({ isTest: false }, { allowedAt: null });
    await deliver({ kind: "STORE_ALLOWED", storeId: store.id });
    expect(out.mail).toEqual([]);
    await deliver({ kind: "STORE_ASKED", storeId: store.id });
    expect(toMail(admin)).toHaveLength(1);
    await db.courierStore.update({ where: { storeId: store.id }, data: { allowedAt: new Date() } });
    await deliver({ kind: "STORE_ALLOWED", storeId: store.id });
    // sem aparelho: vai por e-mail
    expect(toMail(owner)).toHaveLength(1);
    expect(toMail(owner)[0].text).toContain("/painel/motoboys");
  });
});

describe("vaga nova", () => {
  it("só motoboy disponível da cidade ou que atende lá, com o resumo da vaga", async () => {
    const { owner, store } = await w.store({ isTest: false });
    const rider = async (more: object = {}) => {
      const r = await w.rider({ isTest: false, ...more });
      await subscribe(r.user.id);
      return r;
    };
    const yes = [await rider(), await rider({ citySlug: "piacatu", alsoCities: ["rinopolis"] }), await rider({ status: "PAUSED", statusUntil: new Date(Date.now() - HOUR) })];
    const muted = await rider();
    await db.courierMute.create({ data: { storeId: store.id, profileId: muted.profile.id, by: "COURIER" } });
    const busy = await rider();
    await makeDay(await makeDeal(null, busy.profile.id, soon), soon);
    const no = [
      muted, busy, await rider({ available: false }), await rider({ citySlug: "piacatu" }), await rider({ status: "PENDING" }), await rider({ isTest: true }),
      await rider({ cnhExpires: new Date("2020-01-01") }), await rider({ status: "PAUSED", statusUntil: null }),
    ];
    const attendant = await rider();
    await db.storeStaff.create({ data: { storeId: store.id, userId: attendant.user.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
    const job = await makeJob(store.id, soon);
    await deliver({ kind: "JOB_OPEN", jobId: job.id });
    await deliver({ kind: "JOB_OPEN", jobId: job.id });
    for (const r of yes) expect(toPush(r.user)).toHaveLength(1);
    for (const r of [...no, attendant]) expect(toPush(r.user)).toEqual([]);
    expect(toPush(owner)).toEqual([]);
    const p = toPush(yes[0].user)[0];
    expect(p.url).toBe(`/motoboy/trabalhos/vaga/${job.code}`);
    expect(p.title).toBe("Vaga para motoboy em Rinópolis");
    expect(p.body).toContain("R$ 80 a diária + R$ 6 por entrega");
    // vaga nunca vai por e-mail
    expect(out.mail).toEqual([]);
  });

  it("quem marcou os dias só recebe a vaga que combina; quem não marcou recebe todas", async () => {
    const { store } = await w.store({ isTest: false });
    const rider = async (week: string[]) => {
      const r = await w.rider({ isTest: false, week });
      await subscribe(r.user.id);
      return r.user;
    };
    const job = await makeJob(store.id, soon);
    const t = parseJobTerms(job.terms);
    const fits = jobShifts(t.days[0], t.tz);
    const [all, yes, no] = [await rider([]), await rider([fits[0]]), await rider(WEEK_CODES.filter((c) => !fits.includes(c)))];
    await deliver({ kind: "JOB_OPEN", jobId: job.id });
    for (const u of [all, yes]) expect(toPush(u)).toHaveLength(1);
    expect(toPush(no)).toEqual([]);
  });

  it("quem está de folga não recebe; passada a data, recebe de novo", async () => {
    const { store } = await w.store({ isTest: false });
    const rider = async (awayUntil: Date) => {
      const r = await w.rider({ isTest: false, awayUntil });
      await subscribe(r.user.id);
      return r.user;
    };
    const [out_, back] = [await rider(new Date(Date.now() + 5 * DAY)), await rider(new Date(Date.now() - HOUR))];
    await deliver({ kind: "JOB_OPEN", jobId: (await makeJob(store.id, soon)).id });
    expect(toPush(out_)).toEqual([]);
    expect(toPush(back)).toHaveLength(1);
  });

  it("encerrada, de convite, vencida ou com a rede desligada: ninguém recebe", async () => {
    const { store } = await w.store({ isTest: false });
    const { user } = await w.rider({ isTest: false });
    await subscribe(user.id);
    const jobs = [
      await makeJob(store.id, soon, "OPEN", { closedAt: new Date() }),
      await makeJob(store.id, soon, "INVITE"),
      await makeJob(store.id, new Date(Date.now() - HOUR)),
      await makeJob(store.id, soon, "URGENT", { createdAt: new Date(Date.now() - HOUR) }),
    ];
    for (const j of jobs) await deliver({ kind: "JOB_OPEN", jobId: j.id });
    await w.network("OFF");
    await deliver({ kind: "JOB_OPEN", jobId: (await makeJob(store.id, soon)).id });
    await w.network();
    expect(toPush(user)).toEqual([]);
    await deliver({ kind: "JOB_OPEN", jobId: (await makeJob(store.id, soon, "URGENT")).id });
    expect(toPush(user)[0].title).toBe("Chamado urgente em Rinópolis");
  });
});

describe("proposta e contrato", () => {
  it("candidatura e outro valor vão para a loja, convite para o motoboy; por e-mail só sem aparelho", async () => {
    const { owner, store, user, profile } = await pair();
    const job = await makeJob(store.id, soon);
    const fresh = { ...PROPOSAL, expiresAt: new Date(Date.now() + HOUR) };
    const applied = await makeDeal(store.id, profile.id, soon, { ...fresh, jobId: job.id, waitingFor: "STORE" });
    await deliver({ kind: "APPLIED", dealId: applied.id });
    await deliver({ kind: "APPLIED", dealId: applied.id });
    expect(toPush(owner)).toHaveLength(1);
    expect(toPush(owner)[0].url).toBe(`/painel/motoboys/vaga/${job.id}`);
    const invite = await makeDeal(store.id, profile.id, soon, { ...fresh, waitingFor: "COURIER" });
    await deliver({ kind: "INVITED", dealId: invite.id });
    expect(toPush(user)).toHaveLength(1);
    expect(toPush(user)[0].url).toBe(`/motoboy/trabalhos/combinado/${invite.id}`);
    await db.courierDeal.update({ where: { id: invite.id }, data: { waitingFor: "STORE", version: 2, countered: true } });
    await deliver({ kind: "COUNTERED", dealId: invite.id });
    expect(toPush(owner)).toHaveLength(2);
    expect(out.mail).toEqual([]);

    // sem aparelho
    const b = await pair({ quiet: true });
    await deliver({ kind: "INVITED", dealId: (await makeDeal(b.store.id, b.profile.id, soon, { ...fresh, waitingFor: "COURIER" })).id });
    expect(toMail(b.user)).toHaveLength(1);
  });

  it("ele aceitou, mas a moto ou um item mudou depois do convite: a loja é chamada a confirmar", async () => {
    const { owner, store, user, profile } = await pair();
    const d = await makeDeal(store.id, profile.id, soon, { ...PROPOSAL, expiresAt: new Date(Date.now() + HOUR), waitingFor: "STORE", version: 2 });
    await deliver({ kind: "CHANGED", dealId: d.id });
    expect([toPush(owner).length, toPush(user).length]).toEqual([1, 0]);
    expect(toPush(owner)[0]).toMatchObject({ title: "João aceitou: falta você confirmar", body: expect.stringContaining("mudou"), url: `/painel/motoboys/combinado/${d.id}` });
  });

  it("proposta retirada ou vencida: nada", async () => {
    const { owner, store, user, profile } = await pair();
    const old = await makeDeal(store.id, profile.id, soon, { ...PROPOSAL, expiresAt: new Date(Date.now() - 1000), waitingFor: "COURIER" });
    const gone = await makeDeal(store.id, profile.id, soon, { ...PROPOSAL, status: "WITHDRAWN", expiresAt: soon, waitingFor: "STORE" });
    await deliver({ kind: "INVITED", dealId: old.id });
    await deliver({ kind: "APPLIED", dealId: gone.id });
    expect([...toPush(owner), ...toPush(user), ...out.mail]).toEqual([]);
  });

  it("fechado: os dois, celular e e-mail, com resumo, código e link; nunca o texto do contrato", async () => {
    const { owner, store, user, profile } = await pair();
    const d = await makeDeal(store.id, profile.id, soon, { contractSealed: "v1.TEXTO-DO-CONTRATO", contractHash: "abc123codigo" });
    await deliver({ kind: "CLOSED", dealId: d.id });
    for (const u of [owner, user]) {
      expect([toPush(u).length, toMail(u).length]).toEqual([1, 1]);
      const { text } = toMail(u)[0];
      expect(text).toContain("abc123codigo");
      expect(text).toContain("R$ 80 a diária + R$ 6 por entrega");
      expect(text).not.toContain("TEXTO-DO-CONTRATO");
    }
    expect(toMail(owner)[0].text).toContain(`/painel/motoboys/combinado/${d.id}`);
    expect(toMail(user)[0].text).toContain(`/motoboy/trabalhos/combinado/${d.id}`);
  });

  it("desfeito: só o outro lado", async () => {
    const { owner, store, user, profile } = await pair();
    const d = await makeDeal(store.id, profile.id, soon, { status: "CANCELLED", cancelledBy: "COURIER" });
    await deliver({ kind: "UNDONE", dealId: d.id });
    expect([toPush(owner).length, toMail(owner).length, toPush(user).length]).toEqual([1, 1, 0]);
  });
});

describe("o dia", () => {
  async function day(more: object = {}, deal: object = {}) {
    const p = await pair();
    const d = await makeDeal(p.store.id, p.profile.id, soon, deal);
    return { ...p, deal: d, day: await makeDay(d, soon, more) };
  }

  it("desmarcado: o outro lado, sem o motivo escrito; de volta atrás, ninguém", async () => {
    const x = await day({ cancelledAt: new Date(), cancelledBy: "STORE", cancelKind: "LATE", cancelReason: SECRETS.blame, lateFeeCents: 3000 });
    await deliver({ kind: "DAY_CANCELLED", dayId: x.day.id });
    await deliver({ kind: "DAY_CANCELLED", dayId: x.day.id });
    expect([toPush(x.user).length, toMail(x.user).length, toPush(x.owner).length]).toEqual([1, 1, 0]);
    expect(toPush(x.user)[0].body).toContain("R$ 30");
    const open = await day();
    await deliver({ kind: "DAY_CANCELLED", dayId: open.day.id });
    expect(toPush(open.user)).toEqual([]);
  });

  it("não era ele: o aviso leva aonde ele conta o seu lado, quando há caso para responder", async () => {
    const off = { cancelledAt: new Date(), cancelledBy: "STORE", cancelKind: "NOT_SAME_PERSON" };
    const [x, y] = [await day(off), await day(off)];
    const open = (p: typeof x, defenseDue: Date | null) => db.courierCase.create({ data: { kind: "IDENTITY", target: "COURIER", storeId: p.store.id, profileId: p.profile.id, dayId: p.day.id, reason: "FAKE_ID", defenseDue } });
    await open(x, soon);
    await open(y, null);
    for (const p of [x, y]) await deliver({ kind: "DAY_CANCELLED", dayId: p.day.id });
    expect(toPush(x.user)[0]).toMatchObject({ title: "Dia encerrado", url: "/motoboy/perfil#relato" });
    expect(toPush(y.user)[0].url).toBe(`/motoboy/trabalhos/combinado/${y.deal.id}`);
  });

  it("o motoboy que apagou a conta: a loja fica sabendo mesmo sem o perfil", async () => {
    const x = await day({ cancelledAt: new Date(), cancelledBy: "COURIER", cancelKind: "ADMIN" });
    await db.courierProfile.delete({ where: { id: x.profile.id } });
    await deliver({ kind: "DAY_CANCELLED", dayId: x.day.id });
    expect([toPush(x.owner).length, toMail(x.owner).length]).toEqual([1, 1]);
    expect(toPush(x.owner)[0].body).toContain("saiu da rede");
  });

  it("chegou: dono e atendentes, cada um na própria página; depois da porta, ninguém", async () => {
    const x = await day({ arrivedAt: new Date() });
    const [ana, zeca, old] = [await w.user("Ana"), await w.user("Zeca"), await w.user("Bia")];
    for (const u of [ana, zeca, old]) await subscribe(u.id);
    const staff = (userId: string, role: "ATTENDANT" | "COURIER", removedAt: Date | null = null) =>
      db.storeStaff.create({ data: { storeId: x.store.id, userId, role, name: "x", joinedAt: new Date(), removedAt } });
    await staff(ana.id, "ATTENDANT");
    await staff(zeca.id, "COURIER");
    await staff(old.id, "ATTENDANT", new Date());
    await deliver({ kind: "ARRIVED", dayId: x.day.id });
    expect(toPush(x.owner)[0].url).toBe(`/painel/motoboys/combinado/${x.deal.id}`);
    expect(toPush(ana)[0].url).toBe(`/equipe/${x.store.slug}`);
    expect([...toPush(zeca), ...toPush(old)]).toEqual([]);
    flush();
    const y = await day({ arrivedAt: new Date(), doorOkAt: new Date() });
    await deliver({ kind: "ARRIVED", dayId: y.day.id });
    expect(out.push).toEqual([]);
  });

  it("acerto, pago, recebido e não recebido: sempre quem precisa responder", async () => {
    const x = await day({ doorOkAt: new Date(), endedAt: new Date(), closeVersion: 1, closedBy: "COURIER", totalCents: 15_200, deliveries: 12 });
    const set = (data: object) => db.courierDay.update({ where: { id: x.day.id }, data });
    const dayId = x.day.id;
    await deliver({ kind: "SETTLE", dayId });
    expect(toPush(x.owner)[0].body).toContain("R$ 152");
    await set({ closeVersion: 2, closedBy: "STORE" });
    await deliver({ kind: "SETTLE", dayId });
    expect(toPush(x.user)).toHaveLength(1);
    await set({ agreedAt: new Date() });
    await deliver({ kind: "SETTLE", dayId });
    expect(toPush(x.owner)).toHaveLength(2);
    flush();
    await set({ paidAt: new Date(), inssCents: 200 });
    await deliver({ kind: "PAID", dayId });
    expect(toPush(x.user)[0].body).toContain("marcou que pagou R$ 150. Confira no banco antes de tocar em Recebi.");
    await set({ receivedAt: new Date() });
    await deliver({ kind: "PAID", dayId });
    expect(toPush(x.owner)).toHaveLength(1);
    flush();
    await set({ receivedAt: null, paidAt: null, unpaidAt: new Date() });
    await deliver({ kind: "UNPAID", dayId });
    expect(toPush(x.owner)[0].body).toContain("3 dias");
    await set({ unpaidReply: "DISAGREE" });
    await deliver({ kind: "UNPAID", dayId });
    expect(toPush(x.user)).toHaveLength(1);
  });

  it("'Recebi' antes de a loja marcar que pagou: ela também fica sabendo", async () => {
    const x = await day({ doorOkAt: new Date(), endedAt: new Date(), agreedAt: new Date(), closeVersion: 1, closedBy: "COURIER", totalCents: 15_200 });
    await deliver({ kind: "PAID", dayId: x.day.id });
    expect(out.push).toEqual([]);
    await db.courierDay.update({ where: { id: x.day.id }, data: { receivedAt: new Date() } });
    await deliver({ kind: "PAID", dayId: x.day.id });
    expect(toPush(x.owner)[0]).toMatchObject({ title: "Pagamento confirmado", body: expect.stringContaining("R$ 152") });
    expect(toPush(x.user)).toEqual([]);
  });

  it("ele pediu para mandar outro no lugar: só a loja, uma vez; depois de desmarcado, ninguém", async () => {
    const x = await day();
    await deliver({ kind: "REPLACE_ASKED", dayId: x.day.id });
    await deliver({ kind: "REPLACE_ASKED", dayId: x.day.id });
    expect([toPush(x.owner).length, toPush(x.user).length]).toEqual([1, 0]);
    expect(toPush(x.owner)[0]).toMatchObject({ title: "João quer mandar outro no lugar", url: `/painel/motoboys/combinado/${x.deal.id}` });
    const gone = await day({ cancelledAt: new Date(), cancelledBy: "STORE" });
    await deliver({ kind: "REPLACE_ASKED", dayId: gone.day.id });
    expect(toPush(gone.owner)).toEqual([]);
  });

  it("falta: o motoboy é chamado a responder, e a loja vê a resposta", async () => {
    const x = await day({ noShowAt: new Date() });
    await deliver({ kind: "NO_SHOW", dayId: x.day.id });
    expect(toPush(x.user)[0].body).toContain("48 horas");
    await db.courierDay.update({ where: { id: x.day.id }, data: { noShowReply: "CAME" } });
    await deliver({ kind: "NO_SHOW", dayId: x.day.id });
    expect(toPush(x.owner)).toHaveLength(1);
  });
});

it("dia desmarcado por decisão do Vitraa ou porque a loja saiu: o texto não culpa a loja, e diz o que ela deve", async () => {
  for (const [store, text] of [[{}, "foi desmarcado"], [{ deletedAt: new Date(), status: "DELETED" }, "saiu do Vitraa"]] as const) {
    const x = await pair();
    await db.store.update({ where: { id: x.store.id }, data: store });
    const day = await makeDay(await makeDeal(x.store.id, x.profile.id, soon), soon, { cancelledAt: new Date(), cancelledBy: "STORE", cancelKind: "ADMIN", lateFeeCents: 3000 });
    await deliver({ kind: "DAY_CANCELLED", dayId: day.id });
    expect(toPush(x.user)[0].body).toContain(text);
    expect(toPush(x.user)[0].body).not.toContain("desmarcou");
    expect(toPush(x.user)[0].body).toContain("a loja paga R$ 30");
  }
});

describe("caso", () => {
  it("grave: o dono do Vitraa, o pausado e a outra loja com dia marcado; nunca quem relatou nem o relato", async () => {
    const x = await pair();
    const other = await pair();
    await setProfile(x.profile.id, { status: "PAUSED", statusReason: "Furto ou golpe", statusUntil: new Date(Date.now() + 2 * DAY) });
    await makeDay(await makeDeal(other.store.id, x.profile.id, soon), soon);
    const reported = await makeDay(await makeDeal(x.store.id, x.profile.id, new Date(soon.getTime() + DAY)), new Date(soon.getTime() + DAY));
    const c = await db.courierCase.create({
      data: { kind: "REPORT", target: "COURIER", profileId: x.profile.id, storeId: x.store.id, dayId: reported.id, openedById: x.owner.id, reason: "THEFT", details: SECRETS.blame, autoPaused: true },
    });
    await deliver({ kind: "CASE_OPEN", caseId: c.id });
    await deliver({ kind: "PROFILE_RESULT", profileId: x.profile.id });
    expect(toMail(admin)).toHaveLength(1);
    expect(toPush(x.user)).toHaveLength(1);
    expect(toPush(x.owner)).toEqual([]);
    expect(toPush(other.owner)[0].body).toContain("está em conferência");
    expect(JSON.stringify([out.push, out.mail])).not.toMatch(/furto|roub|golpe/i);

    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED", closedAt: new Date() } });
    flush();
    await deliver({ kind: "CASE_OPEN", caseId: c.id });
    expect(out.push).toEqual([]);
    await deliver({ kind: "CASE_CLOSED", caseId: c.id });
    expect([toPush(x.user).length, toPush(x.owner).length]).toEqual([1, 1]);
  });

  it("tirado da rede: um aviso só, o do cadastro", async () => {
    const x = await pair({ rider: { status: "REMOVED", statusReason: SECRETS.blame } });
    const c = await db.courierCase.create({
      data: { kind: "REPORT", target: "COURIER", profileId: x.profile.id, reason: "THEFT", autoPaused: true, defenseDue: new Date(), status: "CLOSED", closedAt: new Date() },
    });
    await deliver({ kind: "PROFILE_RESULT", profileId: x.profile.id });
    await deliver({ kind: "CASE_CLOSED", caseId: c.id });
    expect(toPush(x.user)).toHaveLength(1);
  });

  it("o dono do Vitraa pausou uma loja para ouvir o lado dela: a loja é chamada", async () => {
    const x = await pair();
    await db.courierStore.update({ where: { storeId: x.store.id }, data: { pausedAt: new Date(), pausedUntil: new Date(Date.now() + 5 * DAY) } });
    const c = await db.courierCase.create({
      data: { kind: "REPORT", target: "STORE", storeId: x.store.id, profileId: x.profile.id, openedById: x.user.id, reason: "FAKE_JOB", status: "WAITING_DEFENSE", defenseDue: new Date(Date.now() + 5 * DAY) },
    });
    await deliver({ kind: "CASE_OPEN", caseId: c.id });
    expect([toPush(x.owner).length, toMail(x.owner).length, toPush(x.user).length]).toEqual([1, 1, 0]);
    expect(toPush(x.owner)[0].title).toBe("Sua loja está pausada na rede");
  });

  it("relato comum: quem foi relatado não é avisado de que existiu um relato", async () => {
    const x = await pair();
    const c = await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: x.profile.id, storeId: x.store.id, openedById: x.owner.id, reason: "OTHER", details: "" } });
    await deliver({ kind: "CASE_OPEN", caseId: c.id });
    expect(toMail(admin)).toHaveLength(1);
    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED", closedAt: new Date() } });
    await deliver({ kind: "CASE_CLOSED", caseId: c.id });
    expect(toPush(x.user)).toEqual([]);
    expect(toPush(x.owner)).toHaveLength(1);
  });
});

describe("mundo de teste", () => {
  it("nada de loja ou motoboy de teste chega ao dono do Vitraa nem a uma conta comum", async () => {
    const { store } = await w.store({}, { allowedAt: null });
    const { profile } = await w.rider({ status: "PENDING", submittedAt: new Date() });
    const real = await pair();
    const c = await db.courierCase.create({ data: { kind: "REPORT", target: "STORE", storeId: store.id, profileId: profile.id, reason: "OTHER", autoPaused: true } });
    const events: NetworkEvent[] = [
      { kind: "PROFILE_SENT", profileId: profile.id }, { kind: "CPF_CLASH", profileId: profile.id }, { kind: "STORE_ASKED", storeId: store.id }, { kind: "CASE_OPEN", caseId: c.id },
      // mistura que não deveria existir: loja de teste com motoboy comum
      { kind: "CLOSED", dealId: (await makeDeal(store.id, real.profile.id, soon)).id },
    ];
    for (const e of events) await deliver(e);
    expect(out.mail).toEqual([]);
    expect(out.push).toEqual([]);
  });
});

describe("quando o envio falha", () => {
  it("announce nunca lança, e o aviso que não saiu pode ir de novo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(announce({ kind: "CLOSED", dealId: "nao-existe" })).toBeUndefined();
    const { store, user, profile } = await pair();
    const d = await makeDeal(store.id, profile.id, soon, { ...PROPOSAL, expiresAt: soon, waitingFor: "COURIER" });
    out.down = true;
    out.mailOk = false;
    await deliver({ kind: "INVITED", dealId: d.id });
    expect(toPush(user)).toEqual([]);
    out.down = false;
    await deliver({ kind: "INVITED", dealId: d.id });
    expect(toPush(user)).toHaveLength(1);
    log.mockRestore();
  });
});

describe("a rede abre na cidade", () => {
  const wait = (u: { id: string }, citySlug: string, createdAt = new Date()) => db.courierEvent.create({ data: { kind: "WAITLIST", actorId: u.id, data: { citySlug }, createdAt } });
  const left = async (u: { id: string }) => (await db.courierEvent.findMany({ where: { kind: "WAITLIST", actorId: u.id } })).map((e) => (e.data as { citySlug: string }).citySlug);
  const open = (citySlug = "tres-lagoas") => deliver({ kind: "CITY_OPEN", citySlug });

  it("avisa quem espera por ela, uma vez cada, e tira da lista; as outras cidades continuam esperando", async () => {
    const [a, b, elsewhere] = [await w.user("Ana"), await w.user("Bia"), await w.user("Caio")];
    await subscribe(a.id);
    // dois pedidos da mesma pessoa valem um aviso
    for (const at of [new Date(Date.now() - DAY), new Date()]) await wait(a, "tres-lagoas", at);
    await wait(b, "tres-lagoas");
    await wait(elsewhere, "rinopolis");
    await Promise.all([open(), open()]);
    await open();
    expect([toPush(a).length, toMail(a).length, toMail(b).length, toPush(elsewhere).length + toMail(elsewhere).length]).toEqual([1, 0, 1, 0]);
    expect(toPush(a)[0]).toMatchObject({ title: "Cadastro de motoboy aberto em Três Lagoas", url: "/motoboys" });
    // ela ainda não tem cadastro: o rodapé não diz que tem
    expect([toMail(b)[0].text.includes("porque pediu"), toMail(b)[0].text.includes("tem cadastro")]).toEqual([true, false]);
    expect([await left(a), await left(b), await left(elsewhere)]).toEqual([[], [], ["rinopolis"]]);
    // entrou na lista de novo (os cadastros pararam): na próxima abertura, recebe de novo
    await wait(b, "tres-lagoas");
    await open();
    expect(toMail(b)).toHaveLength(2);
  });

  it("a rede ligou: quem já está aprovado na cidade é avisado uma vez; os outros, não", async () => {
    await w.network("ON", ["tres-lagoas"]);
    const near = async (more: Parameters<typeof w.rider>[0]) => (await w.rider({ citySlug: "tres-lagoas", ...more })).user;
    const [ok, waiting, far] = [await near({ status: "APPROVED" }), await near({ status: "PENDING" }), await near({ status: "APPROVED", citySlug: "rinopolis" })];
    const on = () => deliver({ kind: "NETWORK_ON", citySlug: "tres-lagoas" });
    await on();
    await on();
    expect([ok, waiting, far].map((u) => toMail(u).length)).toEqual([1, 0, 0]);
    expect(toMail(ok)[0].text).toContain("As lojas já podem publicar dias de entrega");
    // a rede voltou para trás antes de o aviso sair
    const late = await near({ status: "APPROVED" });
    await w.network("SIGNUP", ["tres-lagoas"]);
    await on();
    expect(toMail(late)).toHaveLength(0);
  });

  it("cidade fechada, cadastros parados ou rede desligada: ninguém é avisado e a lista fica", async () => {
    const a = await w.user("Ana");
    await wait(a, "piacatu");
    await open("piacatu");
    await open("marte");
    await w.network("ON", ["piacatu"]);
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: true } });
    await open("piacatu");
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: false, courierNetwork: "OFF" } });
    await open("piacatu");
    expect([toMail(a).length, await left(a)]).toEqual([0, ["piacatu"]]);
    // só recebendo cadastros já serve
    await w.network("SIGNUP", ["piacatu"]);
    await open("piacatu");
    expect([toMail(a).length, await left(a)]).toEqual([1, []]);
    await w.network();
  });

  it("não chegou: fica na lista para a próxima; conta desativada só sai", async () => {
    const [a, off] = [await w.user("Ana"), await w.user("Bia")];
    await db.user.update({ where: { id: off.id }, data: { active: false } });
    await wait(a, "tres-lagoas");
    await wait(off, "tres-lagoas");
    out.mailOk = false;
    await open();
    expect([await left(a), await left(off)]).toEqual([["tres-lagoas"], []]);
    out.mailOk = true;
    await open();
    expect([toMail(a).length, toMail(off).length, await left(a)]).toEqual([1, 0, []]);
  });
});

it("cadastro corrigido pelo dono: celular e e-mail, uma vez por correção, sem o que mudou", async () => {
  const { user, profile } = await pair();
  const fix = () => db.courierEvent.create({ data: { profileId: profile.id, kind: "CORRECTED", data: { fields: ["cpf"], reason: SECRETS.blame } } });
  await deliver({ kind: "PROFILE_CORRECTED", profileId: profile.id });
  expect(toPush(user)).toEqual([]);
  await fix();
  for (let i = 0; i < 2; i++) await deliver({ kind: "PROFILE_CORRECTED", profileId: profile.id });
  expect([toPush(user).length, toMail(user).length]).toEqual([1, 1]);
  await fix();
  await deliver({ kind: "PROFILE_CORRECTED", profileId: profile.id });
  expect(toPush(user)).toHaveLength(2);
  expect(toPush(user).every((p) => p.url === "/motoboy/perfil" && !p.body.includes("proposta"))).toBe(true);
});

it("cadastro corrigido com proposta que voltou: o aviso diz para aceitar de novo e abre os combinados", async () => {
  const { user, profile } = await pair();
  const fix = async (back: number, createdAt: Date) => {
    await db.courierEvent.create({ data: { profileId: profile.id, kind: "CORRECTED", data: { fields: ["cpf"] }, createdAt } });
    for (let i = 0; i < back; i++) await db.courierEvent.create({ data: { profileId: profile.id, kind: "SIGN_AGAIN", data: { version: 1 }, createdAt } });
    await deliver({ kind: "PROFILE_CORRECTED", profileId: profile.id });
  };
  await fix(1, new Date(Date.now() - 2 * 60_000));
  await fix(2, new Date(Date.now() - 60_000));
  // a correção de agora não mandou nada de volta: não repete o recado das outras
  await fix(0, new Date());
  const [one, two, none] = toPush(user);
  expect(one).toMatchObject({ url: "/motoboy/trabalhos" });
  expect(one.body).toContain("Uma proposta que você já tinha aceitado voltou para você aceitar de novo.");
  expect(two.body).toContain("2 propostas que você já tinha aceitado voltaram para você aceitar de novo.");
  expect(none).toMatchObject({ url: "/motoboy/perfil" });
  expect(none.body).not.toContain("proposta");
});

describe("passada diária", () => {
  // dias no relógio de São Paulo; longe de hoje, para não pegar linha de outro teste
  const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:17:00Z`);

  it("cadastro esperando: 1º e 3º dia, uma vez cada", async () => {
    // os que sobraram dos testes de cima não entram na conta
    await db.courierProfile.updateMany({ where: { submittedAt: { not: null } }, data: { submittedAt: null } });
    const { profile } = await pair({ quiet: true, rider: { status: "PENDING", submittedAt: at("2031-03-10", 22) } });
    await sendDailyNotices(at("2031-03-10", 23));
    expect(toMail(admin)).toEqual([]);
    for (const d of ["2031-03-11", "2031-03-11", "2031-03-12"]) await sendDailyNotices(at(d));
    expect(toMail(admin)).toHaveLength(1);
    expect(toMail(admin)[0].text).toContain("em até 3 dias");
    for (const d of ["2031-03-13", "2031-03-13"]) await sendDailyNotices(at(d));
    expect(toMail(admin)).toHaveLength(2);
    await setProfile(profile.id, { status: "APPROVED", submittedAt: null });
  });

  it("CNH que vence: 30 e 7 dias antes, uma vez cada, celular e e-mail", async () => {
    const { user } = await pair({ rider: { cnhExpires: new Date("2032-05-31T00:00:00Z") } });
    await sendDailyNotices(at("2032-04-30"));
    expect(toMail(user)).toEqual([]);
    for (const d of ["2032-05-01", "2032-05-01", "2032-05-02"]) await sendDailyNotices(at(d));
    expect([toPush(user).length, toMail(user).length]).toEqual([1, 1]);
    expect(toMail(user)[0].text).toContain("31/05/2032");
    for (const d of ["2032-05-24", "2032-05-25"]) await sendDailyNotices(at(d));
    expect(toMail(user)).toHaveLength(2);
    // vencida: a tela já diz
    await sendDailyNotices(at("2032-06-01"));
    expect(toMail(user)).toHaveLength(2);
  });

  it("véspera do trabalho: um aviso só, no celular; desmarcado, hoje ou depois de amanhã não avisam", async () => {
    const { store, user, profile } = await pair();
    const day = async (d: string, more: object = {}) => makeDay(await makeDeal(store.id, profile.id, at(d, 21)), at(d, 21), more);
    await day("2035-03-10");
    await day("2035-03-12");
    await day("2035-03-11", { cancelledAt: at("2035-03-09") });
    await day("2035-03-11");
    for (let i = 0; i < 2; i++) await sendDailyNotices(at("2035-03-10"));
    expect(toPush(user)).toHaveLength(1);
    expect(toPush(user)[0]).toMatchObject({ title: `Amanhã tem trabalho: ${store.name}` });
    expect(toPush(user)[0].body).toContain("das 18h17 às 23h17");
    expect(toMail(user)).toEqual([]);
  });

  it("lembrete da moto: perto e na hora, uma vez cada, só no celular", async () => {
    const { user } = await pair();
    await setKm(user.id, 1_000, at("2034-05-01"));
    await saveCare(user.id, "OIL", { every: 1_000, last: 1_000 }, at("2034-05-01"));
    await setKm(user.id, 1_500, at("2034-05-11"));
    await sendDailyNotices(at("2034-05-12"));
    expect(toPush(user)).toEqual([]);
    // 50 km por dia: em 19/05 faltam cerca de 100
    for (const d of ["2034-05-19", "2034-05-19", "2034-05-20"]) await sendDailyNotices(at(d));
    expect(toPush(user)).toHaveLength(1);
    expect(toPush(user)[0].body.replace(/\u00a0/g, " ")).toBe("Troca de óleo: faltam cerca de 100 km, lá por 21/05.");
    for (const d of ["2034-05-22", "2034-05-23"]) await sendDailyNotices(at(d));
    expect(toPush(user)).toHaveLength(2);
    expect(toMail(user)).toEqual([]);
  });

  it("8 dias em 30 avisam os dois lados; 7 não; o 9º no mesmo mês não repete", async () => {
    const { owner, store, user, profile } = await pair();
    const start = (n: number) => new Date(at("2033-08-01", 21).getTime() + n * 2 * DAY);
    // a véspera do trabalho também avisa a pessoa; aqui só contam os de emprego
    const often = (u: TestUser) => toPush(u).filter((n) => n.title.startsWith("Muitos dias"));
    const d = await makeDeal(store.id, profile.id, start(0));
    for (let n = 0; n < 7; n++) await makeDay(d, start(n));
    // desmarcado não conta
    await makeDay(d, start(20), { cancelledAt: new Date() });
    await sendDailyNotices(at("2033-08-10"));
    expect([...often(owner), ...often(user)]).toEqual([]);
    await makeDay(d, start(7));
    await sendDailyNotices(at("2033-08-10"));
    await sendDailyNotices(at("2033-08-10"));
    expect(often(owner)[0].body).toContain("Vocês combinaram 8 dias no último mês.");
    await makeDay(d, start(8));
    await sendDailyNotices(at("2033-08-12"));
    expect([often(owner).length, often(user).length]).toEqual([1, 1]);
    await sendDailyNotices(at("2033-09-02"));
    expect(often(owner)).toHaveLength(1);
  });

  it("documentos apagados por demora: a pessoa é avisada uma vez", async () => {
    const { user } = await pair({ rider: { status: "FIX", statusReason: DOCS_LATE } });
    await sendDailyNotices();
    await sendDailyNotices();
    expect([toPush(user).length, toMail(user).length]).toEqual([1, 1]);
    expect(toMail(user)[0].text).toContain(DOCS_LATE);
  });
});

describe("abriu lugar na fila de conferência", () => {
  const wait = (u: { id: string }, citySlug: string, minutesAgo: number) =>
    db.courierEvent.create({ data: { kind: "WAITLIST", actorId: u.id, data: { citySlug }, createdAt: new Date(Date.now() - minutesAgo * 60_000) } });
  const left = async (...people: { id: string }[]) => Promise.all(people.map((u) => db.courierEvent.count({ where: { kind: "WAITLIST", actorId: u.id } })));
  const told = (...people: { email: string }[]) => people.map((u) => toMail(u).length);
  /** `n` cadastros esperando a conferência, sem contar os que sobraram de outros testes */
  async function queue(n: number, more: object = {}) {
    await db.courierProfile.updateMany({ where: { status: "PENDING" }, data: { status: "DRAFT", submittedAt: null } });
    for (let i = 0; i < n; i++) await w.rider({ isTest: false, status: "PENDING", ...more });
  }
  beforeEach(async () => {
    await db.courierEvent.deleteMany({ where: { kind: "WAITLIST" } });
    await w.network();
  });

  it("fila cheia: ninguém. Com lugar: os mais antigos, só até encher, uma vez cada, e saem da lista", async () => {
    const [a, b, c] = [await w.user("Ana"), await w.user("Bia"), await w.user("Caio")];
    await wait(c, "rinopolis", 1);
    await wait(b, "tres-lagoas", 2);
    await wait(a, "rinopolis", 3);
    await queue(5);
    expect((await sendDailyNotices()).list).toBe(0);
    expect([told(a, b, c), await left(a, b, c)]).toEqual([[0, 0, 0], [1, 1, 1]]);
    await queue(3);
    expect((await sendDailyNotices()).list).toBe(2);
    expect([told(a, b, c), await left(a, b, c)]).toEqual([[1, 1, 0], [0, 0, 1]]);
    expect(toMail(b)[0].subject).toBe("Cadastro de motoboy aberto em Três Lagoas");
    expect(toMail(a)[0].text).toContain("porque pediu");
    // no dia seguinte, quem faltou; quem já foi avisado não recebe de novo
    await sendDailyNotices();
    await sendDailyNotices();
    expect([told(a, b, c), await left(a, b, c)]).toEqual([[1, 1, 1], [0, 0, 0]]);
  });

  it("cadastro de teste não ocupa lugar", async () => {
    const a = await w.user("Ana");
    await wait(a, "rinopolis", 1);
    await queue(5, { isTest: true });
    await sendDailyNotices();
    expect(told(a)).toEqual([1]);
  });

  it("cidade fechada, cadastros parados ou rede desligada: ninguém, e a lista fica", async () => {
    const a = await w.user("Ana");
    await wait(a, "piacatu", 1);
    await queue(0);
    await sendDailyNotices();
    await w.network("ON", ["piacatu"]);
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: true } });
    await sendDailyNotices();
    await db.settings.update({ where: { id: "global" }, data: { courierSignupPaused: false, courierNetwork: "OFF" } });
    await sendDailyNotices();
    expect([told(a), await left(a)]).toEqual([[0], [1]]);
    await w.network("SIGNUP", ["piacatu"]);
    await sendDailyNotices();
    expect([told(a), await left(a)]).toEqual([[1], [0]]);
  });

  it("quem já mandou o cadastro sai da lista sem aviso e não gasta o lugar; quem parou no rascunho é avisado", async () => {
    await queue(4);
    const sent = await w.rider({ isTest: false });
    const draft = await w.rider({ isTest: false, status: "DRAFT", checkedAt: null });
    await wait(sent.user, "rinopolis", 2);
    await wait(draft.user, "rinopolis", 1);
    await sendDailyNotices();
    expect([told(sent.user, draft.user), await left(sent.user, draft.user)]).toEqual([[0, 1], [0, 0]]);
  });

  it("não chegou: continua na lista e não gasta o lugar de quem vem depois", async () => {
    const [a, off] = [await w.user("Ana"), await w.user("Bia")];
    await db.user.update({ where: { id: off.id }, data: { active: false } });
    await wait(off, "rinopolis", 2);
    await wait(a, "rinopolis", 1);
    await queue(4);
    out.mailOk = false;
    await sendDailyNotices();
    expect(await left(a, off)).toEqual([1, 0]);
    out.mailOk = true;
    await sendDailyNotices();
    expect([told(a, off), await left(a)]).toEqual([[1, 0], [0]]);
  });
});

it("nenhum texto usa palavra proibida, CPF, Pix, telefone, placa, endereço, nome completo ou acusação", () => {
  flush();
  expect(all.length).toBeGreaterThan(50);
  for (const t of all) {
    // o e-mail repete o rodapé do Vitraa; a palavra proibida vale para tudo
    expect(bannedIn(t), t).toEqual([]);
    for (const s of Object.values(SECRETS)) expect(t).not.toContain(s);
    expect(t).not.toMatch(/undefined|null|NaN|\d{3}\.\d{3}\.\d{3}-\d{2}/);
  }
});
