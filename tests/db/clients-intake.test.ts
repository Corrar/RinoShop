/** O paciente preenche a própria ficha: link de uso único, mescla só no vazio, respostas cifradas e nada dele na página. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { autoLinkOrder } from "@/lib/clients/auto-link";
import { clientsExport } from "@/lib/clients/export";
import { cancelIntake, createIntake, intakeOf, orderIntake, peekIntake, seeIntake, submitIntake, waitingAnswers, type IntakeInput } from "@/lib/clients/intake";
import { getClient, removeEmptyClient, saveClient, setArchived } from "@/lib/clients/server";
import { sealJson } from "@/lib/clients/secret";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { hashOrderToken } from "@/lib/orders";
import { slotDay } from "@/lib/preferred-slot";
import { rateLimitStoreKey } from "@/lib/rate-limit";
import { linkOrder } from "@/lib/visits";

const gate = vi.hoisted(() => ({ storeId: "", ip: "" }));
vi.mock("@/lib/clients/gate", () => ({ requireClients: async () => ({ store: { id: gate.storeId, state: "SP" } }) }));
const viewer = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => viewer.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => gate.ip }));
const { applyIntake, askIntake, sawIntake, stopIntake } = await import("@/app/painel/pacientes/[id]/actions");
const { removeClient } = await import("@/app/painel/pacientes/actions");
const { fillMyIntake } = await import("@/app/(site)/pedido/[id]/actions");
const { default: IntakePage } = await import("@/app/ficha/[id]/page");

const TAG = `preencher-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2026-12-30T15:00:00Z");
const DAY = 86_400_000;
const SECRET = { conditions: "doenca-secreta", note: "observacao-secreta" };
let ownerId = "";
let storeId = "";
let otherId = "";
const ips: string[] = [];
const ip = () => gate.ip;
beforeEach(() => {
  gate.storeId = storeId;
  ips.push((gate.ip = `teste-${randomUUID()}`));
});

const person = async (data: object = {}, phone = "18990000000") => {
  const r = await saveClient(storeId, { name: "Bia Modelo", phone, data: clientDataSchema.parse(data) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const make = async (clientId: string, now = NOW) => {
  const r = await createIntake(storeId, clientId, now);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const answers = (o: Partial<IntakeInput> = {}): IntakeInput => ({ birth: "1990-05-10", sex: "F", goal: "Mais energia", allergies: "Leite", consent: true, ...o });
const data = async (id: string) => (await getClient(storeId, id))!.data;

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  ownerId = (await db.user.create({ data: { name: TAG, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const categoryId = (await db.category.create({ data: { slug: TAG, name: TAG, icon: "x" } })).id;
  const store = async (slug: string) => (await db.store.create({ data: { slug, name: "Espaço de Teste", description: "", address: "", state: "SP", ownerId, categoryId, trade: "nutri", proName: "Lia Exemplo", clientsTermsAt: NOW } })).id;
  storeId = await store(TAG);
  otherId = await store(`${TAG}-2`);
});
afterAll(async () => {
  const links = await db.clientIntake.findMany({ where: { storeId }, select: { id: true } });
  const keys = [...links.map((l) => `intake:${l.id}`), ...ips.flatMap((i) => [`intake-ip:${i}`, `order-intake:${i}`]), `intake-make:${storeId}`, `intake-make:${otherId}`];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.category.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: ownerId } });
  vi.unstubAllEnvs();
});

describe("link", () => {
  it("loja suspensa, recusada ou removida não pede nem recebe ficha; ela continua lendo e cancelando", async () => {
    const id = await person({ goal: "Dormir" });
    const a = await make(id);
    const set = (d: object) => db.store.update({ where: { id: storeId }, data: d });
    try {
      for (const d of [{ status: "SUSPENDED" as const }, { status: "REJECTED" as const }, { status: "DELETED" as const, deletedAt: NOW }]) {
        await set(d);
        expect(await createIntake(storeId, id, NOW), d.status).toEqual({ ok: false, error: "Com a loja suspensa ou recusada, não dá para enviar links." });
        expect(await peekIntake(a.id, a.token, NOW)).toBeNull();
        expect((await submitIntake(a.id, a.token, answers(), ip(), NOW)).state).toBe("gone");
        expect((await getClient(storeId, id))?.data.goal).toBe("Dormir");
      }
      await set({ status: "ACTIVE", deletedAt: null });
      expect(await peekIntake(a.id, a.token, NOW)).not.toBeNull();
      await set({ status: "SUSPENDED" });
      expect(await cancelIntake(storeId, id, a.id)).toBe(true);
    } finally {
      await set({ status: "PENDING", deletedAt: null });
    }
  });

  it("respostas de uma consulta sem ficha não contam como dela, e apagar a ficha diz por que não dá", async () => {
    const id = await person();
    const l = await createIntake(storeId, id, NOW, `pedido${randomUUID().slice(0, 8)}`, true);
    if (!l.ok) throw new Error(l.error);
    await db.clientIntake.update({ where: { id: l.id }, data: { doneAt: NOW, tokenHash: null, data: sealJson("intake", storeId, l.id, { v: 1, birth: "1990-05-10", sex: null, goal: "", guardian: "", about: {}, consent: { at: NOW.toISOString(), text: "ok" }, held: true, loose: true }) } });
    expect(await intakeOf(storeId, id, NOW)).toMatchObject({ fresh: null, answered: false });
    expect(await waitingAnswers(storeId, id)).toBe(true);
    expect(await removeClient(id)).toEqual({ ok: false, message: "Aqui há respostas de uma consulta ainda sem ficha. Na agenda, diga de quem é a consulta." });
    expect(await waitingAnswers(storeId, await person())).toBe(false);
    expect(await waitingAnswers(otherId, id)).toBe(false);
  });

  it("vale 7 dias, um por ficha, e o banco só guarda o código dele", async () => {
    const id = await person();
    const a = await make(id);
    expect(a.expiresAt.getTime() - NOW.getTime()).toBe(7 * DAY);
    const row = await db.clientIntake.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.tokenHash).not.toContain(a.token);
    expect(await peekIntake(a.id, a.token, NOW)).toEqual({ pro: "Lia Exemplo", today: "2026-12-30", of: null });
    expect(await peekIntake(a.id, a.token, new Date(NOW.getTime() + 7 * DAY + 1))).toBeNull();
    const b = await make(id);
    expect(await peekIntake(a.id, a.token, NOW)).toBeNull();
    expect(await peekIntake(b.id, b.token, NOW)).not.toBeNull();
    expect(await peekIntake(b.id, a.token, NOW)).toBeNull();
    expect((await intakeOf(storeId, id, NOW)).link).toMatchObject({ id: b.id });
    expect(await cancelIntake(otherId, id, b.id)).toBe(false);
    expect(await cancelIntake(storeId, id, b.id)).toBe(true);
    expect(await peekIntake(b.id, b.token, NOW)).toBeNull();
    expect((await intakeOf(storeId, id, NOW)).link).toBeNull();
  });

  it("dois pedidos juntos deixam um link só valendo", async () => {
    const id = await person();
    const all = await Promise.all([make(id), make(id), make(id)]);
    const live = await Promise.all(all.map((l) => peekIntake(l.id, l.token, NOW)));
    expect(live.filter(Boolean)).toHaveLength(1);
  });

  it("ficha de outra loja, arquivada ou que não abre: não gera", async () => {
    const id = await person();
    expect(await createIntake(otherId, id, NOW)).toMatchObject({ ok: false });
    await setArchived(storeId, id, true);
    expect(await createIntake(storeId, id, NOW)).toMatchObject({ ok: false });
    await setArchived(storeId, id, false);
    await db.storeClient.update({ where: { id }, data: { data: "lixo" } });
    expect(await createIntake(storeId, id, NOW)).toMatchObject({ ok: false });
  });

  it("ficha arquivada ou apagada, loja fora do app ou sem cofre: o link não vale", async () => {
    const id = await person();
    const l = await make(id);
    const dead = async () => {
      expect(await peekIntake(l.id, l.token, NOW)).toBeNull();
      expect(await submitIntake(l.id, l.token, answers(), ip(), NOW)).toEqual({ state: "gone" });
    };
    await setArchived(storeId, id, true);
    await dead();
    await setArchived(storeId, id, false);
    await db.store.update({ where: { id: storeId }, data: { deletedAt: NOW } });
    await dead();
    await db.store.update({ where: { id: storeId }, data: { deletedAt: null } });
    vi.stubEnv("COURIER_SECRET", "");
    await dead();
    vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
    expect(await peekIntake(l.id, l.token, NOW)).not.toBeNull();
    expect(await removeEmptyClient(storeId, id)).toBe(true);
    await dead();
  });
});

describe("envio", () => {
  it("entra só no vazio, guarda tudo cifrado e vale uma vez", async () => {
    const id = await person({ goal: "Dormir", about: SECRET });
    const l = await make(id);
    expect(await submitIntake(l.id, l.token, answers({ conditions: "resposta-dela" }), ip(), NOW)).toEqual({ state: "ok" });
    expect(await data(id)).toMatchObject({ birth: "1990-05-10", sex: "F", goal: "Dormir", about: { ...SECRET, allergies: "Leite" } });
    const row = await db.clientIntake.findUniqueOrThrow({ where: { id: l.id } });
    expect(row.tokenHash).toBeNull();
    expect(row.doneAt).toEqual(NOW);
    expect(row.data).not.toMatch(/Leite|resposta|1990/);
    const { fresh, answered, link } = await intakeOf(storeId, id, NOW);
    expect(link).toBeNull();
    expect(answered).toBe(true);
    expect(fresh?.answers).toMatchObject({ goal: "Mais energia", about: { allergies: "Leite", conditions: "resposta-dela" }, consent: { at: NOW.toISOString(), text: expect.stringContaining("autorizo") } });
    expect(await submitIntake(l.id, l.token, answers({ goal: "de novo" }), ip(), NOW)).toEqual({ state: "gone" });
  });

  it("dois envios juntos: só um entra", async () => {
    const id = await person();
    const l = await make(id);
    const r = await Promise.all(["um", "dois", "três"].map((goal) => submitIntake(l.id, l.token, answers({ goal }), ip(), NOW)));
    expect(r.map((x) => x.state).sort()).toEqual(["gone", "gone", "ok"]);
    expect(await db.clientIntake.count({ where: { clientId: id, doneAt: { not: null } } })).toBe(1);
  });

  it("menor: pede o responsável, e o texto da autorização é o dele", async () => {
    const id = await person();
    const l = await make(id);
    const bad = await submitIntake(l.id, l.token, answers({ birth: "2016-03-02" }), ip(), NOW);
    expect(bad).toMatchObject({ state: "invalid", errors: { guardian: [expect.any(String)] } });
    expect(await submitIntake(l.id, l.token, answers({ birth: "2016-03-02", guardian: "Rui Modelo" }), ip(), NOW)).toEqual({ state: "ok" });
    expect((await data(id)).guardian).toEqual({ name: "Rui Modelo", phone: "" });
    expect((await intakeOf(storeId, id, NOW)).fresh?.answers?.consent.text).toContain("responsável");
  });

  it("sem autorização não grava nada", async () => {
    const id = await person();
    const l = await make(id);
    expect(await submitIntake(l.id, l.token, answers({ consent: false }), ip(), NOW)).toMatchObject({ state: "invalid", errors: { consent: [expect.any(String)] } });
    expect((await data(id)).birth).toBeNull();
  });

  it("tentativas têm limite, por link e por aparelho", async () => {
    const id = await person();
    const l = await make(id);
    for (let i = 0; i < 20; i++) expect((await submitIntake(l.id, l.token, answers({ consent: false }), `${ip()}-${i}`, NOW)).state).toBe("invalid");
    expect(await submitIntake(l.id, l.token, answers(), `${ip()}-x`, NOW)).toEqual({ state: "wait" });
    for (let i = 0; i < 30; i++) await submitIntake("x", "y".repeat(43), answers(), ip(), NOW);
    expect(await submitIntake("x", "y".repeat(43), answers(), ip(), NOW)).toEqual({ state: "wait" });
    await db.rateLimit.deleteMany({ where: { key: { in: [...Array.from({ length: 20 }, (_, i) => i), "x"].map((i) => rateLimitStoreKey(`intake-ip:${ip()}-${i}`)) } } });
  });

  it("com respostas, a ficha não pode mais ser apagada", async () => {
    const id = await person();
    const l = await make(id);
    await submitIntake(l.id, l.token, answers(), ip(), NOW);
    expect(await removeEmptyClient(storeId, id)).toBe(false);
  });
});

describe("a profissional", () => {
  it("vê até dizer que viu, só na loja dela, e as respostas saem no arquivo baixado", async () => {
    const id = await person({ about: { allergies: "Glúten" } });
    const l = await make(id);
    await submitIntake(l.id, l.token, answers({ allergies: "resposta-<b>" }), ip(), NOW);
    gate.storeId = otherId;
    expect((await sawIntake(id, l.id)).ok).toBe(false);
    expect((await intakeOf(otherId, id, NOW)).fresh).toBeNull();
    gate.storeId = storeId;
    expect((await sawIntake(id, l.id)).ok).toBe(true);
    expect(await seeIntake(storeId, id, l.id)).toBe(false);
    // continuam à mão, sem o destaque
    expect(await intakeOf(storeId, id, NOW)).toMatchObject({ fresh: { id: l.id, seen: true, answers: { about: { allergies: "resposta-<b>" } } }, answered: true });
    let file = "";
    for await (const part of clientsExport({ id: storeId, state: "SP", proName: null, councilId: null }, NOW)) file += part;
    expect(file).toContain("Respostas do paciente em 30/12/2026");
    expect(file).toContain("resposta-&lt;b&gt;");
    expect(file).toContain('"intakes":[{');
    expect(file).not.toContain("<b>resposta");
  });

  it("o botão devolve o link e o WhatsApp com uma mensagem neutra; dá para cancelar", async () => {
    const id = await person({ about: SECRET });
    gate.storeId = otherId;
    expect(await askIntake(id)).toMatchObject({ ok: false });
    gate.storeId = storeId;
    const r = await askIntake(id);
    if (!r.ok) throw new Error(r.message);
    const link = new URL(r.url);
    expect(link.pathname).toMatch(/^\/ficha\/[\w-]+$/);
    const wa = new URL(r.whatsapp);
    expect(wa.pathname).toBe("/5518990000000");
    expect(wa.searchParams.get("text")).toBe(`Olá, Bia! Para adiantar seu atendimento, preencha por aqui: ${r.url}`);
    const linkId = link.pathname.split("/")[2];
    expect((await stopIntake(id, linkId)).ok).toBe(true);
    expect((await stopIntake(id, linkId)).ok).toBe(false);
  });

  it("criança sem número próprio: o WhatsApp abre no do responsável", async () => {
    const id = await person({ birth: "2016-03-02", guardian: { name: "Rui Modelo", phone: "18991112222" } }, "");
    const r = await askIntake(id);
    if (!r.ok) throw new Error(r.message);
    const wa = new URL(r.whatsapp);
    expect(wa.pathname).toBe("/5518991112222");
    expect(wa.searchParams.get("text")).toBe(`Olá, Rui! Para adiantar o atendimento de Bia, preencha por aqui: ${r.url}`);
    // com número na ficha da criança, quem lê costuma ser a mãe ou o pai: a mensagem não chama ninguém pelo nome
    const own = await askIntake(await person({ birth: "2016-03-02" }));
    if (!own.ok) throw new Error(own.message);
    expect(new URL(own.whatsapp).searchParams.get("text")).toBe(`Olá! Para adiantar o atendimento de Bia, preencha por aqui: ${own.url}`);
  });

  it("ficha de menor: a autorização é sempre a do responsável, e nascimento de outra pessoa não entra", async () => {
    const id = await person({ birth: "2016-03-02", guardian: { name: "Rui Modelo", phone: "18991112222" } }, "");
    const l = await make(id);
    expect((await peekIntake(l.id, l.token, NOW))?.of).toBe("Bia");
    const own = answers({ birth: "1985-05-05", sex: "M", medicines: "remedio-do-pai" });
    expect(await submitIntake(l.id, l.token, own, ip(), NOW)).toMatchObject({ state: "invalid", errors: { guardian: [expect.any(String)] } });
    expect(await submitIntake(l.id, l.token, { ...own, guardian: "Rui Modelo" }, ip(), NOW)).toEqual({ state: "ok" });
    expect(await data(id)).toMatchObject({ birth: "2016-03-02", sex: null, about: { medicines: "" } });
    expect((await intakeOf(storeId, id, NOW)).fresh?.answers).toMatchObject({ held: true, guardian: "Rui Modelo", about: { medicines: "remedio-do-pai" }, consent: { text: expect.stringContaining("responsável") } });
  });

  it("sexo diferente do da ficha: espera ela decidir; Usar na ficha enche só o vazio, uma vez", async () => {
    const id = await person({ sex: "F", goal: "Dormir" });
    const l = await make(id);
    await submitIntake(l.id, l.token, answers({ sex: "M" }), ip(), NOW);
    expect(await data(id)).toMatchObject({ birth: null, about: { allergies: "" } });
    expect((await db.clientIntake.findUniqueOrThrow({ where: { id: l.id } })).data).not.toMatch(/Leite|1990/);
    gate.storeId = otherId;
    expect((await applyIntake(id, l.id)).ok).toBe(false);
    gate.storeId = storeId;
    expect((await applyIntake(id, l.id)).ok).toBe(true);
    expect(await data(id)).toMatchObject({ birth: "1990-05-10", sex: "F", goal: "Dormir", about: { allergies: "Leite" } });
    const { fresh } = await intakeOf(storeId, id, NOW);
    expect(fresh).toMatchObject({ seen: true, answers: { sex: "M" } });
    expect(fresh?.answers?.held).toBeUndefined();
    expect((await applyIntake(id, l.id)).ok).toBe(false);
  });
});

describe("página pública", () => {
  const page = async (id: string, t?: string) => renderToStaticMarkup(await IntakePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(t === undefined ? {} : { t }) }));
  it("só o nome da profissional, nada do paciente; a mesma resposta para todo link que não vale", async () => {
    const id = await person({ birth: "1990-05-10", goal: "objetivo-secreto", about: SECRET });
    const l = await make(id, new Date());
    const ok = await page(l.id, l.token);
    expect(ok).toContain("Lia Exemplo");
    expect(ok).not.toMatch(/Bia|1990|secret|Espaço|18990/);
    const dead = await page(l.id);
    await cancelIntake(storeId, id, l.id);
    for (const other of [await page("nao-existe", l.token), await page(l.id, "x".repeat(43)), await page(l.id, l.token)]) expect(other).toBe(dead);
  });
});

describe("acompanhamento do pedido", () => {
  /** pedido com o código que o cliente guarda */
  const coded = async (clientId: string | null, over: object = {}) => {
    const code = randomUUID();
    return { o: await order(clientId, { tokenHash: hashOrderToken(code), ...over }), code };
  };
  /** o cliente toca em "Preencher" no próprio pedido */
  const fill = async ({ o, code }: { o: string; code: string }) => {
    const r = await fillMyIntake(o, code);
    if (!r.ok) throw new Error(r.message);
    const url = new URL(r.path, "https://x.test");
    return { id: url.pathname.split("/")[2], token: url.searchParams.get("t")! };
  };

  const order = async (clientId: string | null, over: object = {}) =>
    (await db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", acceptedAt: NOW, clientId, preferredSlot: `${slotDay(new Date(), 5)}|10:00`, slotMinutes: 60, items: [], itemCount: 1, subtotal: 0, total: 0, customerName: "Bia", customerPhone: "18990000000", tokenHash: hashOrderToken(randomUUID()), ...over } })).id;

  /** pedido novo de quem só sabe o nome e o telefone */
  const stranger = async (name: string, phone: string, over: object = {}) => {
    const o = await coded(null, { customerName: name, customerPhone: phone, ...over });
    await autoLinkOrder(o.o);
    return o;
  };
  const named = async (name: string, phone: string, d: object = {}) => {
    const r = await saveClient(storeId, { name, phone, data: clientDataSchema.parse(d) });
    if (!r.ok) throw new Error(r.error);
    return r.id;
  };
  const homeOf = async (intakeId: string) => (await db.clientIntake.findUniqueOrThrow({ where: { id: intakeId } })).clientId;

  it("oferece pelo estado do próprio pedido: aceito, com hora marcada e ainda sem resposta por ele", async () => {
    const id = await person();
    expect(await orderIntake(await order(id))).toEqual({ storeId, clientId: id });
    for (const over of [{ status: "CANCELLED" }, { status: "COMPLETED" }, { status: "NEW" }, { channel: "WHATSAPP" }, { preferredSlot: `${slotDay(new Date(), 5)}|MORNING` }]) expect(await orderIntake(await order(id, over)), JSON.stringify(over)).toBeNull();
    const o = await coded(id);
    const l = await fill(o);
    expect(await orderIntake(o.o)).not.toBeNull();
    await db.store.update({ where: { id: storeId }, data: { status: "SUSPENDED" } });
    expect(await orderIntake(o.o)).toBeNull();
    await db.store.update({ where: { id: storeId }, data: { status: "PENDING" } });
    expect((await submitIntake(l.id, l.token, answers(), ip())).state).toBe("ok");
    expect(await orderIntake(o.o)).toBeNull();
    expect(await fillMyIntake(o.o, o.code)).toMatchObject({ ok: false });
  });

  it("o convite é igual para quem já é paciente, para quem tem a ficha completa e para quem nunca veio", async () => {
    const full = { birth: "1990-05-10", sex: "F", about: { allergies: "Não" } };
    await named("Rui Lima", "18994440001", full);
    const answered = await named("Eva Lima", "18994440002");
    const hers = await make(answered, new Date());
    await submitIntake(hers.id, hers.token, answers(), ip());
    await setArchived(storeId, await named("Ivo Lima", "18994440003"), true);
    await named("Outro Nome", "18994440004");
    await named("Davi Reis", "", { birth: "2016-03-02", guardian: { name: "Carla Reis", phone: "18994440005" } });
    await named("Maria Souza", "");
    await db.storeClient.update({ where: { id: await named("Lia Rosa", "18994440007") }, data: { data: "lixo" } });
    const all: [string, string][] = [["Rui", "18994440001"], ["Eva", "18994440002"], ["Ivo", "18994440003"], ["Bento", "18994440004"], ["Carla Reis", "18994440005"], ["Maria Souza", "18994440006"], ["Lia", "18994440007"], ["Nunca Veio", "18994440008"]];
    for (const [name, phone] of all) {
      const o = await stranger(name, phone);
      expect(await orderIntake(o.o), name).not.toBeNull();
      const l = await fill(o);
      expect(await peekIntake(l.id, l.token), name).toEqual({ pro: "Lia Exemplo", today: slotDay(new Date(), 0), of: null });
      expect((await submitIntake(l.id, l.token, answers(), ip())).state, name).toBe("ok");
    }
    // nada do que a pessoa de fora escreveu entrou na ficha de quem já era paciente
    expect((await data(answered)).about.allergies).toBe("Leite");
    expect((await db.storeClient.findMany({ where: { storeId, name: "Maria Souza" } })).length).toBe(1);
  });

  it("a página do link do pedido não diz que a pessoa é menor nem o nome dela; o responsável sai do nascimento digitado", async () => {
    const id = await named("Teo Reis", "18994441001", { birth: "2016-03-02" });
    const o = await stranger("Teo", "18994441001");
    const l = await fill(o);
    expect(await homeOf(l.id)).toBe(id);
    const h = renderToStaticMarkup(await IntakePage({ params: Promise.resolve({ id: l.id }), searchParams: Promise.resolve({ t: l.token }) }));
    expect(h).not.toMatch(/Teo|responsável/);
    // adulto digitado: não pede responsável, o que contaria a idade da ficha
    const other = await stranger("Teo", "18994441001");
    const m = await fill(other);
    expect((await submitIntake(m.id, m.token, answers({ birth: "1990-01-01" }), ip())).state).toBe("ok");
    expect(await submitIntake(l.id, l.token, answers({ birth: "2016-03-02" }), ip())).toMatchObject({ state: "invalid", errors: { guardian: [expect.any(String)] } });
    expect((await submitIntake(l.id, l.token, answers({ birth: "2016-03-02", guardian: "Rui Modelo" }), ip())).state).toBe("ok");
    // uma resposta por vez, até ela dizer que viu
    expect((await intakeOf(storeId, id)).fresh).toMatchObject({ id: m.id, answers: { held: true } });
    await seeIntake(storeId, id, m.id);
    expect((await intakeOf(storeId, id)).fresh).toMatchObject({ id: l.id, answers: { held: true, consent: { text: expect.stringContaining("responsável") } } });
    // pelo link que a profissional mandou, continua dizendo de quem é
    const hers = await make(id, new Date());
    expect((await peekIntake(hers.id, hers.token))?.of).toBe("Teo");
  });

  it("outro pedido da mesma ficha não derruba o link nem o convite deste", async () => {
    const id = await named("Nina Rocha", "18994442001");
    const [real, other] = [await stranger("Nina Rocha", "18994442001"), await stranger("Nina", "18994442001")];
    const l = await fill(real);
    const m = await fill(other);
    expect([await homeOf(l.id), await homeOf(m.id)]).toEqual([id, id]);
    expect(await peekIntake(l.id, l.token)).not.toBeNull();
    expect((await submitIntake(m.id, m.token, answers({ goal: "do outro" }), ip())).state).toBe("ok");
    expect(await orderIntake(real.o)).not.toBeNull();
    expect((await submitIntake(l.id, l.token, answers({ goal: "da Nina" }), ip())).state).toBe("ok");
    expect(await db.clientIntake.count({ where: { clientId: id, doneAt: { not: null } } })).toBe(2);
    expect((await data(id)).goal).toBe("");
  });

  it("a agenda ainda não sabe de quem é a consulta: as respostas esperam e vão para a ficha que ela escolher", async () => {
    const [a, b] = [await named("Bento Reis", "18994443001"), await named("Davi Reis", "", { guardian: { name: "Carla Reis", phone: "18994443001" } })];
    const o = await stranger("Carla Reis", "18994443001");
    const l = await fill(o);
    expect((await submitIntake(l.id, l.token, answers(), ip())).state).toBe("ok");
    expect((await intakeOf(storeId, a)).fresh).toBeNull();
    expect(await db.storeClient.count({ where: { storeId, phone: "18994443001" } })).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.o } })).clientId).toBeNull();
    await linkOrder(storeId, o.o, b);
    expect(await homeOf(l.id)).toBe(b);
    expect((await intakeOf(storeId, b)).fresh?.answers).toMatchObject({ held: true });
    expect((await intakeOf(storeId, a)).fresh).toBeNull();
    expect((await data(b)).birth).toBeNull();
    await linkOrder(storeId, o.o, null);
    expect((await intakeOf(storeId, b)).fresh).toBeNull();
  });

  it("a consulta muda de ficha com o link aberto ou no meio do envio: as respostas chegam na certa", async () => {
    const [a, b] = [await named("Otto Reis", "18994445001"), await named("Outra Reis", "18994445001")];
    const o = await stranger("Ciro Reis", "18994445001");
    const l = await fill(o);
    expect([a, b]).toContain(await homeOf(l.id));
    await linkOrder(storeId, o.o, b);
    expect(await peekIntake(l.id, l.token)).not.toBeNull();
    const [sent] = await Promise.all([submitIntake(l.id, l.token, answers(), ip()), linkOrder(storeId, o.o, a)]);
    expect(sent.state).toBe("ok");
    expect(await homeOf(l.id)).toBe(a);
    expect((await intakeOf(storeId, a)).fresh?.answers?.held).toBe(true);
  });

  it("\"Não é esta pessoa\": o link para, e quem toca de novo não escreve na ficha errada", async () => {
    const id = await named("Eva Lima", "18994444001");
    const o = await stranger("Eva", "18994444001");
    const l = await fill(o);
    expect(await homeOf(l.id)).toBe(id);
    await linkOrder(storeId, o.o, null);
    expect(await peekIntake(l.id, l.token)).toBeNull();
    const m = await fill(o);
    expect((await submitIntake(m.id, m.token, answers(), ip())).state).toBe("ok");
    const untouched = async () => {
      expect((await intakeOf(storeId, id)).fresh).toBeNull();
      expect((await applyIntake(id, m.id)).ok).toBe(false);
      expect((await data(id)).birth).toBeNull();
    };
    await untouched();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.o } })).clientId).toBeNull();
    // no arquivo baixado elas aparecem, dizendo que podem ser de outra pessoa
    let file = "";
    for await (const part of clientsExport({ id: storeId, state: "SP", proName: null, councilId: null })) file += part;
    expect(file).toContain("Respostas à espera de ficha");
    // a ficha certa recebe, e se também não era, deixam de aparecer nela
    const right = await named("Eva Prado", "18994444002");
    await linkOrder(storeId, o.o, right);
    expect((await applyIntake(right, m.id)).ok).toBe(true);
    expect((await data(right)).birth).toBe("1990-05-10");
    await untouched();
  });

  it("gera o link só para quem é dono do pedido", async () => {
    const id = await person();
    const { o, code } = await coded(id);
    expect(await fillMyIntake(o, null)).toMatchObject({ ok: false });
    expect(await fillMyIntake(o, "outro-codigo")).toMatchObject({ ok: false });
    expect(await db.clientIntake.count({ where: { clientId: id } })).toBe(0);
    const r = await fillMyIntake(o, code);
    if (!r.ok) throw new Error(r.message);
    const url = new URL(r.path, "https://x.test");
    expect(await peekIntake(url.pathname.split("/")[2], url.searchParams.get("t")!)).toMatchObject({ pro: "Lia Exemplo" });
  });

  it("ficha que já existia: as respostas esperam ela, e o link que ela mandou continua valendo", async () => {
    const id = await person({ birth: "1980-02-02", sex: "F" });
    const hers = await make(id, new Date());
    const l = await fill(await coded(id));
    expect(await peekIntake(hers.id, hers.token)).not.toBeNull();
    // o cartão dela fala do link dela, e não do que o cliente abriu
    expect((await intakeOf(storeId, id)).link?.id).toBe(hers.id);
    expect(await submitIntake(l.id, l.token, answers({ birth: "1980-02-02", allergies: "Não", medicines: "Não" }), ip())).toEqual({ state: "ok" });
    expect(await data(id)).toMatchObject({ goal: "", about: { allergies: "", medicines: "" } });
    expect((await intakeOf(storeId, id)).fresh).toMatchObject({ seen: false, answers: { held: true, about: { allergies: "Não" } } });
    expect((await submitIntake(hers.id, hers.token, answers({ birth: "1980-02-02" }), ip())).state).toBe("ok");
    expect((await data(id)).about.allergies).toBe("Leite");
  });

  it("tocar de novo troca só o link do próprio pedido", async () => {
    const id = await person();
    const o = await coded(id);
    const a = await fill(o);
    const b = await fill(o);
    expect(await peekIntake(a.id, a.token)).toBeNull();
    expect(await peekIntake(b.id, b.token)).not.toBeNull();
    expect((await intakeOf(storeId, id)).link).toBeNull();
    // a consulta não é mais desta ficha: o link do pedido para
    await db.order.update({ where: { id: o.o }, data: { clientId: null } });
    expect(await peekIntake(b.id, b.token)).toBeNull();
  });

  it("ficha que nasceu deste pedido e ninguém mexeu: entra direto; mexida, ou de outro pedido, espera", async () => {
    const born = async (phone: string) => {
      const o = await coded(null, { customerName: "Nina Rocha", customerPhone: phone });
      return { ...o, id: (await autoLinkOrder(o.o))! };
    };
    const a = await born("18993330001");
    const l = await fill(a);
    expect(await submitIntake(l.id, l.token, answers(), ip())).toEqual({ state: "ok" });
    expect(await data(a.id)).toMatchObject({ birth: "1990-05-10", about: { allergies: "Leite" } });
    expect((await intakeOf(storeId, a.id)).fresh?.answers?.held).toBeUndefined();

    const b = await born("18993330002");
    await saveClient(storeId, { name: "Nina Rocha", phone: "18993330002", data: clientDataSchema.parse({}) }, b.id);
    const m = await fill(b);
    await submitIntake(m.id, m.token, answers(), ip());
    expect((await data(b.id)).about.allergies).toBe("");

    const c = await born("18993330003");
    const n = await fill(await coded(c.id));
    await submitIntake(n.id, n.token, answers(), ip());
    expect((await data(c.id)).about.allergies).toBe("");
  });

  it("quem trabalha na loja não preenche pelo paciente; a dona no próprio pedido, sim", async () => {
    const id = await person();
    const { o, code } = await coded(id);
    viewer.user = { id: ownerId };
    try {
      expect(await fillMyIntake(o, code)).toEqual({ ok: false, message: "Não dá mais para preencher por aqui." });
      expect(await db.clientIntake.count({ where: { clientId: id } })).toBe(0);
      expect((await fillMyIntake(await order(id, { userId: ownerId }), null)).ok).toBe(true);
    } finally {
      viewer.user = null;
    }
  });

  it("a hora da consulta passou: não convida mais", async () => {
    const id = await person();
    const at = (slot: string) => order(id, { preferredSlot: slot });
    const nine = await at("2027-03-04|09:00");
    expect(await orderIntake(nine, new Date("2027-03-04T11:30:00Z"))).not.toBeNull();
    expect(await orderIntake(nine, new Date("2027-03-04T12:01:00Z"))).toBeNull();
    expect(await orderIntake(nine, new Date("2027-03-08T12:00:00Z"))).toBeNull();
  });
});
