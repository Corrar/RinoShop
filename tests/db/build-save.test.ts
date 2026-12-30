/** "Vem mais de um" do cadastro ao banco: o servidor confere, limpa quando não vale, e o grupo da loja não entra duas vezes no item. */
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/public-cache")>()), revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", async (orig) => ({ ...(await orig<typeof import("@/lib/stock-alert")>()), alertBackInStockLater: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: null, maxCoupons: null }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/painel",
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { saveProduct } from "@/app/painel/produtos/actions";
import { setGroupItems } from "@/app/painel/produtos/adicionais/actions";
import { withPicks } from "@/app/painel/produtos/combo-picks";
import ProdutosPage from "@/app/painel/produtos/page";
import { chargeWire, emptyCharge, type ChargeForm } from "@/components/painel/charge/form";
import { addonBoard, createAddonGroup } from "@/lib/addons-server";
import { parseOptionGroups, type OptionGroup } from "@/lib/cart";
import { listComboChoices } from "@/lib/combo-server";
import { openedMark } from "@/lib/opened-mark";

let storeId = "";
let ownerId = "";
const sabor: OptionGroup = { id: "g1", name: "Sabor", min: 1, max: 1, choices: [{ id: "a", name: "Morango", price: 0 }, { id: "b", name: "Banana", price: 0 }] };
const B2 = { units: 2, name: "Açaí" };

function send(fields: Record<string, string> = {}, { options = [sabor], mode = "fixed" as ChargeForm["mode"] } = {}) {
  const f = emptyCharge("sweets", mode);
  f.fixed.price = "25,00";
  f.measure.price = "60,00";
  f.qty.packs.forEach((p) => (p.price = "75,00"));
  const fd = new FormData();
  const base = { name: "Combo 2 açaís", description: "", imageUrl: "", section: "Açaí", tags: "", available: "on", availableBefore: "1", options: JSON.stringify(options), charge: JSON.stringify(chargeWire(f, "sweets")) };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}
async function save(fd: FormData): Promise<{ to?: string; message?: string }> {
  try {
    return (await saveProduct(null, fd)) as { message?: string };
  } catch (e) {
    const to = (e as { to?: string }).to;
    if (to) return { to };
    throw e;
  }
}
const make = async (data: Partial<Prisma.ProductUncheckedCreateInput> = {}) => (await db.product.create({ data: { storeId, name: "Combo 2 açaís", description: "", price: 2500, section: "Açaí", options: [sabor] as never, ...data } })).id;
const row = (id: string) => db.product.findUniqueOrThrow({ where: { id } });
const last = () => db.product.findFirstOrThrow({ where: { storeId }, orderBy: { createdAt: "desc" } });
const built = JSON.stringify(B2);

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "acai-e-doces" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Monta Vitest", email: `monta-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `monta-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Monta Vitest", offersServices: false } })).id;
  me = { store: { ...(await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })), status: "ACTIVE" } };
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.addonGroup.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  if (storeId) await db.store.delete({ where: { id: storeId } }).catch(() => {});
  if (ownerId) await db.user.delete({ where: { id: ownerId } }).catch(() => {});
  await db.$disconnect();
});

describe("salvar", () => {
  it("grava limpo, muda e desliga", async () => {
    expect((await save(send({ build: JSON.stringify({ units: 2, name: "  Açaí ", lixo: 1 }) }))).to).toBeTruthy();
    const p = await last();
    expect(p).toMatchObject({ price: 2500, build: B2 });
    await save(send({ id: p.id, build: JSON.stringify({ units: 3, name: "" }) }));
    expect((await row(p.id)).build).toEqual({ units: 3, name: "" });
    await save(send({ id: p.id, build: "" }));
    expect((await row(p.id)).build).toBeNull();
  });
  it("recusa o que não dá para ler e o item em que não vale, sem gravar nada", async () => {
    const id = await make();
    for (const bad of ['{"units":9,"name":"x"}', "[2]", "oi"]) expect((await save(send({ id, build: bad, name: "Outro nome" }))).message).toContain("quantos vêm");
    expect((await save(send({ id, build: built }, { mode: "measure" }))).message).toContain("quantidade");
    expect((await save(send({ id, build: built }, { mode: "qty" }))).message).toContain("quantidade");
    expect((await save(send({ id, build: built }, { mode: "quote" }))).message).toContain("orçamento");
    expect((await save(send({ id, build: built }, { options: [] }))).message).toContain("Opções e adicionais");
    expect((await save(send({ id, build: built, requiresPrescription: "on" }))).message).toContain("receita");
    expect(await row(id)).toMatchObject({ name: "Combo 2 açaís", build: null });
  });
  it("combo ligado: recusa junto e limpa quando a tela manda sem", async () => {
    const part = await make({ name: "Açaí 300 ml" });
    const id = await make({ build: B2 });
    const combo = { id, comboShown: "1", comboOn: "on", comboItems: JSON.stringify([{ productId: part, qty: 2 }]) };
    expect((await save(send({ ...combo, build: built }))).message).toContain("combo");
    expect((await save(send({ ...combo, build: "" }))).to).toBeTruthy();
    expect((await row(id)).build).toBeNull();
  });
  it("tela antiga (sem o campo): mantém enquanto vale e limpa ao trocar o jeito de cobrar", async () => {
    const id = await make({ build: B2 });
    await save(send({ id }));
    expect((await row(id)).build).toEqual(B2);
    await save(send({ id }, { mode: "measure" }));
    expect((await row(id)).build).toBeNull();
  });
  it("mudou em outro aparelho com a tela aberta: não passa por cima", async () => {
    const id = await make();
    const opened = openedMark("product", await row(id));
    await db.product.update({ where: { id }, data: { build: B2 } });
    expect((await save(send({ id, opened, build: "" }))).message).toContain("quantos vêm");
    expect((await row(id)).build).toEqual(B2);
    // igual ao que já está no banco não é conflito
    expect((await save(send({ id, opened, build: built }))).to).toBeTruthy();
  });
});

describe("lista e combo", () => {
  it("a lista diz quantos o cliente monta, e só quando vale", async () => {
    await make({ build: B2 });
    await make({ name: "Açaí no quilo", build: B2, measure: { unit: "kg", min: 1000, step: 500, weigh: false } });
    const html = renderToStaticMarkup(await (ProdutosPage as unknown as (p: object) => Promise<ReactElement>)({ params: Promise.resolve({}), searchParams: Promise.resolve({}) }));
    expect(html.match(/>Monta (?:<!-- -->)?2</g)).toHaveLength(1);
  });
  it("os produtos do combo dizem se o cliente escolhe algo neles", async () => {
    await make({ name: "Açaí 300 ml" });
    await make({ name: "Água", options: [] });
    const list = await withPicks(storeId, "food", await listComboChoices(storeId));
    expect(list.map((c) => [c.name, Boolean(c.picks)])).toEqual([["Açaí 300 ml", true], ["Água", false]]);
  });
});

describe("grupo da loja num item que já tem outro com o mesmo nome", () => {
  const input = (id: string, price = 0) => ({ name: id === "n" ? "Sabor" : "sabor", min: 1, max: 1, choices: [{ id: `${id}1`, name: "Morango", price }, { id: `${id}2`, name: "Uva", price }] });
  const options = async (id: string) => parseOptionGroups((await row(id)).options);

  it("o outro também é da loja: fica de fora, troca se a loja mandar, e o desfazer devolve", async () => {
    const id = await make({ options: [{ ...sabor, id: "m", name: "Frutas" }] as never });
    const old = (await createAddonGroup(storeId, input("v"), [id])).group;
    const now = (await createAddonGroup(storeId, input("n", 100))).group;
    expect(await setGroupItems(now.id, [id], [])).toMatchObject({ ok: true, message: expect.stringContaining("já tem outro “Sabor”") });
    expect((await options(id)).map((g) => g.lib)).toEqual([undefined, old.id]);
    const r = await setGroupItems(now.id, [id], [], { swap: [id] });
    if (!r.ok) throw new Error(r.message);
    expect(await options(id)).toMatchObject([{ id: "m" }, { lib: now.id, choices: [{ id: "n1", was: "v1" }, { id: "n2", was: "v2" }] }]);
    // o preço do grupo antigo mudou nesse meio-tempo: volta com o de agora, não com o que a tela guardou
    await db.addonGroup.update({ where: { id: old.id }, data: { choices: [{ id: "v1", name: "Morango", price: 700 }] } });
    expect((await setGroupItems(now.id, [], [id], { places: r.places })).ok).toBe(true);
    expect(await options(id)).toMatchObject([{ id: "m" }, { lib: old.id, choices: [{ id: "v1", price: 700 }] }]);
  });
  it("a pergunta do preço por sabor não é trocada: o grupo não entra, e a página já avisa", async () => {
    const id = await make({ options: [{ ...sabor, role: "flavor" }] as never });
    const g = (await createAddonGroup(storeId, input("n"))).group;
    expect((await addonBoard(storeId)).products[0].priced).toEqual(["Sabor"]);
    await setGroupItems(g.id, [id], [], { swap: [id] });
    expect(await options(id)).toHaveLength(1);
  });
  it("quem já usa o grupo continua igual ao repetir o envio", async () => {
    const id = await make({ options: [] });
    const g = (await createAddonGroup(storeId, input("n"), [id])).group;
    const r = await setGroupItems(g.id, [id], []);
    expect(r.ok && r.message).toBe("“Sabor” vale em 1 item.");
  });
});
