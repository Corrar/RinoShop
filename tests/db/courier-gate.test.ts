/** Rede de motoboys: quem pode contratar, quem pode aceitar trabalho e quem cuida do que já foi fechado. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
class Redirect extends Error {}
class NotFound extends Error {}
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => { throw new Redirect(to); },
  notFound: () => { throw new NotFound("404"); },
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => me,
  requireUser: async (_roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar${next ? `?next=${encodeURIComponent(next)}` : ""}`);
    return me;
  },
}));
// a trava de pagamento tem os próprios testes: aqui só importa que ela é consultada
let lock: string | null = null;
vi.mock("@/lib/courier/day", () => ({ storeUnpaidLock: async () => lock }));

const gate = await import("@/lib/courier/gate");
const { activeStaff, workingStaff, isStaffOf } = await import("@/lib/store-team");

const w = courierWorld(`moto-gate-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms);
/** a mensagem da recusa; falha se passou */
const refusal = async (p: Promise<unknown>) =>
  p.then(
    () => { throw new Error("deixou passar"); },
    (e: Error) => {
      expect(e).toBeInstanceOf(gate.GateError);
      return e.message;
    },
  );
const deal = async (storeId: string, profileId: string) => {
  const d = await db.courierDeal.create({
    data: {
      idemKey: randomUUID(), storeId, profileId, waitingFor: "STORE", status: "ACCEPTED", terms: {}, termsHash: "h", expiresAt: new Date(), modelVersion: "minuta-1", storeName: "Pizzaria X", courierName: "João",
      contractHash: "h", contractSealed: "v1.segredo", acceptedAt: new Date(), days: { create: { profileId, startsAt: ago(HOUR), endsAt: new Date(Date.now() + HOUR) } },
    },
    include: { days: true },
  });
  return { dealId: d.id, dayId: d.days[0].id };
};

beforeEach(async () => {
  me = null;
  lock = null;
  await w.network();
});
afterAll(() => w.clean());

describe("chave da rede", () => {
  it("só fica ligada com o segredo e o WhatsApp do Vitraa", async () => {
    expect(await gate.network()).toEqual({ mode: "ON", cities: ["rinopolis", "tres-lagoas"], signupPaused: false, ready: true });
    await w.network("ON", ["rinopolis", "cidade-que-nao-existe"], " ");
    expect(await gate.network()).toMatchObject({ mode: "OFF", ready: false, cities: ["rinopolis"] });
    await w.network("SIGNUP");
    expect((await gate.network()).mode).toBe("SIGNUP");
    vi.stubEnv("COURIER_SECRET", "curto");
    expect(await gate.network()).toMatchObject({ mode: "OFF", ready: false });
    vi.unstubAllEnvs();
  });
  it("valor estranho no banco é o mesmo que desligada", async () => {
    await db.settings.update({ where: { id: "global" }, data: { courierNetwork: "on" } });
    expect((await gate.network()).mode).toBe("OFF");
  });
});

describe("loja que pode contratar", () => {
  it("deixa o dono da loja liberada", async () => {
    const { owner, store } = await w.store();
    me = owner;
    const r = await gate.requireCourierStore();
    expect([r.user.id, r.store.id, r.entry.storeId]).toEqual([owner.id, store.id, store.id]);
    expect(await gate.storeCanHire(store.id, new Date())).toEqual({ ok: true });
  });

  it("cada recusa tem a própria mensagem", async () => {
    const said: Record<string, string> = {};
    const tryAs = async (name: string, u: TestUser) => {
      me = u;
      said[name] = await refusal(gate.requireCourierStore());
    };
    const { store } = await w.store();
    const stranger = await w.user("Estranho");
    await tryAs("não é dono", stranger);
    const attendant = await w.user("Ana");
    await db.storeStaff.create({ data: { storeId: store.id, userId: attendant.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
    await tryAs("atendente", attendant);
    for (const [name, more, entry] of [
      ["suspensa", { status: "SUSPENDED" }, {}],
      ["em análise", { status: "PENDING" }, {}],
      ["saiu", { deletedAt: new Date() }, {}],
      ["sem documento", { document: null }, {}],
      ["sem endereço", { address: " " }, {}],
      ["sem WhatsApp", { whatsapp: null }, {}],
      ["cidade fechada", { city: "Piacatu" }, {}],
      ["não pediu", {}, null],
      ["não liberada", {}, { allowedAt: null }],
      ["pausada", {}, { pausedAt: ago(HOUR), pausedUntil: new Date(Date.now() + HOUR) }],
    ] as const)
      await tryAs(name, (await w.store(more, entry)).owner);
    const ok = await w.store();
    lock = "Resolva o pagamento de 09/01.";
    await tryAs("trava de pagamento", ok.owner);
    lock = null;
    await w.network("OFF");
    await tryAs("desligada", ok.owner);
    await w.network("SIGNUP");
    await tryAs("só cadastro", ok.owner);
    expect(said["trava de pagamento"]).toBe("Resolva o pagamento de 09/01.");
    expect(said["não liberada"]).toBe("Pedido enviado. A gente avisa quando liberar.");
    expect(said["cidade fechada"]).toContain("Piacatu");
    expect(new Set(Object.values(said)).size, JSON.stringify(said, null, 1)).toBe(Object.keys(said).length);
    expect(Object.keys(said)).toHaveLength(15);
  });

  it("documento que não existe não serve", async () => {
    const { store } = await w.store({ document: "11222333000182" });
    expect((await gate.storeCanHire(store.id, new Date())).ok).toBe(false);
  });

  it("dono com a conta desativada não contrata", async () => {
    const { owner, store } = await w.store();
    await db.user.update({ where: { id: owner.id }, data: { active: false } });
    expect((await gate.storeCanHire(store.id, new Date())).ok).toBe(false);
  });

  it("a pausa acaba na hora marcada, sem nenhuma rotina; sem data, continua", async () => {
    const until = new Date();
    const ended = await w.store({}, { pausedAt: ago(72 * HOUR), pausedUntil: until });
    expect((await gate.storeCanHire(ended.store.id, new Date(until.getTime() - 1))).ok).toBe(false);
    expect((await gate.storeCanHire(ended.store.id, until)).ok).toBe(true);
    const open = await w.store({}, { pausedAt: ago(900 * HOUR) });
    expect((await gate.storeCanHire(open.store.id, new Date())).ok).toBe(false);
  });

  it("dentro da transação do fechamento lê o que a transação lê", async () => {
    const { store } = await w.store();
    await db.$transaction(async (tx) => {
      await tx.courierStore.update({ where: { storeId: store.id }, data: { allowedAt: null } });
      expect((await gate.storeCanHire(store.id, new Date(), tx)).ok).toBe(false);
      expect((await gate.storeCanHire(store.id, new Date())).ok).toBe(true);
    });
  });

  it("sem entrar na conta, vai para o login e volta", async () => {
    await expect(gate.requireCourierStore()).rejects.toThrow("/entrar?next=%2Fpainel%2Fmotoboys");
  });
});

describe("motoboy que pode aceitar trabalho", () => {
  const as = async (more: Parameters<typeof w.rider>[0] = {}) => {
    const r = await w.rider(more);
    me = r.user;
    return r;
  };

  it("sem curso, placa vermelha e vistoria, passa, em SP e em MS", async () => {
    for (const citySlug of ["rinopolis", "tres-lagoas"]) {
      const { profile } = await as({ citySlug, items: { course: "NO", redPlate: "NO", inspection: "NO" } });
      expect((await gate.requireCourier()).profile.id).toBe(profile.id);
    }
  });

  it("recusa cada situação, com o texto dela, e a CNH vencida", async () => {
    const said = new Set<string>();
    for (const status of ["DRAFT", "PENDING", "FIX", "REJECTED", "PAUSED", "REMOVED"] as const) {
      await as({ status, statusReason: "motivo" });
      said.add(await refusal(gate.requireCourier()));
    }
    await as({ cnhExpires: new Date(ago(48 * HOUR).toISOString().slice(0, 10)) });
    said.add(await refusal(gate.requireCourier()));
    me = await w.user("Sem cadastro");
    said.add(await refusal(gate.requireCourier()));
    expect(said.size).toBe(8);
    expect(said).toContain("Sua CNH venceu. Mande a nova para voltar.");
  });

  it("pausa automática vencida não impede", async () => {
    await as({ status: "PAUSED", statusUntil: ago(1000) });
    expect((await gate.requireCourier()).profile.status).toBe("PAUSED");
  });

  it("com a rede desligada ou só no cadastro, ninguém aceita trabalho novo", async () => {
    await as();
    for (const mode of ["OFF", "SIGNUP"] as const) {
      await w.network(mode);
      await refusal(gate.requireCourier());
    }
  });

  it("requireCourierUser só pede a conta", async () => {
    await w.network("OFF");
    await expect(gate.requireCourierUser("/motoboys/cadastro")).rejects.toThrow("/entrar?next=%2Fmotoboys%2Fcadastro");
    me = await w.user("Novo");
    expect((await gate.requireCourierUser("/motoboys/cadastro")).profile).toBeNull();
    const { profile } = await as({ status: "DRAFT" });
    expect((await gate.requireCourierUser("/motoboys/cadastro")).profile?.id).toBe(profile.id);
  });
});

describe("combinado e dia já existentes", () => {
  it("os dois lados entram, com a rede desligada e a loja pausada e suspensa", async () => {
    const { owner, store } = await w.store({ status: "SUSPENDED" }, { pausedAt: ago(HOUR) });
    const { user, profile } = await w.rider({ status: "PAUSED" });
    const { dealId, dayId } = await deal(store.id, profile.id);
    await w.network("OFF");
    lock = "travada";
    me = owner;
    expect(await gate.requireDealParty(dealId)).toMatchObject({ side: "STORE", deal: { id: dealId, store: { id: store.id }, profile: { id: profile.id } } });
    expect(await gate.requireDayParty(dayId)).toMatchObject({ side: "STORE", day: { id: dayId, deal: { id: dealId } } });
    me = user;
    expect(await gate.requireDealParty(dealId)).toMatchObject({ side: "COURIER", user: { id: user.id } });
    const { day } = await gate.requireDayParty(dayId);
    // o texto do contrato, mesmo cifrado, não passeia por aqui
    expect(JSON.stringify(day)).not.toContain("v1.segredo");
  });

  it("outra conta, atendente, id inventado ou torto: não existe", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const { dealId, dayId } = await deal(store.id, profile.id);
    const attendant = await w.user("Ana");
    await db.storeStaff.create({ data: { storeId: store.id, userId: attendant.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
    for (const u of [(await w.store()).owner, (await w.rider()).user, attendant, await w.user("Admin", "ADMIN")]) {
      me = u;
      await expect(gate.requireDealParty(dealId)).rejects.toBeInstanceOf(NotFound);
      await expect(gate.requireDayParty(dayId)).rejects.toBeInstanceOf(NotFound);
    }
    for (const id of ["nao-existe", "", "x".repeat(200), { not: "" } as unknown as string]) {
      await expect(gate.requireDealParty(id)).rejects.toBeInstanceOf(NotFound);
      await expect(gate.requireDayParty(id)).rejects.toBeInstanceOf(NotFound);
    }
    me = null;
    await expect(gate.requireDealParty(dealId, "/motoboys/meu")).rejects.toThrow("/entrar?next=%2Fmotoboys%2Fmeu");
  });

  it("a porta é do dono e do atendente, nunca do motoboy", async () => {
    const { owner, store } = await w.store();
    const { user, profile } = await w.rider();
    const { dayId } = await deal(store.id, profile.id);
    const attendant = await w.user("Ana");
    await db.storeStaff.create({ data: { storeId: store.id, userId: attendant.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
    for (const u of [owner, attendant]) {
      me = u;
      expect((await gate.requireDayDesk(dayId)).day.id).toBe(dayId);
    }
    for (const u of [user, (await w.store()).owner]) {
      me = u;
      await expect(gate.requireDayDesk(dayId)).rejects.toBeInstanceOf(NotFound);
    }
  });
});

describe("mundo de teste", () => {
  it("loja de teste só com motoboy de teste", () => {
    expect([gate.sameWorld(true, true), gate.sameWorld(false, false), gate.sameWorld(true, false), gate.sameWorld(false, true)]).toEqual([true, true, false, false]);
  });
});

describe("conta confirmada", () => {
  const social = (userId: string, provider: string, email: string) => db.oAuthAccount.create({ data: { userId, provider, subject: randomUUID(), email } });
  it("código no e-mail, Google ou Apple com o mesmo e-mail; senão, nada", async () => {
    const u = await w.user("Conta");
    expect(await gate.confirmedBy(u.id)).toBeNull();
    // ligada, mas com outro e-mail (ou sem registro do e-mail): não prova o da conta
    await social(u.id, "GOOGLE", "outra@exemplo.invalid");
    await social(u.id, "APPLE", "");
    expect(await gate.confirmedBy(u.id)).toBeNull();
    await social(u.id, "APPLE", u.email);
    expect(await gate.confirmedBy(u.id)).toBe("APPLE");
    await social(u.id, "GOOGLE", u.email.toUpperCase());
    expect(await gate.confirmedBy(u.id)).toBe("GOOGLE");
    await db.user.update({ where: { id: u.id }, data: { emailConfirmedAt: new Date() } });
    expect(await gate.confirmedBy(u.id)).toBe("EMAIL_CODE");
    expect(await gate.confirmedBy("nao-existe")).toBeNull();
  });
});

describe("equipe com data de fim", () => {
  it("activeStaff é estrito; workingStaff espera o pedido aberto por 12 horas", async () => {
    const { store } = await w.store();
    const now = new Date();
    const staff = async (endsAt: Date | null, removedAt: Date | null = null, open = false) => {
      const u = await w.user("Zé");
      const s = await db.storeStaff.create({ data: { storeId: store.id, userId: u.id, role: "COURIER", name: "Zé", joinedAt: now, endsAt, removedAt } });
      if (open) await db.order.create({ data: { storeId: store.id, channel: "APP", status: "READY", mode: "DELIVERY", items: [], itemCount: 1, subtotal: 1, total: 1, courierId: s.id } });
      return { id: s.id, userId: u.id };
    };
    const see = async (id: string) => [await db.storeStaff.count({ where: { AND: [{ id }, activeStaff(now)] } }), await db.storeStaff.count({ where: { AND: [{ id }, workingStaff(now)] } })];
    const at = (h: number, min = 0) => new Date(now.getTime() + h * HOUR + min * 60_000);

    const fixed = await staff(null);
    expect(await see(fixed.id)).toEqual([1, 1]);
    expect(await see((await staff(at(1))).id)).toEqual([1, 1]);
    const ended = await staff(at(0));
    expect(await see(ended.id)).toEqual([0, 0]);
    const busy = await staff(at(-1), null, true);
    expect(await see(busy.id)).toEqual([0, 1]);
    expect(await see((await staff(at(-11, -59), null, true)).id)).toEqual([0, 1]);
    expect(await see((await staff(at(-12, -1), null, true)).id)).toEqual([0, 0]);
    // cortado: nem com pedido aberto
    expect(await see((await staff(at(1), now, true)).id)).toEqual([0, 0]);
    expect(await see((await staff(null, now)).id)).toEqual([0, 0]);

    expect(await isStaffOf(fixed.userId, store.id)).toBe(true);
    expect(await isStaffOf(ended.userId, store.id)).toBe(false);
    expect(await isStaffOf(busy.userId, store.id)).toBe(false);

    // dentro de quem já usa OR, a condição não some
    expect(await db.store.count({ where: { id: store.id, OR: [{ ownerId: "x" }, { staff: { some: { userId: ended.userId, ...activeStaff(now) } } }] } })).toBe(0);
  });
});
