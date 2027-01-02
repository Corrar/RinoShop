/** Área Clientes: a lista que nasce dos pedidos, a ficha curta cifrada, quem é para chamar e a parede entre ela e as fichas de pacientes. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/calendar-grid";
import { clientsExport } from "@/lib/clients/export";
import { toReturn } from "@/lib/clients/queue";
import { addCustomer, editCustomer, getCustomer, lightToCall, listCustomers, removeCard, saveCard, setCustomerCalled, setCustomerReturn } from "@/lib/clients/light";
import { openJson } from "@/lib/clients/secret";
import { getClient, listClients, removeEmptyClient, saveClient, setArchived, setCalled, setReturnOn } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { linkOrder } from "@/lib/visits";

let me = { id: "" };
class Redirect extends Error {}
class NotFound extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  notFound: () => {
    throw new NotFound("404");
  },
}));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => me,
  requireMerchant: async () => {
    const store = await db.store.findFirst({ where: { ownerId: me.id, deletedAt: null }, include: { category: true } });
    if (!store) throw new Redirect("/cadastro/empresa");
    return { user: me, store };
  },
}));
const actions = await import("@/app/painel/clientes/actions");
const { default: ListPage } = await import("@/app/painel/clientes/page");
const { default: PersonPage } = await import("@/app/painel/clientes/[id]/page");
const { keptClients } = await import("@/lib/clients/gate");

const TAG = `cli-leve-${randomUUID().slice(0, 8)}`;
let owner = "";
let other = "";
let storeId = "";
let otherId = "";
let phones = 10000;
const newPhone = () => `1899${String(++phones).padStart(7, "0")}`;
const today = slotDay(new Date(), 0);
const ago = (n: number) => new Date(Date.now() - n * 86_400_000);

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const run = async <T>(p: Promise<T>): Promise<T | string> =>
  p.catch((e: unknown) => {
    if (e instanceof Redirect || e instanceof NotFound) return e.message;
    throw e;
  });
const order = async (phone: string, over: object = {}, store = storeId) =>
  (await db.order.create({ data: { storeId: store, items: [{ name: "Corte degradê", qty: 1 }], itemCount: 1, subtotal: 0, total: 0, customerName: "Caio Reis", customerPhone: phone, channel: "APP", status: "COMPLETED", createdAt: ago(20), completedAt: ago(20), ...over }, select: { id: true } })).id;
const ok = (r: { ok: boolean; id?: string }) => {
  expect(r).toMatchObject({ ok: true });
  return r.id!;
};
const html = async (p: Promise<React.ReactElement>) => renderToStaticMarkup(await p);
const list = (filtro?: string) => html(ListPage({ params: Promise.resolve({}), searchParams: Promise.resolve(filtro ? { filtro } : {}) } as never));
const person = (id: string) => html(PersonPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as never));

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  // a categoria decide o ramo: usa a de beleza, criando se o banco ainda não tiver
  const categoryId = (await db.category.upsert({ where: { slug: "beleza" }, update: {}, create: { slug: "beleza", name: "Beleza", icon: "x" } })).id;
  const user = async (n: string) => (await db.user.create({ data: { name: n, email: `${TAG}-${n}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  owner = await user("a");
  other = await user("b");
  const store = async (slug: string, ownerId: string) => (await db.store.create({ data: { slug, name: "Barbearia de Teste", description: "", address: "", ownerId, categoryId } })).id;
  storeId = await store(TAG, owner);
  otherId = await store(`${TAG}-2`, other);
});
beforeEach(async () => {
  me = { id: owner };
  const ids = { in: [storeId, otherId] };
  await db.order.deleteMany({ where: { storeId: ids } });
  await db.storeClient.deleteMany({ where: { storeId: ids } });
  await db.storeEvent.deleteMany({ where: { storeId: ids } });
  await db.store.update({ where: { id: storeId }, data: { name: "Barbearia de Teste", trade: null, clientsTermsAt: null, extraCategoryId: null } });
});
afterAll(async () => {
  const ids = { in: [storeId, otherId] };
  await db.order.deleteMany({ where: { storeId: ids } });
  await db.store.deleteMany({ where: { id: ids } });
  await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
  vi.unstubAllEnvs();
});

describe("a lista", () => {
  it("nasce dos pedidos do último ano, sem criar ficha, e deixa fora cancelado, sem telefone e de outra loja", async () => {
    const a = newPhone();
    await order(a);
    const last = await order(a.replace(/^(\d{2})9/, "$1"), { createdAt: ago(5), completedAt: ago(5) });
    await order(newPhone(), { status: "CANCELLED" });
    await order("", { customerName: "Cliente removido" });
    await order(newPhone(), { createdAt: ago(400), completedAt: ago(400) });
    await order(newPhone(), {}, otherId);
    const rows = await listCustomers(storeId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: last, times: 2, last: slotDay(ago(5), 0) });
    expect(await db.storeClient.count({ where: { storeId } })).toBe(0);
  });
  it("o endereço de qualquer pedido da pessoa abre a página dela; o de outra loja, não", async () => {
    const phone = newPhone();
    const first = await order(phone);
    await order(phone);
    expect(await getCustomer(storeId, first, true)).toMatchObject({ times: 2, card: null, visits: [{ items: "Corte degradê" }, {}] });
    expect((await getCustomer(storeId, first, false))!.visits[0].items).toBe("");
    expect(await getCustomer(otherId, first, true)).toBeNull();
  });
  it("a linha diz há quanto tempo veio; busca só em lista comprida, e Para voltar só com alguém para chamar", async () => {
    const phone = newPhone();
    await order(phone);
    await order(phone);
    const few = await list();
    expect(few).toContain("Veio há 20 dias · 2 vezes");
    expect(few).toContain('aria-label="Novo cliente"');
    expect(few).not.toMatch(/type="search"|Para voltar/);
    ok(await addCustomer(storeId, "Bia Souto", newPhone()));
    for (let i = 0; i < 8; i++) await order(newPhone());
    expect(await list()).toContain('type="search"');
  });
  it("a página da pessoa: quanto já gastou (só o concluído, desde sempre), menos onde o serviço é segredo", async () => {
    const phone = newPhone();
    const id = await order(phone, { total: 4000 });
    await order(phone, { total: 3500, createdAt: ago(500), completedAt: ago(500) });
    await order(phone, { total: 9900, status: "ACCEPTED", completedAt: null });
    await order(phone, { total: 7700, status: "CANCELLED" });
    await order(newPhone(), { total: 100 });
    expect(await getCustomer(storeId, id, true)).toMatchObject({ spent: 7500 });
    expect((await getCustomer(storeId, id, false))!.spent).toBeNull();
    expect((await person(id)).replace(/\s/g, " ")).toMatch(/há 20 dias[\s\S]*Já gastou[\s\S]*R\$ 75,00/);
  });
  it("as anotações ficam recolhidas, com o que já foi escrito à vista", async () => {
    const id = await order(newPhone());
    ok(await saveCard(storeId, id, { fields: {}, note: "gosta de café" }));
    const page = await person(id);
    expect(page).toMatch(/<details[^>]*>\s*<summary[\s\S]*Anotações[\s\S]*gosta de café[\s\S]*<\/summary>/);
  });
});

describe("a ficha curta", () => {
  it("nasce na primeira anotação, uma por pessoa, cifrada, e guarda os campos de outra profissão", async () => {
    const phone = newPhone();
    const a = await order(phone);
    const b = await order(phone);
    const [x, y] = await Promise.all([saveCard(storeId, a, { fields: { cut: "degradê baixo" }, note: "gosta de café" }), setCustomerReturn(storeId, b, addDays(today, 15), today)]);
    expect(ok(x)).toBe(ok(y));
    const row = await db.storeClient.findFirstOrThrow({ where: { storeId } });
    expect(row).toMatchObject({ light: true, phone, returnOn: addDays(today, 15) });
    expect(row.data).not.toMatch(/degrad|caf/);
    // a cifra de uma área não abre como a da outra
    expect(openJson("client", storeId, row.id, row.data, clientDataSchema)).toBeNull();
    ok(await saveCard(storeId, row.id, { fields: { color: "castanho", cut: "degradê baixo" }, note: "" }));
    ok(await saveCard(storeId, row.id, { fields: { cut: "" }, note: "" }));
    expect((await getCustomer(storeId, a, true))!.card).toEqual({ broken: false, fields: { color: "castanho" }, note: "" });
    expect(await listCustomers(storeId)).toHaveLength(1);
  });
  it("outra loja não grava, não chama e não apaga", async () => {
    const id = ok(await setCustomerReturn(storeId, await order(newPhone()), addDays(today, 15), today));
    expect(await saveCard(otherId, id, { fields: {}, note: "x" })).toMatchObject({ ok: false });
    expect(await setCustomerCalled(otherId, id, today)).toBe(false);
    expect(await removeCard(otherId, id)).toBe(false);
    expect(await db.storeClient.count({ where: { storeId } })).toBe(1);
  });
  it("cadastrar à mão não repete quem já está na lista", async () => {
    const phone = newPhone();
    const o = await order(phone);
    expect(await addCustomer(storeId, "Outro nome", phone)).toEqual({ ok: true, id: o, known: true });
    const hand = newPhone();
    const id = ok(await addCustomer(storeId, "Bia Souto", hand));
    expect(await addCustomer(storeId, "Bia", hand.replace(/^(\d{2})9/, "$1"))).toEqual({ ok: true, id, known: true });
    expect((await listCustomers(storeId)).map((c) => c.name).sort()).toEqual(["Bia Souto", "Caio Reis"]);
  });
  it("apagada, a pessoa com pedido continua na lista", async () => {
    const o = await order(newPhone());
    const id = ok(await saveCard(storeId, o, { fields: {}, note: "x" }));
    expect(await removeCard(storeId, id)).toBe(true);
    expect(await listCustomers(storeId)).toMatchObject([{ id: o }]);
  });
});

describe("corrigir nome e WhatsApp", () => {
  it("quem só existia pelo pedido ganha ficha, o pedido não muda, e ninguém aparece duas vezes", async () => {
    const [old, next] = [newPhone(), newPhone()];
    const o = await order(old);
    const id = ok(await editCustomer(storeId, o, "Caio Reis Filho", next));
    expect(await listCustomers(storeId)).toMatchObject([{ id, name: "Caio Reis Filho", phone: next, times: 1 }]);
    expect(await db.order.findUniqueOrThrow({ where: { id: o } })).toMatchObject({ customerName: "Caio Reis", customerPhone: old, clientId: null });
    // o endereço do pedido antigo leva à mesma ficha, com o atendimento
    expect(await getCustomer(storeId, o, true)).toMatchObject({ id, phone: next, times: 1, visits: [{}] });
    // anotar depois não esquece o número antigo, e cadastrar com ele não cria outra
    ok(await saveCard(storeId, id, { fields: {}, note: "x" }));
    expect(await addCustomer(storeId, "Caio", old)).toEqual({ ok: true, id, known: true });
    await order(next);
    expect(await listCustomers(storeId)).toMatchObject([{ id, times: 2 }]);
    // o número antigo não fica legível no banco
    expect(JSON.stringify(await db.storeClient.findUniqueOrThrow({ where: { id } }))).not.toContain(old.slice(-8));
    ok(await editCustomer(storeId, id, "Caio", old));
    expect(await listCustomers(storeId)).toMatchObject([{ id, name: "Caio", phone: old, times: 2 }]);
  });
  it("número de outra ficha, de agora ou antigo: recusa sem criar nem juntar nada", async () => {
    const [a, b, c] = [newPhone(), newPhone(), newPhone()];
    ok(await editCustomer(storeId, await order(a), "Bia Souto", b));
    const o = await order(c, { customerName: "Nina Rocha" });
    for (const taken of [a, b, b.replace(/^(\d{2})9/, "$1")]) expect(await editCustomer(storeId, o, "Nina", taken), taken).toEqual({ ok: false, error: "Este número já é de outra ficha." });
    expect(await db.storeClient.count({ where: { storeId } })).toBe(1);
    expect(await listCustomers(storeId)).toHaveLength(2);
    // em outra loja o mesmo número não atrapalha
    ok(await editCustomer(otherId, await order(newPhone(), {}, otherId), "Bia", b));
  });
  it("número digitado errado, sem pedido nenhum, é esquecido", async () => {
    const [wrong, right] = [newPhone(), newPhone()];
    const id = ok(await addCustomer(storeId, "Bia Souto", wrong));
    ok(await editCustomer(storeId, id, "Bia Souto", right));
    const other = await order(wrong, { customerName: "Otto Vilela" });
    expect((await listCustomers(storeId)).map((c) => c.id).sort()).toEqual([id, other].sort());
  });
  it("outra loja e ficha de paciente, não", async () => {
    const id = ok(await addCustomer(storeId, "Bia", newPhone()));
    expect(await editCustomer(otherId, id, "X", newPhone())).toMatchObject({ ok: false });
    const sheet = ok(await saveClient(storeId, { name: "Paciente Ana", phone: "", data: clientDataSchema.parse({}) }));
    expect(await editCustomer(storeId, sheet, "X", newPhone())).toMatchObject({ ok: false });
  });
  it("pela tela: pede a confirmação uma vez, nome e WhatsApp são obrigatórios", async () => {
    const id = await order(newPhone());
    expect(await person(id)).toContain("Editar");
    const phone = newPhone();
    expect(await actions.editPerson(null, fd({ id, name: "", phone }))).toMatchObject({ ok: false, errors: { name: [expect.any(String)] } });
    expect(await actions.editPerson(null, fd({ id, name: "Caio", phone }))).toMatchObject({ ok: false, errors: { terms: [expect.any(String)] } });
    expect(await actions.editPerson(null, fd({ id, name: "Caio", phone, terms: "on" }))).toMatchObject({ ok: true });
    expect(await listCustomers(storeId)).toMatchObject([{ name: "Caio", phone }]);
  });
});

describe("para voltar", () => {
  it("conta quem passou da data, e o chamado sai por 7 dias", async () => {
    expect(await lightToCall(storeId, today)).toEqual({ count: 0 });
    const phone = newPhone();
    const id = ok(await setCustomerReturn(storeId, await order(phone), addDays(today, 15), today));
    expect(await lightToCall(storeId, today)).toEqual({ count: 0 });
    await db.storeClient.update({ where: { id }, data: { returnOn: today, lastSeenOn: addDays(today, -15) } });
    expect(await lightToCall(storeId, today)).toEqual({ count: 1 });
    expect(await list("voltar")).toContain("wa.me/55");
    expect(await setCustomerCalled(storeId, id, today)).toBe(true);
    expect(await lightToCall(storeId, today)).toEqual({ count: 0 });
    await db.storeClient.update({ where: { id }, data: { calledOn: null } });
    await order(phone, { status: "NEW", completedAt: null, createdAt: new Date(), preferredSlot: `${addDays(today, 2)}|MORNING` });
    expect(await lightToCall(storeId, today)).toEqual({ count: 0 });
  });
});

describe("pela tela", () => {
  it("a primeira anotação pede a confirmação, uma vez só, sem ligar a área de pacientes", async () => {
    const id = await order(newPhone());
    expect(await person(id)).toContain("Só anoto o que o cliente autorizou");
    expect(await actions.saveCustomer(null, fd({ id, f_cut: "degradê" }))).toMatchObject({ ok: false, errors: { terms: [expect.any(String)] } });
    expect(await db.storeClient.count({ where: { storeId } })).toBe(0);
    expect(await actions.saveCustomer(null, fd({ id, f_cut: "degradê", terms: "on" }))).toMatchObject({ ok: true });
    expect(await actions.saveCustomer(null, fd({ id, f_cut: "navalhado" }))).toMatchObject({ ok: true });
    const page = await person(id);
    expect(page).toContain("navalhado");
    expect(page).not.toContain("Só anoto o que");
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).clientsTermsAt).toBeNull();
  });
  it("volta: só dia de verdade, de amanhã em diante", async () => {
    const id = await order(newPhone());
    for (const d of [today, "2027-02-31", "x", 3, addDays(today, 900)]) expect(await actions.setReturn(id, d), String(d)).toMatchObject({ ok: false });
    expect(await actions.setReturn(id, addDays(today, 20))).toEqual({ ok: true });
    const card = await db.storeClient.findFirstOrThrow({ where: { storeId } });
    expect(await actions.setReturn(card.id, null)).toEqual({ ok: true });
    expect(await actions.calledCustomer(card.id)).toMatchObject({ ok: false });
    expect(await run(actions.removeCustomer(card.id))).toBe("/painel/clientes");
  });
  it("saúde: nem campo, nem observação, nem o nome do serviço, também se a ação for chamada direto", async () => {
    const health = await db.category.upsert({ where: { slug: "saude" }, update: {}, create: { slug: "saude", name: "Saúde", icon: "x" } });
    // só pela segunda categoria: a porta precisa olhar as duas
    await db.store.update({ where: { id: storeId }, data: { extraCategoryId: health.id } });
    const id = await order(newPhone());
    const page = await person(id);
    expect(page).toContain("Volta em");
    // a palavra segue o ramo principal da loja
    expect(await list()).toContain(">Clientes</h1>");
    await db.store.update({ where: { id: storeId }, data: { trade: "psico" } });
    expect(await list()).toMatch(/>Pacientes<\/h1>[\s\S]*Novo paciente/);
    expect(await person(id)).toContain("Pacientes</a>");
    expect(page).not.toMatch(/Corte degradê|Anotações|Já gastou|<textarea/);
    expect(await list()).not.toContain("Corte degradê");
    expect(await actions.saveCustomer(null, fd({ id, note: "x", terms: "on" }))).toMatchObject({ ok: false });
    expect(await db.storeClient.count({ where: { storeId } })).toBe(0);
  });
  it("sem o cofre a lista abre, e a ficha avisa que não está disponível", async () => {
    const id = await order(newPhone());
    vi.stubEnv("COURIER_SECRET", "");
    try {
      const all = await list();
      expect(all).toContain("Caio Reis");
      expect(all).not.toContain("/painel/clientes/novo");
      expect(await person(id)).toContain("Não disponível agora");
      expect(await actions.setReturn(id, addDays(today, 20))).toMatchObject({ ok: false });
      expect(await actions.newCustomer(null, fd({ name: "Bia", phone: newPhone(), terms: "on" }))).toMatchObject({ ok: false });
    } finally {
      vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
    }
  });
  it("quem usa fichas de pacientes não entra, e endereço de outra loja dá 404", async () => {
    const foreign = await order(newPhone(), {}, otherId);
    expect(await run(person(foreign))).toBe("404");
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    expect(await run(list())).toBe("/painel");
    expect(await run(actions.setReturn(foreign, null))).toBe("/painel");
    // com ficha curta guardada de antes, a dona ainda lê e apaga o que escreveu
    ok(await saveCard(storeId, await order(newPhone()), { fields: {}, note: "antiga" }));
    expect(await list()).toContain("Caio Reis");
  });
});

describe("a parede entre as duas áreas", () => {
  it("nada da área de pacientes enxerga a ficha curta, nem o contrário", async () => {
    const phone = newPhone();
    const o = await order(phone);
    const light = ok(await saveCard(storeId, o, { fields: {}, note: "segredo" }));
    const r = await saveClient(storeId, { name: "Paciente Ana", phone: newPhone(), data: clientDataSchema.parse({}) });
    const sheet = ok(r);
    const late = { returnOn: addDays(today, -3), lastSeenOn: addDays(today, -10) };
    await db.storeClient.updateMany({ where: { storeId }, data: late });

    // pacientes não veem a curta
    expect((await listClients(storeId)).map((c) => c.id)).toEqual([sheet]);
    expect((await toReturn(storeId, today, new Date())).map((c) => c.id)).toEqual([sheet]);
    expect(await getClient(storeId, light)).toBeNull();
    expect(await saveClient(storeId, { name: "X", phone: "", data: clientDataSchema.parse({}) }, light)).toMatchObject({ ok: false });
    expect(await setArchived(storeId, light, true)).toBe(false);
    expect(await setReturnOn(storeId, light, null)).toBe(false);
    expect(await setCalled(storeId, light, today)).toBe(false);
    expect(await removeEmptyClient(storeId, light)).toBe(false);
    expect((await linkOrder(storeId, o, light, false)).ok).toBe(false);
    let copy = "";
    for await (const part of clientsExport({ id: storeId, state: null, proName: null, councilId: null })) copy += part;
    expect(copy).toContain("Paciente Ana");
    expect(copy).not.toMatch(/Caio Reis|segredo/);

    // clientes não veem a de paciente
    expect((await listCustomers(storeId)).map((c) => c.id)).toEqual([light]);
    expect(await lightToCall(storeId, today)).toEqual({ count: 1 });
    expect(await getCustomer(storeId, sheet, true)).toBeNull();
    expect(await saveCard(storeId, sheet, { fields: {}, note: "x" })).toMatchObject({ ok: false });
    expect(await setCustomerReturn(storeId, sheet, addDays(today, 15), today)).toMatchObject({ ok: false });
    expect(await setCustomerCalled(storeId, sheet, today)).toBe(false);
    expect(await removeCard(storeId, sheet)).toBe(false);
    expect(await db.storeClient.count({ where: { storeId } })).toBe(2);
  });
  it("loja só com fichas curtas não tem fichas de pacientes guardadas para baixar", async () => {
    ok(await addCustomer(otherId, "Bia Souto", newPhone()));
    await db.store.update({ where: { id: otherId }, data: { deletedAt: new Date() } });
    try {
      expect(await keptClients(other)).toBeNull();
    } finally {
      await db.store.update({ where: { id: otherId }, data: { deletedAt: null } });
    }
  });
});
