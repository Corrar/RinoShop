/** Ações das telas do motoboy: de quem é, o que o servidor recusa mesmo com a tela burlada, e o toque repetido. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { TestUser } from "./courier-fixtures";
import { closedDeal, dayOf, dealOf } from "./courier-day-kit";
import { dealWorld, form, HOUR, key, must, PIX, signBy } from "./courier-deal-kit";

let me: TestUser | null = null;
class Redirect extends Error {}
class NotFound extends Error {}
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => { throw new Redirect(to); },
  notFound: () => { throw new NotFound("404"); },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9", "user-agent": "Celular de teste" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/public-cache")>()), revalidatePath: () => undefined }));
vi.mock("@/lib/courier/notify", () => ({ announce: () => undefined }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => me,
  requireUser: async (_roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    return me;
  },
}));

const a = await import("@/app/(site)/motoboys/actions");
const { publishJob, sendInvite } = await import("@/lib/courier/deal");

const w = dealWorld(`moto-telas-${randomUUID().slice(0, 8)}`);
type Rider = Awaited<ReturnType<typeof w.rider>>;
type Shop = Awaited<ReturnType<typeof w.store>>;
let shop: Shop;
let joao: Rider;
let outro: Rider;
const read = () => ({ read: true, readAgoMs: 5_000 });
const dealId = (r: { data?: Record<string, unknown> }) => String(r.data?.dealId);
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const NEW_PIX = "outra-chave@exemplo.invalid";
const past = (h: number) => new Date(Date.now() - h * HOUR);

beforeAll(async () => {
  await w.network();
  shop = await w.store();
  joao = await w.rider();
  outro = await w.rider();
});
beforeEach(async () => {
  me = joao.user;
  await w.network();
});
afterAll(() => w.clean());

async function job(more: Record<string, unknown> = {}) {
  const r = must(await publishJob(shop.store.id, form(more), key(), new Date()));
  const row = await db.courierJob.findUniqueOrThrow({ where: { id: r.jobId } });
  return { code: r.code, starts: (row.terms as { days: { start: string }[] }).days.map((d) => d.start) };
}
async function invite(rider = joao, more: Record<string, unknown> = {}) {
  const r = must(await sendInvite(shop.store.id, rider.profile.id, { ...form(more), missingAck: ["course", "redPlate", "inspection"] }, signBy(shop.owner.id, new Date()), key(), new Date()));
  return dealOf(r.dealId);
}

describe("id de outra pessoa é não encontrado, e nada muda", () => {
  it("combinado, dia, acerto e pagamento", async () => {
    const start = past(30);
    const { deal, day } = await closedDeal(shop, outro, [
      { start, arrivedAt: start, doorOkAt: start, endedAt: past(25), closeVersion: 1, closedBy: "STORE", appCount: 3, deliveries: 3, farDeliveries: 0, extraCents: 0, totalCents: 9_800, dueAt: past(20) },
    ]);
    const before = [await dealOf(deal.id), await dayOf(day.id)];
    for (const run of [
      () => a.acceptAction(deal.id, { version: 1, termsHash: "h" }, read()),
      () => a.declineAction(deal.id),
      () => a.withdrawAction(deal.id),
      () => a.undoAction(deal.id),
      () => a.counterAction(deal.id, { version: 1, perCents: 700 }, read()),
      () => a.previewCounterAction(deal.id, { perCents: 700 }),
      () => a.reviewAction(deal.id, { goodWork: true, asAgreed: true, again: true }),
      () => a.reportAction(deal.id, "OTHER", "teste de outra pessoa"),
      () => a.muteAction(deal.id, true),
      () => a.goingAction(day.id, true),
      () => a.goingAction(day.id, false),
      () => a.askReplaceAction(day.id),
      () => a.arriveAction(day.id),
      () => a.endDayAction(day.id),
      () => a.cancelDayAction(day.id, "RAIN"),
      () => a.cancelPreviewAction(day.id),
      () => a.noteBikeAction(day.id, "OUT", null, fd({ km: "10", fuel: "cheio", damage: "" })),
      () => a.agreeBikeAction(day.id, "OUT", ""),
      () => a.settleAction(day.id, 1, null, fd({ deliveries: "9", far: "0", extra: "", extraNote: "" })),
      () => a.agreeSettlementAction(day.id, 1),
      () => a.receivedAction(day.id),
      () => a.unpaidAction(day.id),
      () => a.noShowAction(day.id, "CAME"),
    ])
      await expect(run(), run.toString()).rejects.toBeInstanceOf(NotFound);
    expect([await dealOf(deal.id), await dayOf(day.id)]).toEqual(before);
    expect(await db.courierCase.count({ where: { profileId: outro.profile.id } })).toBe(0);
    expect(await db.courierMute.count({ where: { profileId: outro.profile.id } })).toBe(0);
  });

  it("o dono da loja não usa os botões do motoboy", async () => {
    const start = past(60);
    const { deal, day } = await closedDeal(shop, outro, [{ start, arrivedAt: start, doorOkAt: start, endedAt: past(55), agreedAt: past(54), totalCents: 9_800, closeVersion: 1, dueAt: past(20) }]);
    me = shop.owner;
    expect((await a.receivedAction(day.id)).ok).toBe(false);
    expect((await a.muteAction(deal.id, true)).ok).toBe(false);
    expect(await a.cancelPreviewAction(day.id)).toBeNull();
    expect((await dayOf(day.id)).receivedAt).toBeNull();
  });

  it("a chave Pix e o cadastro que mudam são sempre os de quem está logado", async () => {
    const before = (await db.courierProfile.findUniqueOrThrow({ where: { id: outro.profile.id } })).pixSealed;
    const r = await a.pixAction(null, fd({ pix: NEW_PIX, userId: outro.user.id, profileId: outro.profile.id }));
    expect(r?.ok, JSON.stringify(r)).toBe(true);
    // a chave nunca volta na resposta
    expect(JSON.stringify(r)).not.toContain(NEW_PIX);
    expect((await db.courierProfile.findUniqueOrThrow({ where: { id: outro.profile.id } })).pixSealed).toBe(before);
    expect((await db.courierProfile.findUniqueOrThrow({ where: { id: joao.profile.id } })).pixChangedAt).not.toBeNull();
  });

  it("dias e horários: guarda só os de quem está logado, limpa o que não existe e dá para apagar", async () => {
    const week = async (id: string) => (await db.courierProfile.findUniqueOrThrow({ where: { id } })).week;
    expect((await a.weekAction(["6N", "5N", "xx", "6N"])).ok).toBe(true);
    expect(await week(joao.profile.id)).toEqual(["5N", "6N"]);
    expect(await week(outro.profile.id)).toEqual([]);
    expect((await a.weekAction([])).ok).toBe(true);
    expect(await week(joao.profile.id)).toEqual([]);
  });

  it("sem conta: manda entrar ou diz que a sessão acabou", async () => {
    me = null;
    await expect(a.declineAction("qualquer")).rejects.toBeInstanceOf(Redirect);
    await expect(a.applyAction("abc12345", { starts: [] }, read(), key())).rejects.toBeInstanceOf(Redirect);
    expect((await a.pixAction(null, fd({ pix: PIX })))?.ok).toBe(false);
    expect((await a.savePartAction(1, null, fd({})))?.ok).toBe(false);
  });
});

describe("vaga e contrato", () => {
  it("sem marcar Li o contrato o servidor recusa e não grava nada", async () => {
    const j = await job();
    for (const no of [{ read: false, readAgoMs: 0 }, { read: "true" as unknown as boolean, readAgoMs: 0 }, { read: true, readAgoMs: 25 * HOUR }]) {
      const r = await a.applyAction(j.code, { starts: j.starts }, no, key());
      expect(r.ok).toBe(false);
      expect(r.errors?.read).toBeTruthy();
    }
    const d = await invite();
    expect((await a.acceptAction(d.id, { version: d.version, termsHash: d.termsHash }, { read: false, readAgoMs: 0 })).ok).toBe(false);
    expect((await dealOf(d.id)).status).toBe("PROPOSED");
    expect(await db.courierDeal.count({ where: { job: { code: j.code } } })).toBe(0);
    await a.declineAction(d.id);
  });

  it("celular com o relógio errado assina: a hora da leitura sai do relógio daqui", async () => {
    // leu há 40 s; o relógio do celular andou para trás enquanto lia; o navegador mandou lixo
    for (const [ago, most] of [[40_000, 60_000], [-3 * HOUR, 20_000], [Number.NaN, 20_000], ["x" as unknown as number, 20_000]] as const) {
      const j = await job({ days: [form().days[0]], from: "06:00", to: "08:00" });
      const r = await a.applyAction(j.code, { starts: j.starts }, { read: true, readAgoMs: ago }, key());
      expect(r.ok, JSON.stringify(r)).toBe(true);
      const { readAt, acceptedAt } = await db.courierSignature.findFirstOrThrow({ where: { dealId: dealId(r) } });
      expect(readAt.getTime()).toBeLessThanOrEqual(acceptedAt.getTime());
      expect(acceptedAt.getTime() - readAt.getTime()).toBeLessThan(most);
      await a.withdrawAction(dealId(r));
    }
  });

  it("mostra o contrato antes, guarda as respostas de segurança e o mesmo toque não cria outro", async () => {
    const j = await job({ days: [form().days[0]], from: "09:00", to: "12:00" });
    const p = await a.previewJobAction(j.code, { starts: j.starts });
    expect(p.ok && p.askSafety).toBe(true);
    expect(p.ok && p.contract.text).toContain("Contrato de prestação de serviço de entrega");
    // antes de fechar, o documento da loja vem encoberto
    expect(p.ok && p.contract.text).not.toContain("11.222.333/0001-81");
    const k = key();
    const send = () => a.applyAction(j.code, { starts: j.starts }, read(), k, { contactName: "Ana", contactPhone: "18900000009", insurance: "YES", inss: "NO" });
    const [one, two] = [await send(), await send()];
    expect(one.ok, JSON.stringify(one)).toBe(true);
    expect(dealId(two)).toBe(dealId(one));
    expect(await db.courierDeal.count({ where: { job: { code: j.code } } })).toBe(1);
    expect((await db.courierProfile.findUniqueOrThrow({ where: { id: joao.profile.id } })).insurance).toBe("YES");
    expect((await a.withdrawAction(dealId(one))).ok).toBe(true);
    expect((await dealOf(dealId(one))).status).toBe("WITHDRAWN");
  });

  it("outro valor: o contrato da leitura já traz o valor proposto", async () => {
    const d = await invite();
    const p = await a.previewCounterAction(d.id, { perCents: 750 });
    expect(p.ok && p.contract.text).toContain("R$ 7,50 por entrega");
    expect((await a.previewCounterAction(d.id, {})).ok).toBe(false);
    expect((await a.previewCounterAction(d.id, { perCents: 9 })).ok).toBe(false);
    expect((await dealOf(d.id)).version).toBe(d.version);
    const r = await a.counterAction(d.id, { version: d.version, perCents: 750 }, read());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await dealOf(d.id)).toMatchObject({ waitingFor: "STORE", countered: true, version: d.version + 1 });
    await a.withdrawAction(d.id);
  });

  it("aceitar o convite fecha, o segundo toque responde igual e dá para desfazer", async () => {
    const d = await invite();
    const go = () => a.acceptAction(d.id, { version: d.version, termsHash: d.termsHash }, read());
    const [one, two] = [await go(), await go()];
    expect(one, JSON.stringify(one)).toMatchObject({ ok: true, data: { closed: true } });
    expect(two).toMatchObject({ ok: true, data: { closed: true } });
    expect(await db.courierDay.count({ where: { dealId: d.id } })).toBe(1);
    expect((await a.undoAction(d.id)).ok).toBe(true);
    expect((await dealOf(d.id)).status).toBe("CANCELLED");
  });

  it("rede desligada: não aceita trabalho novo, mas acerta o que já foi fechado", async () => {
    const d = await invite();
    const start = past(50);
    const { day } = await closedDeal(shop, joao, [{ start, arrivedAt: start, doorOkAt: start, endedAt: past(45), closeVersion: 1, closedBy: "STORE", appCount: 3, deliveries: 3, farDeliveries: 0, extraCents: 0, totalCents: 9_800, dueAt: past(40) }]);
    await w.network("OFF");
    const no = await a.acceptAction(d.id, { version: d.version, termsHash: d.termsHash }, read());
    expect(no).toMatchObject({ ok: false, message: "A rede de motoboys está desligada agora." });
    expect((await a.agreeSettlementAction(day.id, 1)).ok).toBe(true);
    expect((await a.receivedAction(day.id)).ok).toBe(true);
    expect((await a.receivedAction(day.id)).ok).toBe(true);
    expect((await a.pixAction(null, fd({ pix: "18900000002" })))?.ok).toBe(true);
    expect((await dayOf(day.id)).receivedAt).not.toBeNull();
    expect((await a.declineAction(d.id)).ok).toBe(true);
  });
});

describe("o dia", () => {
  it("corrige o acerto com o que digitou; texto solto no lugar de número é recusado", async () => {
    const start = past(80);
    const { day } = await closedDeal(shop, joao, [{ start, arrivedAt: start, doorOkAt: start, endedAt: past(75), closeVersion: 1, closedBy: "STORE", appCount: 9, deliveries: 9, farDeliveries: 0, extraCents: 0, totalCents: 13_400 }]);
    expect((await a.settleAction(day.id, 1, null, fd({ deliveries: "doze", far: "0", extra: "", extraNote: "" })))?.ok).toBe(false);
    expect((await a.settleAction(day.id, 1, null, fd({ deliveries: "12", far: "0", extra: "5,00", extraNote: "" })))?.ok).toBe(false);
    const r = await a.settleAction(day.id, 1, null, fd({ deliveries: "12", far: "0", extra: "5,00", extraNote: "Gelo" }));
    expect(r?.ok, JSON.stringify(r)).toBe(true);
    // R$ 80 + 12 × R$ 6 + R$ 5
    expect(await dayOf(day.id)).toMatchObject({ deliveries: 12, extraCents: 500, totalCents: 15_700, closedBy: "COURIER", closeVersion: 2 });
    // não confere o próprio acerto
    expect((await a.agreeSettlementAction(day.id, 2)).ok).toBe(false);
  });

  it("diz antes se desmarcar deixa registro", async () => {
    const far = await closedDeal(shop, joao, [{ start: new Date(Date.now() + 90 * HOUR) }]);
    const near = await closedDeal(shop, joao, [{ start: new Date(Date.now() + 10 * HOUR) }]);
    expect(await a.cancelPreviewAction(far.day.id)).toEqual({ kind: "FREE" });
    expect(await a.cancelPreviewAction(near.day.id)).toEqual({ kind: "LATE" });
    const off = await closedDeal(shop, joao, [{ start: new Date(Date.now() + 200 * HOUR), cancelledAt: new Date(), cancelledBy: "STORE", cancelKind: "FREE" }]);
    expect(await a.cancelPreviewAction(off.day.id)).toEqual({ over: "Este dia já foi desmarcado." });
    expect((await a.askReplaceAction(near.day.id)).ok).toBe(true);
    expect((await a.goingAction(near.day.id, true)).ok).toBe(true);
    expect((await a.cancelDayAction(near.day.id, "BREAKDOWN")).ok).toBe(true);
    expect(await dayOf(near.day.id)).toMatchObject({ cancelKind: "LATE", cancelledBy: "COURIER", cancelReason: "Defeito na moto" });
  });

  it("não quero esta loja e tive um problema valem só para a loja daquele combinado", async () => {
    const start = past(200);
    const { deal, day } = await closedDeal(shop, joao, [{ start, doorOkAt: start, endedAt: past(195), agreedAt: past(190), receivedAt: past(190), totalCents: 8_000, closeVersion: 1 }]);
    expect((await a.muteAction(deal.id, true)).ok).toBe(true);
    expect(await db.courierMute.findMany({ where: { profileId: joao.profile.id } })).toMatchObject([{ storeId: shop.store.id, by: "COURIER" }]);
    expect((await a.muteAction(deal.id, false)).ok).toBe(true);
    expect((await a.reportAction(deal.id, "motivo inventado", "abc")).ok).toBe(false);
    expect((await a.reportAction(deal.id, "UNSAFE_BIKE", "Freio ruim", day.id)).ok).toBe(true);
    expect(await db.courierCase.findFirst({ where: { profileId: joao.profile.id } })).toMatchObject({ target: "STORE", storeId: shop.store.id, dayId: day.id, reason: "UNSAFE_BIKE" });
  });
});

describe("cadastro", () => {
  it("quem não pode para na tela 1 e nada é guardado", async () => {
    me = await w.user("Pedro Alves");
    const one = { birth: "1990-05-10", catA: "yes", twoYears: "yes", ear: "yes", expires: "2030-01-10", citySlug: "rinopolis" };
    const no = await a.savePartAction(1, null, fd({ ...one, ear: "no" }));
    expect(no?.message).toBe("Falta a observação EAR na sua CNH. Peça a inclusão no Detran e volte aqui.");
    expect(await db.courierProfile.count({ where: { userId: me.id } })).toBe(0);
    expect((await a.savePartAction(1, null, fd({ ...one, store: shop.store.slug })))?.ok).toBe(true);
    // a tela 2 manda várias cidades com o mesmo nome de campo
    const two = fd({ legalName: "Pedro Alves", publicName: "Pedro", cpf: "111.444.777-35", phone: "(18) 90000-0004", hasBike: "no", hasBag: "no", course: "NO" });
    two.append("alsoCities", "tres-lagoas");
    two.append("alsoCities", "piacatu");
    const r = await a.savePartAction(2, null, two);
    expect(r?.ok, JSON.stringify(r)).toBe(true);
    expect(JSON.stringify(r)).not.toContain("111");
    expect(await db.courierProfile.findUniqueOrThrow({ where: { userId: me.id } })).toMatchObject({ alsoCities: ["tres-lagoas", "piacatu"], hasBike: false, invitedById: shop.store.id });
    // enviar sem as caixas nem os documentos: o servidor diz tudo o que falta
    const all = await a.submitAction(null, fd({}));
    expect(Object.keys(all?.errors ?? {})).toEqual(expect.arrayContaining(["truth", "documents", "terms", "liability", "CNH", "email"]));
    expect(all?.errors).not.toHaveProperty("SELFIE");
  });
});
