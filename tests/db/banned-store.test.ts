/**
 * Loja suspensa ou recusada que apaga a conta e volta: fica uma marca sem dado legível, e o cadastro
 * novo com o mesmo documento, WhatsApp ou e-mail espera uma pessoa, com ou sem o robô.
 */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const jobs: (() => unknown)[] = [];
const runJobs = async () => {
  for (const fn of jobs.splice(0)) await fn();
};
const adminPushes: { title: string; body: string }[] = [];
let requireApproval = false;
/** quem está logado no painel */
let merchantId = "";

vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(fn) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => "teste", rateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/pilot", () => ({ claimPilotSeat: async () => null }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), sendEmail: async () => true }));
vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<typeof import("@/lib/push")>()),
  notifyAdmins: async (p: { title: string; body: string }) => void adminPushes.push(p),
  sendPushToUser: async () => undefined,
}));
vi.mock("@/lib/settings", async (orig) => {
  const real = await orig<typeof import("@/lib/settings")>();
  return { ...real, getSettings: async () => ({ ...(await real.getSettings()), requireApproval }) };
});
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  createSession: async () => undefined,
  hashPassword: async () => "x",
  getCurrentUser: async () => null,
  requireAdmin: async () => ({ id: "admin" }),
  requireMerchant: async () => ({
    user: await db.user.findUniqueOrThrow({ where: { id: merchantId } }),
    store: await db.store.findFirstOrThrow({ where: { ownerId: merchantId, deletedAt: null }, include: { category: true } }),
  }),
}));

const { registerBusiness } = await import("@/app/cadastro/empresa/actions");
const { approveStore, deleteStore, rejectStore, setStoreStatus } = await import("@/app/admin/lojas/actions");
const { updateStore } = await import("@/app/painel/loja/actions");
const { updateProfile } = await import("@/app/painel/conta/actions");
const { eraseAccount } = await import("@/lib/account-deletion");
const { hasMark } = await import("@/lib/erased-marks");
const { closeStore } = await import("@/lib/store-removal");
const { gatherFacts } = await import("@/lib/store-verification/checks");
const { verifyStore } = await import("@/lib/store-verification/run");

const TAG = `barrada-${randomUUID().slice(0, 8)}`;
const MARK_FLAG = "Dados iguais aos de uma loja que saiu suspensa ou recusada.";
const users: string[] = [];
let oldMarks: string[] = [];
let categoryId = "";
let n = 0;

type Person = { email: string; phone: string; document: string };
const digits = (len: number) => Array.from({ length: len }, () => Math.floor(Math.random() * 10)).join("");
function cpf(): string {
  const base = `1${digits(8)}`;
  const dv = (s: string) => {
    const r = ([...s].reduce((sum, d, i) => sum + Number(d) * (s.length + 1 - i), 0) * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const first = base + dv(base);
  return first + dv(first);
}
const person = (over: Partial<Person> = {}): Person => ({ email: `${TAG}-${++n}@exemplo.test`, phone: `189${digits(8)}`, document: cpf(), ...over });

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
/** cadastro de empresa por quem não tem conta, com o que roda depois da resposta */
async function signUp(p: Person) {
  await expect(
    registerBusiness(
      null as never,
      form({
        ownerName: "Pessoa de Teste",
        email: p.email,
        password: `${TAG}-Longa`,
        ownerPhone: p.phone,
        storeName: `${TAG} Doceria`,
        categoryIds: categoryId,
        document: p.document,
        whatsapp: p.phone,
        address: "Rua Teste, 10",
        neighborhood: "Centro",
      }),
    ),
    // a tela seguinte é a mesma para todo mundo
  ).rejects.toThrow("redirect:/cadastro/empresa?etapa=visual");
  const store = await db.store.findFirstOrThrow({ where: { owner: { email: p.email }, deletedAt: null }, select: { id: true, slug: true, ownerId: true, status: true } });
  users.push(store.ownerId);
  await runJobs();
  return store;
}
/** "Minha loja" inteira, com outro contato */
const storeForm = (whatsapp: string, over: Record<string, string> = {}) =>
  form({
    name: `${TAG} Doceria`, tagline: "", description: "", categoryId, brandColor: "#112233", whatsapp, phone: whatsapp, address: "Rua Teste, 10",
    neighborhood: "Centro", priceLevel: "2", tags: "", pickupAvailable: "on", openingHours: JSON.stringify({ 1: [["08:00", "18:00"]] }), ...over,
  });
const newNumber = () => person().phone;
const statusOf = async (id: string) => (await db.store.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
const marked = (p: Person) => hasMark(db, "BANNED", "", { documents: [p.document], phones: [p.phone], emails: [p.email] });
const erase = async (userId: string) => expect(await eraseAccount(userId)).toMatchObject({ ok: true });
const suspend = async (id: string) => expect(await setStoreStatus(null as never, form({ id, status: "SUSPENDED" }))).toMatchObject({ ok: true });
/** loja que entrou, foi suspensa e apagou a conta */
async function bannedAndGone() {
  const p = person();
  const store = await signUp(p);
  expect(store.status).toBe("ACTIVE");
  await suspend(store.id);
  await erase(store.ownerId);
  return p;
}

/** agente falso: devolve os pareceres na ordem */
function fakeAgent(...replies: Record<string, unknown>[]) {
  let calls = 0;
  const create = async () => {
    calls++;
    const input = replies.shift();
    if (!input) throw new Error("sem resposta");
    const name = "confirm" in input ? "confirmar_recusa" : "registrar_parecer";
    return { model: "teste", stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name, input }] };
  };
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, calls: () => calls };
}
const APPROVE = { verdict: "APPROVE", confidence: 0.95, risk: "baixo", prohibited: false, summary: "Tudo certo.", points: [], cnpj_name_matches: "sem_cnpj", owner_message: "" };
const REJECT = { ...APPROVE, verdict: "REJECT", risk: "alto", summary: "Parece golpe.", owner_message: "Não deu para confirmar os dados." };

beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
  oldMarks = (await db.erasedMark.findMany({ select: { hash: true } })).map((m) => m.hash);
});
beforeEach(async () => {
  jobs.length = 0;
  adminPushes.length = 0;
  requireApproval = false;
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("sem rede no teste");
  });
  await db.erasedMark.deleteMany({ where: { hash: { notIn: oldMarks } } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.erasedMark.deleteMany({ where: { hash: { notIn: oldMarks } } });
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("suspensa ou recusada que apaga a conta e volta", () => {
  it.each(["document", "phone", "email"] as const)("só com o mesmo %s: espera uma pessoa, mesmo com o robô desligado", async (same) => {
    const old = await bannedAndGone();
    adminPushes.length = 0;
    const back = await signUp(person({ [same]: old[same] }));
    expect(back.status).toBe("PENDING");

    const v = await db.storeVerification.findFirstOrThrow({ where: { storeId: back.id } });
    expect(v).toMatchObject({ status: "DONE", outcome: "REVIEW" });
    expect(v.summary).toContain(MARK_FLAG);
    const repeated = (v.checks as { label: string; state: string; detail: string }[]).filter((c) => c.label === "Cadastro repetido");
    expect(repeated).toHaveLength(1);
    expect(repeated[0].state).toBe("problema");
    // não dá para saber qual loja era
    expect(repeated[0].detail).not.toContain(TAG);
    expect(adminPushes).toHaveLength(1);
    expect(adminPushes[0].body).toContain(MARK_FLAG);
    expect((await gatherFacts(back.id))?.hardFlags).toEqual([MARK_FLAG]);
  });

  it("cadastro recusado que volta também espera", async () => {
    const p = person();
    requireApproval = true;
    const store = await signUp(p);
    expect(await rejectStore(null as never, form({ id: store.id }))).toMatchObject({ ok: true });
    await erase(store.ownerId);
    requireApproval = false;
    expect((await signUp(person({ document: p.document }))).status).toBe("PENDING");
  });

  it("admin exclui a loja suspensa e só depois a pessoa apaga a conta: a marca continua", async () => {
    const p = person();
    const store = await signUp(p);
    await suspend(store.id);
    expect(await deleteStore(null as never, form({ id: store.id }))).toMatchObject({ ok: true });
    await erase(store.ownerId);
    for (const same of ["document", "phone", "email"] as const) expect((await signUp(person({ [same]: p[same] }))).status).toBe("PENDING");
  });

  it("suspensa no mesmo instante em que a conta é apagada: vale a situação de quando a loja fecha", async () => {
    const p = person();
    const store = await signUp(p);
    let closing: Promise<unknown> = Promise.resolve();
    await db.$transaction(async (tx) => {
      await tx.store.update({ where: { id: store.id }, data: { status: "SUSPENDED" } });
      closing = closeStore(store);
      await new Promise((r) => setTimeout(r, 300));
    });
    await closing;
    expect(await statusOf(store.id)).toBe("DELETED");
    expect(await marked(p)).toBe(true);
  });

  it("suspensa não troca o contato antes de sair, nem na loja nem na conta; o resto salva", async () => {
    const p = person();
    const store = await signUp(p);
    merchantId = store.ownerId;
    await suspend(store.id);
    const asIs = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { whatsapp: true, phone: true, email: true } });
    for (const bad of [storeForm(newNumber(), { email: p.email }), storeForm("", { email: p.email }), storeForm(p.phone, { email: "outro@exemplo.test" })])
      expect(await updateStore(null as never, bad)).toMatchObject({ ok: false, message: expect.stringMatching(/suspensa.*suporte/) });
    for (const phone of [newNumber(), ""]) expect(await updateProfile(null as never, form({ name: "Outro Nome", phone }))).toMatchObject({ ok: false, message: expect.stringMatching(/suspensa.*suporte/) });
    expect(await updateStore(null as never, storeForm(p.phone, { tagline: "Doces", email: p.email }))).toMatchObject({ ok: true });
    expect(await updateProfile(null as never, form({ name: "Outro Nome", phone: p.phone }))).toMatchObject({ ok: true });
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { whatsapp: true, phone: true, email: true } })).toEqual(asIs);
    await erase(store.ownerId);
    expect((await signUp(person({ phone: p.phone }))).status).toBe("PENDING");
  });

  it.each(["SUSPENDED", "REJECTED", "ACTIVE"] as const)("decisão do admin (%s) com a loja já saindo: não vale e ele fica sabendo", async (to) => {
    requireApproval = to !== "SUSPENDED";
    const p = person();
    const store = await signUp(p);
    let act: Promise<unknown> = Promise.resolve();
    const run = to === "SUSPENDED" ? () => setStoreStatus(null as never, form({ id: store.id, status: to })) : () => (to === "REJECTED" ? rejectStore : approveStore)(null as never, form({ id: store.id }));
    await db.$transaction(async (tx) => {
      // a loja fecha aqui, e o admin decide antes de isto ser gravado
      await tx.store.update({ where: { id: store.id }, data: { status: "DELETED", deletedAt: new Date() } });
      act = run();
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await act).toMatchObject({ ok: false });
    expect(await statusOf(store.id)).toBe("DELETED");
  });

  it("ninguém com dados diferentes é atingido", async () => {
    await bannedAndGone();
    expect((await signUp(person())).status).toBe("ACTIVE");
  });
});

describe("quem sai sem marca", () => {
  it("loja no ar que apaga a conta e volta com tudo igual entra normal", async () => {
    const p = person();
    await erase((await signUp(p)).ownerId);
    expect(await marked(p)).toBe(false);
    expect((await signUp(p)).status).toBe("ACTIVE");
  });

  it("loja em análise", async () => {
    requireApproval = true;
    const p = person();
    const store = await signUp(p);
    expect(store.status).toBe("PENDING");
    await erase(store.ownerId);
    expect(await marked(p)).toBe(false);
  });

  it("suspensa que foi reativada e depois sai", async () => {
    const p = person();
    const store = await signUp(p);
    await suspend(store.id);
    expect(await setStoreStatus(null as never, form({ id: store.id, status: "ACTIVE" }))).toMatchObject({ ok: true });
    await erase(store.ownerId);
    expect(await marked(p)).toBe(false);
  });

  it("loja de teste, mesmo suspensa", async () => {
    const p = person();
    const store = await signUp(p);
    await db.store.update({ where: { id: store.id }, data: { isTest: true, status: "SUSPENDED" } });
    await erase(store.ownerId);
    expect(await marked(p)).toBe(false);
  });
});

describe("quem decide é uma pessoa", () => {
  it("o agente não aprova nem recusa sozinho a loja com marca", async () => {
    const old = await bannedAndGone();
    vi.stubEnv("ANTHROPIC_API_KEY", "teste-sem-uso");
    const { id } = await signUp(person({ document: old.document }));
    expect(await verifyStore(id, { client: fakeAgent(APPROVE).client })).toMatchObject({ outcome: "REVIEW", approved: false });
    const reject = fakeAgent(REJECT, { confirm: true, reason: "Golpe." });
    expect(await verifyStore(id, { client: reject.client })).toMatchObject({ outcome: "REVIEW", rejected: false });
    // a segunda opinião só serve para recusar: nem é pedida
    expect(reject.calls()).toBe(1);
    expect(await db.store.findUniqueOrThrow({ where: { id }, select: { status: true, rejectReason: true } })).toEqual({ status: "PENDING", rejectReason: null });
  });

  it("aprovada pelo admin, continua no ar nas próximas verificações", async () => {
    const old = await bannedAndGone();
    const { id } = await signUp(person({ phone: old.phone }));
    expect(await approveStore(null as never, form({ id }))).toMatchObject({ ok: true });
    vi.stubEnv("ANTHROPIC_API_KEY", "teste-sem-uso");
    await verifyStore(id, { trigger: "edit", client: fakeAgent(APPROVE).client });
    await verifyStore(id, { force: true, client: fakeAgent(REJECT, { confirm: true, reason: "Golpe." }).client });
    expect(await statusOf(id)).toBe("ACTIVE");
    expect((await gatherFacts(id))?.hardFlags).toEqual([]);
  });

  it("aprovada pelo admin, sai em situação normal e volta com tudo igual: não para de novo", async () => {
    const old = await bannedAndGone();
    const p = person({ phone: old.phone });
    const { id, ownerId } = await signUp(p);
    expect(await approveStore(null as never, form({ id }))).toMatchObject({ ok: true });
    await erase(ownerId);
    expect((await signUp(p)).status).toBe("ACTIVE");
    // o que não era desta loja continua esperando uma pessoa
    expect((await signUp(person({ document: old.document }))).status).toBe("PENDING");
  });

  it("loja no ar que passa a usar o número: segue no ar, o admin é avisado e a conferência não diz que alguém aprovou", async () => {
    const old = await bannedAndGone();
    const store = await signUp(person());
    merchantId = store.ownerId;
    adminPushes.length = 0;
    expect(await updateStore(null as never, storeForm(newNumber()))).toMatchObject({ ok: true });
    await runJobs();
    expect(adminPushes).toEqual([]);
    expect(await updateStore(null as never, storeForm(old.phone))).toMatchObject({ ok: true });
    await runJobs();
    expect(adminPushes).toHaveLength(1);
    expect(adminPushes[0].body).toMatch(/suspensa ou recusada/);
    expect(await statusOf(store.id)).toBe("ACTIVE");
    const facts = await gatherFacts(store.id);
    expect(facts?.hardFlags).toEqual([]);
    const seen = facts?.checks.find((c) => c.label === "Cadastro repetido");
    expect(seen?.state).toBe("atencao");
    expect(seen?.detail).not.toMatch(/aprovada/);
  });

  it("a loja suspensa que o admin excluiu e que ainda está na lista não devolve a decisão ao agente", async () => {
    const p = person();
    const first = await signUp(p);
    await suspend(first.id);
    expect(await deleteStore(null as never, form({ id: first.id }))).toMatchObject({ ok: true });
    vi.stubEnv("ANTHROPIC_API_KEY", "teste-sem-uso");
    const { id } = await signUp(person({ document: p.document }));
    const reject = fakeAgent(REJECT, { confirm: true, reason: "Golpe." });
    expect(await verifyStore(id, { client: reject.client })).toMatchObject({ outcome: "REVIEW", rejected: false });
    expect(await statusOf(id)).toBe("PENDING");
    // um aviso só, o que diz qual loja é
    expect((await gatherFacts(id))?.checks.filter((c) => c.label === "Cadastro repetido")).toHaveLength(1);
  });

  it("a verificação falhou: o aviso ao admin já traz o motivo", async () => {
    const old = await bannedAndGone();
    vi.stubEnv("ANTHROPIC_API_KEY", "teste-sem-uso");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await signUp(person({ document: old.document }));
    adminPushes.length = 0;
    expect(await verifyStore(id, { client: fakeAgent().client })).toMatchObject({ error: true });
    expect(adminPushes).toHaveLength(1);
    expect(adminPushes[0].body).toContain(MARK_FLAG);
    log.mockRestore();
  });

  it("o dono com outra loja no ar: ela não muda, e a que estava suspensa deixa a marca", async () => {
    const p = person();
    const bad = await signUp(p);
    const good = await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId: bad.ownerId, categoryId, name: `${TAG} Outra`, status: "ACTIVE" }, select: { id: true } });
    await suspend(bad.id);
    await closeStore(bad);
    expect(await statusOf(good.id)).toBe("ACTIVE");
    expect((await signUp(person({ document: p.document }))).status).toBe("PENDING");
  });
});

describe("loja barrada que ainda está no app", () => {
  it.each(["document", "phone"] as const)("outra conta com o mesmo %s de loja suspensa também espera uma pessoa", async (same) => {
    const p = person();
    await suspend((await signUp(p)).id);
    expect((await signUp(person({ [same]: p[same] }))).status).toBe("PENDING");
  });

  it("o mesmo celular sem o nono dígito também espera; um fixo parecido não", async () => {
    const p = person({ phone: `1899${digits(7)}` });
    await suspend((await signUp(p)).id);
    expect((await signUp(person({ phone: p.phone.slice(0, 2) + p.phone.slice(3) }))).status).toBe("PENDING");
    const q = person({ phone: `1894${digits(7)}` });
    await suspend((await signUp(q)).id);
    expect((await signUp(person({ phone: q.phone.slice(0, 2) + q.phone.slice(3) }))).status).toBe("ACTIVE");
  });

  it("documento igual ao de loja no ar segue entrando como antes", async () => {
    const p = person();
    await signUp(p);
    expect((await signUp(person({ document: p.document }))).status).toBe("ACTIVE");
  });
});
