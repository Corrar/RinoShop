/**
 * Ações das telas da loja (/painel/motoboys e a porta de /equipe): quem pode chamar cada uma, e o que elas devolvem.
 * As regras de cada serviço têm os próprios testes; aqui é a porta de entrada: sessão, papel e dono da loja.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { CPF_2, type TestUser } from "./courier-fixtures";
import { closedDeal, dayOf, dealOf, HOUR, later, MIN, type Rider, type Shop } from "./courier-day-kit";
import { dealWorld, form, MISSING, NOW } from "./courier-deal-kit";

const who = vi.hoisted(() => ({ user: null as { id: string; role: string } | null }));
vi.mock("@/lib/auth", async (orig) => {
  const { redirect } = await import("next/navigation");
  const { db: base } = await import("@/lib/db");
  const requireUser = async (roles?: string[]) => {
    if (!who.user) return redirect("/entrar");
    if (roles && !roles.includes(who.user.role)) return redirect("/");
    return who.user;
  };
  return {
    ...(await orig<object>()),
    getCurrentUser: async () => who.user,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser(["MERCHANT", "ADMIN"]);
      const store = await base.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, orderBy: { createdAt: "asc" } });
      if (!store) redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7", "user-agent": "Celular de teste" }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => undefined }));
vi.mock("@/lib/courier/notify", async (orig) => ({ ...(await orig<object>()), announce: () => undefined }));

const a = await import("@/app/painel/motoboys/actions");

const w = dealWorld(`moto-lojaacoes-${randomUUID().slice(0, 8)}`);
let shop: Shop, second: Shop, rider: Rider, desk: TestUser;

const as = (u: TestUser | null) => void (who.user = u);
/** o que o Next lança em redirect() e notFound() */
const digest = async (p: Promise<unknown>) => p.then((r) => `passou: ${JSON.stringify(r)}`, (e: { digest?: string }) => e.digest ?? String(e));
const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
const fd = (o: Record<string, unknown>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, String(x));
  return f;
};
const sign = { read: true, readAgoMs: 5_000 };
const key = () => randomUUID();

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  await w.network();
  shop = await w.store();
  second = await w.store({ name: "Lanches Y" });
  rider = await w.rider();
  desk = await w.user("Ana Atendente");
  await db.storeStaff.create({ data: { storeId: shop.store.id, userId: desk.id, name: "Ana", role: "ATTENDANT" } });
});
beforeEach(async () => {
  vi.setSystemTime(NOW);
  as(shop.owner);
  await db.courierDeal.deleteMany({ where: { profileId: rider.profile.id } });
});
afterAll(async () => {
  vi.useRealTimers();
  await w.clean();
});

/** um convite pronto para mandar, com o que a tela acabou de mostrar */
const invite = (more: Record<string, unknown> = {}) => a.sendInviteAction({ profileId: rider.profile.id, missingAck: [...MISSING], idemKey: key(), ...sign, ...more }, fd(form()));

describe("atendente", () => {
  it("não publica, não convida, não desmarca, não acerta e não abre contrato", async () => {
    const { day, deal } = await closedDeal(shop, rider, [{ start: later(NOW, -6 * HOUR), doorOkAt: later(NOW, -6 * HOUR), endedAt: later(NOW, -HOUR) }]);
    as(desk);
    expect(await a.publishAction(key(), null, fd(form()))).toMatchObject({ ok: false, message: "Só o dono da loja contrata motoboy." });
    expect(await a.previewInviteAction(rider.profile.id, fd(form()))).toMatchObject({ ok: false });
    expect(await invite()).toMatchObject({ ok: false, message: "Só o dono da loja contrata motoboy." });
    expect(await digest(a.settleAction(day.id, { deliveries: 1, far: 0, extra: "", extraNote: "", inss: "", version: 0 }))).toBe(NOT_FOUND);
    expect(await digest(a.paidAction(day.id))).toBe(NOT_FOUND);
    expect(await digest(a.cancelAction(day.id, "OTHER"))).toBe(NOT_FOUND);
    expect(await digest(a.undoAction(deal.id))).toBe(NOT_FOUND);
    // ações de lojista mandam embora quem não é
    expect(await digest(a.muteAction(rider.profile.id, true))).toMatch(/^NEXT_REDIRECT/);
    expect((await dayOf(day.id)).closeVersion).toBe(0);
  });

  it("confere na porta, e só", async () => {
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, 30 * MIN), arrivedAt: NOW }]);
    as(desk);
    expect(await a.doorAction(day.id, { same: true, vio: true })).toMatchObject({ ok: true });
    const now = await dayOf(day.id);
    expect(now.doorOkBy).toBe(desk.id);
    expect(now.vioRead).toBe(true);
    expect(await digest(a.endDayAction(day.id))).toBe(NOT_FOUND);
    await db.storeStaff.deleteMany({ where: { storeId: shop.store.id, role: "COURIER" } });
  });
});

describe("outra loja", () => {
  it("não alcança o dia, o combinado nem a porta desta", async () => {
    const { day, deal } = await closedDeal(shop, rider, [{ start: later(NOW, 30 * MIN), arrivedAt: NOW }]);
    as(second.owner);
    for (const p of [
      () => a.doorAction(day.id, { same: true, vio: false }),
      () => a.cancelAction(day.id, "OTHER"),
      () => a.cancelPreviewAction(day.id),
      () => a.replaceOptionsAction(day.id),
      () => a.noShowAction(day.id),
      () => a.reviewAction(deal.id, { asAgreed: true, goodWork: true, again: true }),
      () => a.signDealAction({ dealId: deal.id, version: 1, termsHash: "h", missingAck: [], ...sign }),
    ])
      expect(await digest(p())).toBe(NOT_FOUND);
    expect((await dayOf(day.id)).doorOkAt).toBeNull();
  });

  it("o motoboy do combinado não usa as ações da loja", async () => {
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, 30 * MIN) }]);
    as(rider.user);
    expect(await digest(a.paidAction(day.id))).toBe(NOT_FOUND);
    expect(await digest(a.doorAction(day.id, { same: true, vio: false }))).toBe(NOT_FOUND);
  });
});

describe("dono", () => {
  it("publica a vaga e recebe o endereço dela; erro volta no campo", async () => {
    const bad = await a.publishAction(key(), null, fd(form({ daily: "", per: "1,00" })));
    expect(bad?.ok).toBe(false);
    expect(Object.keys(bad!.errors!).sort()).toEqual(["daily", "per"]);
    const id = key();
    const ok = await a.publishAction(id, null, fd(form()));
    expect(ok).toMatchObject({ ok: true });
    // o mesmo toque outra vez não cria outra
    expect((await a.publishAction(id, null, fd(form())))?.data?.jobId).toBe(ok?.data?.jobId);
    expect(await db.courierJob.count({ where: { storeId: shop.store.id } })).toBe(1);
    expect(await a.closeJobAction(String(ok?.data?.jobId))).toMatchObject({ ok: true });
  });

  it("a prévia do convite traz o contrato com o motoboy encoberto e o que falta", async () => {
    const r = await a.previewInviteAction(rider.profile.id, fd(form()));
    if (!r.ok) throw new Error(r.message);
    expect(r.preview.missing).toEqual([...MISSING]);
    expect(r.preview.contract.notice).toBe("Minuta para revisão. Ainda não vale como contrato.");
    expect(JSON.stringify(r)).not.toContain("52998224725");
    expect(JSON.stringify(r)).not.toContain("ABC1D23");
  });

  it("convida só com o contrato lido e com a lista do que falta igual à de agora", async () => {
    expect(await invite({ read: false })).toMatchObject({ ok: false, message: "Leia o contrato e marque Li o contrato." });
    expect(await invite({ missingAck: ["course"] })).toMatchObject({ ok: false, message: "A situação de João mudou. Confira de novo.", data: { stale: true } });
    const r = await invite();
    expect(r).toMatchObject({ ok: true });
    const deal = await dealOf(String(r.data?.dealId));
    expect(deal).toMatchObject({ storeId: shop.store.id, waitingFor: "COURIER", missingAck: [...MISSING] });
    expect(await a.withdrawAction(deal.id)).toMatchObject({ ok: true });
  });

  it("a hora da leitura sai do relógio do servidor: celular adiantado não atrapalha", async () => {
    const r = await invite({ readAgoMs: -9 * HOUR });
    expect(r.ok).toBe(true);
    const s = await db.courierSignature.findFirstOrThrow({ where: { dealId: String(r.data?.dealId) } });
    expect(s.readAt.getTime()).toBe(NOW.getTime());
  });

  it("acerto em dinheiro digitado, com a conta feita no servidor", async () => {
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, -6 * HOUR), doorOkAt: later(NOW, -6 * HOUR), endedAt: later(NOW, -HOUR) }]);
    const send = (more: object) => a.settleAction(day.id, { deliveries: 12, far: 2, extra: "5,50", extraNote: "Pedágio", inss: "10", version: 0, ...more });
    expect(await send({ extra: "abc" })).toMatchObject({ ok: false, errors: { extra: ["Valor inválido. Use o formato 12,50."] } });
    expect(await send({})).toMatchObject({ ok: true });
    // 80 + 10 x 6 + 2 x 10 + 5,50
    expect(await dayOf(day.id)).toMatchObject({ totalCents: 16_550, inssCents: 1_000, extraCents: 550, deliveries: 12, farDeliveries: 2, closedBy: "STORE" });
  });

  it("antes de desmarcar, diz quanto a loja paga", async () => {
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, 2 * HOUR) }]);
    expect(await a.cancelPreviewAction(day.id)).toEqual({ kind: "LATE", feeCents: 3_000, feeIfExcusedCents: null });
    expect(await a.cancelAction(day.id, "RAIN")).toMatchObject({ ok: true });
    expect((await dayOf(day.id)).lateFeeCents).toBeNull();
  });

  it("troca o motoboy por outro da lista e vai assinar o novo combinado", async () => {
    const sub = await w.rider({ publicName: "Caio", cpfHash: randomUUID() });
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, 2 * HOUR) }]);
    const o = await a.replaceOptionsAction(day.id);
    expect(o.riders.map((r) => r.id)).toContain(sub.profile.id);
    expect(o.riders.map((r) => r.id)).not.toContain(rider.profile.id);
    expect(o.fee).toBe(3_000);
    const r = await a.replaceAction(day.id, sub.profile.id);
    expect(r).toMatchObject({ ok: true });
    expect(await dealOf(String(r.data?.dealId))).toMatchObject({ waitingFor: "STORE", profileId: sub.profile.id });
  });

  it("quem já tem trabalho no mesmo horário não aparece para trocar", async () => {
    const other = await w.rider({ publicName: "Beto", cpfHash: randomUUID() });
    const when = [{ start: later(NOW, 2 * HOUR) }];
    const { day } = await closedDeal(shop, rider, when);
    const ids = async () => (await a.replaceOptionsAction(day.id)).riders.map((r) => r.id);
    expect(await ids()).toContain(other.profile.id);
    await closedDeal(second, other, when);
    expect(await ids()).not.toContain(other.profile.id);
    await db.courierDeal.deleteMany({ where: { profileId: other.profile.id } });
  });

  it("não chamar mais e denunciar valem para a loja da sessão", async () => {
    expect(await a.muteAction(rider.profile.id, true)).toMatchObject({ ok: true });
    expect(await db.courierMute.count({ where: { storeId: shop.store.id, profileId: rider.profile.id, by: "STORE" } })).toBe(1);
    expect(await a.muteAction(rider.profile.id, false)).toMatchObject({ ok: true });
    expect(await a.reportAction({ profileId: rider.profile.id, dayId: null }, null, fd({ reason: "nada", details: "x" }))).toMatchObject({ ok: false });
    expect(await a.reportAction({ profileId: rider.profile.id, dayId: null }, null, fd({ reason: "OTHER", details: "Não devolveu a bag da loja." }))).toMatchObject({ ok: true });
    const c = await db.courierCase.findFirstOrThrow({ where: { profileId: rider.profile.id, target: "COURIER" } });
    expect(c.storeId).toBe(shop.store.id);
  });
});

describe("rede desligada", () => {
  it("não contrata, mas acerta e paga o que já foi fechado", async () => {
    const { day } = await closedDeal(shop, rider, [{ start: later(NOW, -6 * HOUR), doorOkAt: later(NOW, -6 * HOUR), endedAt: later(NOW, -HOUR), closeVersion: 1, closedBy: "COURIER", deliveries: 1, farDeliveries: 0, extraCents: 0, totalCents: 8_600 }]);
    await db.settings.update({ where: { id: "global" }, data: { courierNetwork: "OFF" } });
    try {
      expect(await a.publishAction(key(), null, fd(form()))).toMatchObject({ ok: false, message: "A rede de motoboys está desligada agora." });
      expect(await a.agreeAction(day.id, 1)).toMatchObject({ ok: true });
      expect(await a.paidAction(day.id)).toMatchObject({ ok: true });
      expect((await dayOf(day.id)).paidAt).not.toBeNull();
    } finally {
      await w.network();
    }
  });
});

describe("entrada na rede", () => {
  it("pede com nome, CPF e termos; o CPF não volta na resposta", async () => {
    const s = await w.store();
    await db.courierStore.delete({ where: { storeId: s.store.id } });
    as(s.owner);
    expect((await a.askEntryAction(null, fd({ signerName: "", signerCpf: "123" })))?.errors).toHaveProperty("signerCpf");
    const r = await a.askEntryAction(null, fd({ signerName: "Maria Souza", signerCpf: CPF_2, terms: "on" }));
    expect(r).toMatchObject({ ok: true, message: "Loja liberada. Você já pode chamar motoboy." });
    expect(JSON.stringify(r)).not.toContain(CPF_2);
  });
});
