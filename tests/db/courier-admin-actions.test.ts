/** Telas do dono na rede de motoboys: só o admin usa cada ação, a rede só liga pronta, e abrir CPF ou contrato deixa registro. */
import { randomUUID } from "node:crypto";
import type { CourierFileKind } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { cpfHash, open, seal } from "@/lib/courier/secret";
import type { NetworkEvent } from "@/lib/courier/types";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { CPF, CPF_2, courierWorld, type TestUser } from "./courier-fixtures";
import { makeDay, makeDeal } from "./courier-ops-kit";

const said: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void said.push(e) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined, memo: (_: string, fn: () => unknown) => fn() }));
let token: string | undefined;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === SESSION_COOKIE && token ? { value: token } : undefined) }), headers: async () => new Headers() }));

const act = await import("@/app/admin/motoboys/actions");
const { saveNetwork, saveSettings } = await import("@/app/admin/configuracoes/actions");
const { closedCases, listUsers } = await import("@/lib/queries/admin");
const { SEALED } = await import("@/lib/courier/profile");
const { DEAL_SEALED } = await import("@/lib/courier/deal-view");
const { sealFile } = await import("@/lib/courier/files");

const TAG = `moto-adm-${randomUUID().slice(0, 8)}`;
const w = courierWorld(TAG);
const HOUR = 3_600_000, DAY = 24 * HOUR;
let admin: TestUser;
const login = async (u: TestUser | null) => void (token = u ? await signSession({ uid: u.id, role: u.role as "ADMIN", name: u.name, sv: 0 }) : undefined);
const fd = (o: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x);
  return f;
};
const get = (id: string) => db.courierProfile.findUniqueOrThrow({ where: { id } });
const events = (profileId: string, kind: string) => db.courierEvent.findMany({ where: { profileId, kind } });
const globals = () => db.settings.findUniqueOrThrow({ where: { id: "global" } });
const SHEET = { cpf: "MATCH", cnh: "MATCH", face: "MATCH", phone: "MATCH", catA: "MATCH", ear: "MATCH", plate: "MATCH", course: "UNABLE", redPlate: "UNABLE", inspection: "UNABLE" } as const;

async function waiting() {
  const { user, profile } = await w.rider({
    status: "PENDING", submittedAt: new Date(Date.now() - 2 * DAY), checkedAt: null, cpfHash: `teste-${randomUUID()}`, cpfSealed: seal(CPF, SEALED.cpf), phoneCode: seal("4821", SEALED.phoneCode),
    items: { cpf: "DECLARED", cnh: "DECLARED", face: "DECLARED", phone: "DECLARED", catA: "DECLARED", ear: "DECLARED", plate: "DECLARED", course: "NO" },
  });
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
  for (const kind of ["CNH", "SELFIE", "PHOTO"] as CourierFileKind[]) await db.courierFile.create({ data: { profileId: profile.id, kind, type: "image/jpeg", size: 6, data: new Uint8Array(sealFile(profile.id, kind, bytes)) } });
  return { user, id: profile.id, seen: profile.submittedAt!.toISOString() };
}
const report = (profileId: string, storeId: string, more = {}) =>
  db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId, storeId, reason: "NO_SHOW", details: "Não veio e não avisou.", ...more } });

beforeAll(async () => {
  admin = await w.user("Dono do Vitraa", "ADMIN");
  await w.network("ON");
});
beforeEach(async () => {
  said.length = 0;
  await login(admin);
});
afterAll(async () => {
  await db.courierEvent.deleteMany({ where: { kind: "WAITLIST" } });
  await db.courierBan.deleteMany({ where: { cpfHash: cpfHash(CPF_2) } });
  await w.clean();
});

describe("só o admin", () => {
  it("lojista, cliente e visitante são recusados em todas as ações, e nada muda", async () => {
    const { store, owner } = await w.store();
    const { id, seen } = await waiting();
    const c = await report(id, store.id);
    const before = [await get(id), await db.courierCase.findUnique({ where: { id: c.id } }), await db.courierStore.findUnique({ where: { storeId: store.id } }), await globals()];
    const calls: [string, () => Promise<unknown>][] = [
      ["decideCourier", () => act.decideCourier({ profileId: id, seen, action: "APPROVE", sheet: SHEET, cnhExpires: "2031-08-20" })],
      ["correctCourier", () => act.correctCourier(null, fd({ id, publicName: "Outro", reason: "Pediu para trocar." }))],
      ["reopenCourier", () => act.reopenCourier(null, fd({ id, reason: "Mande a CNH de novo, por favor." }))],
      ["undoCourier", () => act.undoCourier(null, fd({ id, to: "OUT", reason: "FAKE" }))],
      ["settleCase", () => act.settleCase(null, fd({ id: c.id, decision: "CLOSE", resolution: "Conferi os dois lados." }))],
      ["setCourierStore", () => act.setCourierStore(null, fd({ id: store.id, on: "false" }))],
      ["liftStoreLock", () => act.liftStoreLock(null, fd({ id: store.id }))],
      ["showCpf", () => act.showCpf(id)],
      ["showContract", () => act.showContract("qualquer")],
      ["saveNetwork", () => saveNetwork(null, fd({ mode: "OFF" }))],
    ];
    // toda ação do arquivo está na lista
    expect(calls.map(([n]) => n).filter((n) => n !== "saveNetwork").sort()).toEqual(Object.keys(act).sort());
    for (const who of [owner, await w.user("Cliente"), null]) {
      await login(who);
      for (const [name, call] of calls) await expect(call(), `${name} (${who?.role ?? "sem conta"})`).rejects.toThrow("NEXT_REDIRECT");
    }
    expect([await get(id), await db.courierCase.findUnique({ where: { id: c.id } }), await db.courierStore.findUnique({ where: { storeId: store.id } }), await globals()]).toEqual(before);
    expect(await db.courierEvent.count({ where: { profileId: id } })).toBe(0);
    expect(said).toEqual([]);
  });

  it("nenhuma ação fecha, muda ou assina contrato", () => {
    expect(Object.keys(act).sort()).toEqual(["correctCourier", "decideCourier", "liftStoreLock", "reopenCourier", "setCourierStore", "settleCase", "showContract", "showCpf", "undoCourier"]);
  });
});

describe("conferência", () => {
  it("não aprova com 'Não bateu' ou com obrigatório vazio; com tudo, aprova", async () => {
    const { id, seen } = await waiting();
    const base = { profileId: id, seen, action: "APPROVE" as const, sheet: SHEET, cnhExpires: "2031-08-20" };
    expect((await act.decideCourier({ ...base, sheet: { ...SHEET, face: "NO" } }))?.ok).toBe(false);
    expect((await act.decideCourier({ ...base, sheet: { ...SHEET, cpf: undefined } }))?.ok).toBe(false);
    expect((await get(id)).status).toBe("PENDING");
    expect(await act.decideCourier(base)).toMatchObject({ ok: true });
    expect((await get(id)).status).toBe("APPROVED");
  });

  it("o que a pessoa mandou depois de a tela abrir não é decidido", async () => {
    const { id } = await waiting();
    const r = await act.decideCourier({ profileId: id, seen: new Date(0).toISOString(), action: "APPROVE", sheet: SHEET, cnhExpires: "2031-08-20" });
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("Abra de novo") });
    // sem dizer o que viu também não
    expect(await act.decideCourier({ profileId: id, action: "APPROVE", sheet: SHEET, cnhExpires: "2031-08-20" } as Parameters<typeof act.decideCourier>[0])).toMatchObject({ ok: false });
  });

  it("corpo estranho vira recado, não erro", async () => {
    for (const x of [null, "x", { profileId: 1 }, { profileId: "a", seen: "b", action: "DELETE", sheet: 3 }]) expect((await act.decideCourier(x as never))?.ok).toBe(false);
  });

  it("pedir correção apaga só o arquivo ruim", async () => {
    const { id, seen } = await waiting();
    expect(await act.decideCourier({ profileId: id, seen, action: "FIX", sheet: SHEET, reason: "A selfie saiu tremida.", badFiles: ["SELFIE"] })).toMatchObject({ ok: true });
    expect((await db.courierFile.findMany({ where: { profileId: id }, select: { kind: true } })).map((f) => f.kind).sort()).toEqual(["CNH", "PHOTO"]);
  });
});

describe("desfazer o que o agente aprovou", () => {
  const joined = async (origin?: "AGENT") => {
    const { profile } = await w.rider();
    await db.courierEvent.create({ data: { profileId: profile.id, kind: "CHECK", data: { ...(origin ? { origin } : {}), action: "APPROVE", first: true } } });
    return profile.id;
  };
  it("volta para a conferência com o recado; sem recado ou destino, o erro diz", async () => {
    const id = await joined("AGENT");
    expect(await act.undoCourier(null, fd({ id, to: "CHECK", reason: "" }))).toMatchObject({ ok: false, errors: { reason: [expect.any(String)] } });
    expect((await act.undoCourier(null, fd({ id, to: "APAGAR", reason: "Mande a CNH." })))?.ok).toBe(false);
    expect(await act.undoCourier(null, fd({ id, to: "CHECK", reason: "Mande a CNH de novo." }))).toMatchObject({ ok: true });
    expect(await get(id)).toMatchObject({ status: "FIX", statusReason: "Mande a CNH de novo." });
  });
  it("quem uma pessoa aprovou não sai por aqui", async () => {
    const id = await joined();
    expect((await act.undoCourier(null, fd({ id, to: "OUT", reason: "FAKE" })))?.ok).toBe(false);
    expect((await get(id)).status).toBe("APPROVED");
  });
});

describe("corrigir cadastro", () => {
  it("a resposta não repete o dado, e o erro diz o campo", async () => {
    const { profile } = await w.rider();
    expect(await act.correctCourier(null, fd({ id: profile.id, fullName: "", cpf: "111", birth: "", publicName: "", reason: "CPF digitado errado." }))).toMatchObject({ ok: false, errors: { cpf: [expect.any(String)] } });
    const r = await act.correctCourier(null, fd({ id: profile.id, fullName: "João Pereira Lima", cpf: "", birth: "", publicName: "", reason: "Faltava um sobrenome." }));
    expect(r).toMatchObject({ ok: true });
    expect(JSON.stringify(r)).not.toContain("Lima");
    expect(await get(profile.id)).toMatchObject({ legalName: "João Pereira Lima", publicName: "João" });
  });
});

describe("casos", () => {
  it("encerra com motivo escrito; sem motivo o caso continua aberto", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const c = await report(profile.id, store.id);
    expect(await act.settleCase(null, fd({ id: c.id, decision: "CLOSE", resolution: "ok" }))).toMatchObject({ ok: false, errors: { resolution: [expect.any(String)] } });
    expect(await act.settleCase(null, fd({ id: c.id, decision: "CLOSE", resolution: "Os dois conversaram e resolveram." }))).toMatchObject({ ok: true });
    expect([...(await closedCases([c.id, "nao-existe"])), ...(await closedCases([]))]).toEqual([c.id]);
    expect(await db.courierCase.findUnique({ where: { id: c.id } })).toMatchObject({ status: "CLOSED" });
  });

  it("tirar da rede antes da defesa só pausa e pede a defesa; depois do prazo, tira", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const c = await report(profile.id, store.id, { reason: "THEFT" });
    const first = await act.settleCase(null, fd({ id: c.id, decision: "REMOVE", resolution: "Saiu com o pedido e não devolveu." }));
    expect(first).toMatchObject({ ok: true, message: expect.stringContaining("Pausado até") });
    expect((await get(profile.id)).status).toBe("PAUSED");
    await db.courierCase.update({ where: { id: c.id }, data: { defenseDue: new Date(Date.now() - HOUR) } });
    expect(await act.settleCase(null, fd({ id: c.id, decision: "REMOVE", resolution: "Saiu com o pedido e não devolveu." }))).toMatchObject({ ok: true });
    expect((await get(profile.id)).status).toBe("REMOVED");
  });

  it("nova análise de quem não foi aprovado: o cadastro volta para ele e o caso é encerrado, mesmo tocando duas vezes", async () => {
    const { user, profile } = await w.rider({ status: "REJECTED", statusReason: "dados não batem", checkedAt: null });
    const c = await db.courierCase.create({ data: { kind: "APPEAL", target: "COURIER", profileId: profile.id, openedById: user.id, reason: "OTHER", details: "Mandei a foto errada." } });
    const send = () => act.reopenCourier(null, fd({ id: profile.id, caseId: c.id, reason: "Mande a frente da CNH de novo, por favor." }));
    expect(await send()).toMatchObject({ ok: true });
    expect(await get(profile.id)).toMatchObject({ status: "FIX", statusReason: "Mande a frente da CNH de novo, por favor." });
    expect(await db.courierCase.findUnique({ where: { id: c.id } })).toMatchObject({ status: "CLOSED" });
    expect((await send())?.ok).toBe(false);
  });

  it("caso de outra pessoa não é encerrado junto", async () => {
    const { profile } = await w.rider({ status: "REJECTED", checkedAt: null });
    const other = await w.rider({ status: "REJECTED", checkedAt: null });
    const c = await db.courierCase.create({ data: { kind: "APPEAL", target: "COURIER", profileId: other.profile.id, reason: "OTHER", details: "Outro." } });
    expect(await act.reopenCourier(null, fd({ id: profile.id, caseId: c.id, reason: "Mande a frente da CNH de novo." }))).toMatchObject({ ok: false });
    expect((await get(profile.id)).status).toBe("REJECTED");
    expect((await db.courierCase.findUniqueOrThrow({ where: { id: c.id } })).status).not.toBe("CLOSED");
  });
});

describe("lojas", () => {
  it("libera a loja que pediu e avisa; tirar só impede contrato novo", async () => {
    const { store } = await w.store({}, { allowedAt: null });
    expect(await act.setCourierStore(null, fd({ id: store.id, on: "true" }))).toMatchObject({ ok: true });
    expect(said).toEqual([{ kind: "STORE_ALLOWED", storeId: store.id }]);
    expect(await act.setCourierStore(null, fd({ id: store.id, on: "false" }))).toMatchObject({ ok: true, message: expect.stringContaining("seguem até o fim") });
    expect((await db.courierStore.findUniqueOrThrow({ where: { storeId: store.id } })).allowedAt).toBeNull();
    expect(await act.setCourierStore(null, fd({ id: "nao-existe", on: "true" }))).toMatchObject({ ok: false });
  });

  it("libera a trava de pagamento", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const deal = await makeDeal(store.id, profile.id, new Date(Date.now() - 5 * DAY));
    await makeDay(deal, new Date(Date.now() - 5 * DAY), { unpaidAt: new Date(Date.now() - 4 * DAY) });
    expect(await act.liftStoreLock(null, fd({ id: store.id }))).toMatchObject({ ok: true });
    expect(await db.courierEvent.count({ where: { storeId: store.id, kind: "UNPAID_LIFTED" } })).toBe(1);
  });
});

describe("abrir CPF e contrato", () => {
  it("o CPF deixa um registro por abertura", async () => {
    const { profile } = await w.rider({ cpfSealed: seal(CPF, SEALED.cpf) });
    expect(await act.showCpf(profile.id)).toEqual({ ok: true, cpf: "529.982.247-25" });
    expect(await events(profile.id, "CPF_OPEN")).toEqual([expect.objectContaining({ actorId: admin.id, data: {} })]);
    expect((await act.showCpf("nao-existe")).ok).toBe(false);
  });

  it("o contrato só abre com caso aberto entre os dois, com um registro", async () => {
    const { store } = await w.store();
    const { profile } = await w.rider();
    const deal = await makeDeal(store.id, profile.id, new Date(Date.now() - 2 * DAY), { contractSealed: seal("CONTRATO nº 1", DEAL_SEALED.contract) });
    expect(await act.showContract(deal.id)).toEqual({ ok: false, message: "Contrato não encontrado." });
    expect(await events(profile.id, "CONTRACT_OPEN")).toEqual([]);
    const c = await report(profile.id, store.id);
    expect(await act.showContract(deal.id)).toMatchObject({ ok: true, text: "CONTRATO nº 1", number: deal.number });
    expect(await events(profile.id, "CONTRACT_OPEN")).toHaveLength(1);
    await act.settleCase(null, fd({ id: c.id, decision: "CLOSE", resolution: "Os dois conversaram e resolveram." }));
    expect((await act.showContract(deal.id)).ok).toBe(false);
    expect(open((await db.courierDeal.findUniqueOrThrow({ where: { id: deal.id } })).contractSealed, DEAL_SEALED.contract)).toBe("CONTRATO nº 1");
  });
});

describe("ligar a rede", () => {
  const on = (more: Record<string, string | string[]> = {}) => fd({ mode: "ON", cities: ["rinopolis"], ...more });

  it("sem a chave ou sem o WhatsApp do Vitraa, recusa e a linha não muda", async () => {
    await w.network("OFF", ["rinopolis"], "");
    const before = await globals();
    expect(await saveNetwork(null, on())).toMatchObject({ ok: false, message: expect.stringContaining("WhatsApp do Vitraa") });
    await w.network("OFF", ["rinopolis"]);
    const key = process.env.COURIER_SECRET;
    process.env.COURIER_SECRET = "curta";
    expect(await saveNetwork(null, on({ mode: "SIGNUP" }))).toMatchObject({ ok: false, message: expect.stringContaining("COURIER_SECRET") });
    process.env.COURIER_SECRET = key;
    expect((await globals()).courierNetwork).toBe(before.courierNetwork);
    expect(said).toEqual([]);
  });

  it("grava, e avisa só as cidades que abriram agora", async () => {
    await w.network("OFF", ["rinopolis"]);
    const of = (kind: string) => said.filter((e) => e.kind === kind).map((e) => (e as { citySlug?: string }).citySlug);
    const cities = () => of("CITY_OPEN");
    const hiring = () => of("NETWORK_ON");
    expect(await saveNetwork(null, on({ cities: ["rinopolis", "piacatu", "inventada"] }))).toMatchObject({ ok: true });
    expect(await globals()).toMatchObject({ courierNetwork: "ON", courierCities: ["rinopolis", "piacatu"], courierSignupPaused: false });
    expect(cities()).toEqual(["rinopolis", "piacatu"]);
    expect(hiring()).toEqual(["rinopolis", "piacatu"]);
    said.length = 0;
    await saveNetwork(null, on({ cities: ["rinopolis", "piacatu", "parapua"] }));
    expect(cities()).toEqual(["parapua"]);
    expect(hiring()).toEqual(["parapua"]);
    said.length = 0;
    // de Ligada para Só cadastro ninguém é avisado de novo
    await saveNetwork(null, on({ mode: "SIGNUP", cities: ["rinopolis", "piacatu"] }));
    // pausada: ninguém; ao voltar, as que estão abertas
    await saveNetwork(null, on({ signupPaused: "on", cities: ["rinopolis", "piacatu"] }));
    expect(cities()).toEqual([]);
    await saveNetwork(null, on({ cities: ["rinopolis"] }));
    expect(cities()).toEqual(["rinopolis"]);
    // de Só cadastro para Ligada: quem já se cadastrou fica sabendo, e a cidade não é anunciada de novo
    await saveNetwork(null, on({ mode: "SIGNUP", cities: ["rinopolis"] }));
    said.length = 0;
    await saveNetwork(null, on({ cities: ["rinopolis"] }));
    expect([cities(), hiring()]).toEqual([[], ["rinopolis"]]);
  });

  it("ligada sem nenhuma cidade ou com modo inventado, recusa; desligar sempre dá", async () => {
    await w.network("ON", ["rinopolis"]);
    expect(await saveNetwork(null, fd({ mode: "ON" }))).toMatchObject({ ok: false, errors: { cities: [expect.any(String)] } });
    expect(await saveNetwork(null, fd({ mode: "LIGADA", cities: ["rinopolis"] }))).toMatchObject({ ok: false });
    expect((await globals()).courierNetwork).toBe("ON");
    said.length = 0;
    expect(await saveNetwork(null, fd({ mode: "OFF", cities: ["rinopolis"] }))).toMatchObject({ ok: true });
    expect((await globals()).courierNetwork).toBe("OFF");
    expect(said).toEqual([]);
  });

  it("com a rede ligada, o WhatsApp do Vitraa não pode ficar vazio", async () => {
    await w.network("SIGNUP");
    const s = await globals();
    const form = (supportPhone: string) => fd({ platformName: s.platformName, pixKey: s.pixKey, supportEmail: s.supportEmail, supportPhone, legalName: s.legalName, legalDocument: s.legalDocument, legalCity: s.legalCity, neighborhoods: s.neighborhoods });
    expect(await saveSettings(null, form(""))).toMatchObject({ ok: false, errors: { supportPhone: [expect.any(String)] } });
    expect((await globals()).supportPhone).toBe("18900000000");
    await w.network("OFF");
    expect(await saveSettings(null, form(""))).toMatchObject({ ok: true });
    await w.network("ON");
  });
});

describe("excluir conta", () => {
  it("a lista diz quantos dias marcados caem, do motoboy e da loja", async () => {
    const { store, owner } = await w.store();
    const { user, profile } = await w.rider();
    const deal = await makeDeal(store.id, profile.id, new Date(Date.now() + DAY));
    for (const n of [1, 2]) await makeDay(deal, new Date(Date.now() + n * DAY));
    await makeDay(deal, new Date(Date.now() + 3 * DAY), { cancelledAt: new Date() });
    await makeDay(deal, new Date(Date.now() - 3 * DAY), { doorOkAt: new Date(Date.now() - 3 * DAY) });
    const { users } = await listUsers({ q: TAG });
    const days = (id: string) => users.find((u) => u.id === id)!.courierDays;
    expect([days(user.id), days(owner.id), days(admin.id)]).toEqual([2, 2, 0]);
  });
});
