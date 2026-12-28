/** Cardápio por foto com adicionais e produtos que viram adicionais: tudo numa gravação, sem duplicar, só na própria loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type Store = { id: string; slug: string };
let store: Store, other: Store, as: Store;
let me: { id: string; role: string };
let max: number | null = null;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/stock-alert", async (orig) => ({ ...(await orig<typeof import("@/lib/stock-alert")>()), alertBackInStockLater: () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: () => undefined }));
vi.mock("@/lib/billing", async (orig) => ({ ...(await orig<typeof import("@/lib/billing")>()), getStoreLimits: async () => ({ maxProducts: max }) }));
vi.mock("@/lib/auth", () => ({
  hashPassword: async () => "x",
  getCurrentUser: async () => me,
  requireMerchant: async () => ({ user: me, store: await db.store.findUniqueOrThrow({ where: { id: as.id }, include: { category: true } }) }),
}));

const { importPhotoProducts } = await import("@/app/painel/produtos/actions");
const { transformProducts, undoTransform } = await import("@/app/painel/produtos/adicionais/convert-actions");
const { storeConvert } = await import("@/lib/addon-import-server");
const { convertInput, receivers, startStep } = await import("@/lib/addon-convert");
const { createAddonGroup, listAddonGroups, saveAddonChoice, setAddonItems, setAddonOff } = await import("@/lib/addons-server");
const { parseOptionGroups } = await import("@/lib/cart");
const { cleanPhotoReading } = await import("@/lib/product-photo/rows");
const { photoAddons } = await import("@/lib/product-photo/client");

const TAG = `fotoadic-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const stores: string[] = [];
const makeStore = async (): Promise<Store> => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
  users.push(u.id);
  me ??= u;
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const s = await db.store.create({ data: { slug: `${TAG}-${stores.length}`, ownerId: u.id, categoryId: category.id, name: "Loja Teste" }, select: { id: true, slug: true } });
  stores.push(s.id);
  return s;
};
const make = (name: string, section: string, price: number, over: object = {}) => db.product.create({ data: { storeId: store.id, name, section, price, ...over }, select: { id: true } }).then((p) => p.id);
/** o id desempata: dois produtos podem ser criados no mesmo milissegundo */
const names = async (s = store) => (await db.product.findMany({ where: { storeId: s.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] })).map((p) => p.name);
const optionsOf = async (name: string) => parseOptionGroups((await db.product.findFirstOrThrow({ where: { storeId: store.id, name } })).options);
const groupsOf = async (name: string) => (await optionsOf(name)).map((g) => `${g.name}: ${g.choices.map((c) => `${c.name} ${c.price}`).join(", ")}`);

const item = (name: string, price: string, section: string, groups: string[] = []) => ({ name, price, priceType: "FIXED", description: "", section, groups, unsure: false });
const group = (id: string, name: string, text: string, min = 0, top = 0) => ({ id, name, min, max: top, unsure: false, choices: text.split(", ").map((x) => ({ name: x.split(" = ")[0], price: x.split(" = ")[1] })) });
const menu = (bacon = "4,00") =>
  cleanPhotoReading([
    {
      groups: [group("a", "Carnes", `Bacon = ${bacon}, Ovo = 2,50, Calabresa = 3,00`), group("b", "Verduras", "Milho = 1,50"), group("c", "Carnes", "Bacon = 5,00, Ovo = 3,00, Calabresa = 3,50"), group("d", "Sabor", "Laranja = 0, Uva = 0", 1, 1)],
      raw: [item("Lanche assado", "30,00", "Assados", ["a", "b"]), item("Lanche na chapa", "26,00", "Na chapa", ["a", "b"]), item("Monte o seu lanche", "20,00", "Monte o seu", ["c"]), item("Suco natural 500 ml", "10,00", "Sucos", ["d"]), item("Água", "4,00", "Bebidas")],
    },
  ]);
const save = (m = menu(), answers: Parameters<typeof photoAddons>[1] = {}, extra: Parameters<typeof photoAddons>[2] = {}) => importPhotoProducts(m.items, photoAddons(m.groups, answers, extra));

beforeAll(async () => {
  store = await makeStore();
  other = await makeStore();
});
beforeEach(async () => {
  as = store;
  max = null;
  await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: false, loyaltyRewardProductId: null } });
  await db.order.deleteMany({ where: { storeId: { in: stores } } });
  await db.product.deleteMany({ where: { storeId: { in: stores } } });
  await db.addonGroup.deleteMany({ where: { storeId: { in: stores } } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: stores } } });
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});

describe("salvar a lista da foto", () => {
  it("produtos, grupos e ligações numa gravação; nenhum adicional vira produto", async () => {
    const r = await save();
    expect(r).toMatchObject({ ok: true, created: 5, message: "Pronto: 5 itens novos e 4 grupos de adicionais." });
    expect(await names()).toEqual(["Lanche assado", "Lanche na chapa", "Monte o seu lanche", "Suco natural 500 ml", "Água"]);
    const abc = ["Carnes: Bacon 400, Ovo 250, Calabresa 300", "Verduras: Milho 150"];
    expect(await groupsOf("Lanche assado")).toEqual(abc);
    expect(await groupsOf("Lanche na chapa")).toEqual(abc);
    expect(await groupsOf("Monte o seu lanche")).toEqual(["Carnes: Bacon 500, Ovo 300, Calabresa 350"]);
    expect(await optionsOf("Suco natural 500 ml")).toMatchObject([{ name: "Sabor", min: 1, max: 1 }]);
    expect(await optionsOf("Água")).toEqual([]);
    expect((await listAddonGroups(store.id)).map((g) => [g.name, g.max, g.productIds.length])).toEqual([["Carnes", 20, 2], ["Verduras", 20, 2], ["Carnes", 20, 1], ["Sabor", 1, 1]]);
  });

  it("promoção, pessoas, medida, prazo e sob consulta entram no produto", async () => {
    const read = cleanPhotoReading([
      {
        raw: [
          { ...item("Bolo", "60", "Bolos"), promo: "50", serves: 10, leadDays: 3 },
          { ...item("Carne assada", "80", "Assados"), unit: "kg", minimum: "500 g", serves: 4 },
          { ...item("Buffet", "", "Festas"), priceType: "QUOTE", serves: 50 },
        ],
      },
    ]);
    expect(await save(read)).toMatchObject({ ok: true, created: 3 });
    const list = await db.product.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } });
    expect(list).toMatchObject([
      { price: 6000, promoPrice: 5000, serves: 10, leadTimeDays: 3, measure: null },
      { price: 8000, measure: { unit: "kg", min: 500, step: 500, weigh: true, serves: 4 }, serves: null, leadTimeDays: null },
      { price: 0, priceType: "QUOTE", promoPrice: null, serves: null, description: "Serve até 50 pessoas" },
    ]);
    // ler de novo como preço fechado não desfaz o preço por kg
    await save(cleanPhotoReading([{ raw: [item("Carne assada", "85", "Assados"), { ...item("Bolo", "70", "Bolos"), unit: "kg" }] }]));
    expect(await db.product.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" }, take: 2 })).toMatchObject([{ price: 6000, measure: null }, { price: 8000, measure: { unit: "kg" } }]);
  });

  it("importar de novo, e dois toques ao mesmo tempo, não duplicam nada", async () => {
    const both = await Promise.all([save(), save()]);
    expect(both.map((r) => r?.ok)).toEqual([true, true]);
    expect(await save()).toMatchObject({ ok: true, created: 0, updated: 5 });
    expect(await names()).toHaveLength(5);
    expect(await listAddonGroups(store.id)).toHaveLength(4);
    expect(await groupsOf("Lanche assado")).toHaveLength(2);
  });

  it("aba antiga, sem grupos, continua salvando só os produtos", async () => {
    expect(await importPhotoProducts(menu().items)).toEqual({ ok: true, created: 5, updated: 0, message: "Pronto: 5 itens novos." });
    expect(await listAddonGroups(store.id)).toEqual([]);
  });

  it("preço novo no mesmo grupo: pergunta e não grava nada; atualizar muda em todos os itens", async () => {
    await save();
    const m = menu("4,50");
    const ask = await save(m);
    expect(ask).toMatchObject({ ok: false, code: "ASK", ask: [{ key: "g0", name: "Carnes", items: 2, change: { prices: [{ name: "Bacon", from: 400, to: 450 }], added: [], stay: [] } }] });
    const q = ask!.ask![0];
    expect((await groupsOf("Lanche assado"))[0]).toContain("Bacon 400");
    const ids = (await optionsOf("Lanche assado"))[0].choices.map((c) => c.id);
    expect(await save(m, { g0: { into: q.id, rev: q.rev } })).toMatchObject({ ok: true });
    // a resposta se perdeu e a tela mandou de novo, com a versão antiga
    expect(await save(m, { g0: { into: q.id, rev: q.rev } })).toMatchObject({ ok: true });
    expect((await groupsOf("Lanche na chapa"))[0]).toBe("Carnes: Bacon 450, Ovo 250, Calabresa 300");
    expect((await optionsOf("Lanche assado"))[0].choices.map((c) => c.id)).toEqual(ids);
    expect(await groupsOf("Monte o seu lanche")).toEqual(["Carnes: Bacon 500, Ovo 300, Calabresa 350"]);
    expect(await listAddonGroups(store.id)).toHaveLength(4);
  });

  it("criar outro entra no lugar do antigo só nestes itens, e o segundo envio acha o que já criou", async () => {
    await save();
    const old = (await listAddonGroups(store.id))[0];
    const extra = await make("Pastel", "Pastéis", 1200);
    await setAddonItems(store.id, old.id, [extra], []);
    const m = menu("4,50");
    for (let i = 0; i < 2; i++) expect(await save(m, { g0: { into: "new" } })).toMatchObject({ ok: true });
    expect(await listAddonGroups(store.id)).toHaveLength(5);
    expect(await groupsOf("Lanche assado")).toEqual(["Carnes: Bacon 450, Ovo 250, Calabresa 300", "Verduras: Milho 150"]);
    expect((await groupsOf("Pastel"))[0]).toContain("Bacon 400");
  });

  it("mudou em outro aparelho depois da pergunta: recusa sem gravar", async () => {
    await save();
    const m = menu("4,50");
    const q = (await save(m))!.ask![0];
    await saveAddonChoice(store.id, q.id, { name: "Picanha", price: 900 });
    expect(await save(m, { g0: { into: q.id, rev: q.rev } })).toMatchObject({ ok: false, code: "CHANGED" });
    expect((await groupsOf("Lanche assado"))[0]).toContain("Bacon 400");
  });

  it("grupo obrigatório reaproveitado e todo esgotado: a importação pede confirmação antes de bloquear itens", async () => {
    const { group: g } = await createAddonGroup(store.id, { name: "Sabor", min: 1, max: 1, choices: [{ name: "Laranja", price: 0 }, { name: "Uva", price: 0 }] });
    for (const c of g.choices) await setAddonOff(store.id, g.id, c.id, true);
    expect(await save()).toMatchObject({ ok: false, code: "CONFIRM" });
    expect(await names()).toEqual([]);
    expect(await save(menu(), {}, { sure: true })).toMatchObject({ ok: true, created: 5 });
  });

  it("grupos que o item já tinha ficam; o só dele com o mesmo nome não some e a mensagem avisa", async () => {
    const own = { id: "meu", name: "Verduras", min: 0, max: 1, choices: [{ id: "x", name: "Rúcula", price: 100 }] };
    const bread = { id: "pao", name: "Pão", min: 1, max: 1, choices: [{ id: "f", name: "Francês", price: 0 }] };
    await make("Lanche assado", "Assados", 1000, { options: [bread, own] });
    const r = await save();
    expect(r).toMatchObject({ ok: true, created: 4, updated: 1 });
    expect(r!.message).toContain("“Verduras” não entrou em Lanche assado: já tem um grupo com esse nome.");
    expect((await optionsOf("Lanche assado")).map((g) => g.name)).toEqual(["Pão", "Verduras", "Carnes"]);
  });

  it("item com 8 grupos: o que não coube é dito", async () => {
    await make("Lanche assado", "Assados", 1000, { options: Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, min: 0, max: 1, choices: [{ id: `c${i}`, name: "A", price: 0 }] })) });
    const r = await save();
    expect(r!.message).toContain("“Carnes” não coube em Lanche assado");
    expect(await optionsOf("Lanche assado")).toHaveLength(8);
  });

  it("o plano conta só produtos; grupo que era só de quem ficou de fora não fica solto", async () => {
    max = 3;
    const r = await save();
    expect(r).toMatchObject({ ok: true, created: 3 });
    expect(r!.message).toContain("2 ficaram de fora");
    expect((await listAddonGroups(store.id)).map((g) => g.name)).toEqual(["Carnes", "Verduras", "Carnes"]);
  });

  it("passou do limite de grupos da loja: nada é gravado", async () => {
    for (let i = 0; i < 38; i++) await createAddonGroup(store.id, { name: `Grupo ${i}`, min: 0, max: 1, choices: [{ name: "A", price: 1 }] });
    expect(await save()).toMatchObject({ ok: false, message: expect.stringContaining("São até 40 grupos") });
    expect(await names()).toEqual([]);
    expect(await listAddonGroups(store.id)).toHaveLength(38);
  });

  it("grupo e itens de outra loja nunca são tocados", async () => {
    const theirs = (await createAddonGroup(other.id, { name: "Carnes", min: 0, max: 20, choices: [{ name: "Bacon", price: 1 }] })).group;
    const alien = (await db.product.create({ data: { storeId: other.id, name: "Bacon", section: "Adicionais", price: 400 } })).id;
    const m = menu();
    expect(await save(m, { g0: { into: theirs.id } })).toMatchObject({ ok: false, code: "CHANGED" });
    const sent = photoAddons(m.groups, {}, { remove: [alien] });
    sent.groups[0].items = [alien];
    expect(await importPhotoProducts(m.items, sent)).toMatchObject({ ok: true });
    expect(parseOptionGroups((await db.product.findUniqueOrThrow({ where: { id: alien } })).options)).toEqual([]);
    expect((await listAddonGroups(other.id))[0].choices).toMatchObject([{ price: 1 }]);
  });

  it("foto só com a lista de adicionais liga nos itens que a loja escolheu", async () => {
    const id = await make("Pastel", "Pastéis", 1200);
    const m = cleanPhotoReading([{ raw: [], groups: [group("a", "Molhos", "Alho = 2")] }]);
    const sent = photoAddons(m.groups);
    sent.groups[0].items = [id];
    expect(await importPhotoProducts([], sent)).toMatchObject({ ok: true, message: "Pronto: o grupo “Molhos” foi salvo." });
    expect(await groupsOf("Pastel")).toEqual(["Molhos: Alho 200"]);
  });

  it("tira só os produtos soltos marcados que a lista confirma; prêmio e combo ficam e o plano ganha a vaga", async () => {
    const bacon = await make("Adicional bacon", "Adicionais", 400);
    const egg = await make("Adicional ovo", "Adicionais", 250);
    const corn = await make("Adicional milho", "Adicionais", 150);
    const cal = await make("Adicional calabresa", "Adicionais", 300);
    const pie = await make("Torta", "Doces", 900);
    await make("Combo", "Combos", 3000, { comboItems: [{ productId: corn, qty: 2 }] });
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: egg } });
    max = 10;
    const r = await save(menu(), {}, { remove: [bacon, egg, corn, pie] });
    expect(r).toMatchObject({ ok: true, created: 5 });
    expect(r!.message).toContain("1 produto solto saiu da loja.");
    expect(r!.message).toContain("“Adicional ovo” ficou: é o prêmio do cartão fidelidade.");
    expect(r!.message).toContain("“Adicional milho” ficou: faz parte de um combo.");
    const left = await db.product.findMany({ where: { id: { in: [bacon, egg, corn, cal, pie] } } });
    expect(left.map((p) => p.id).sort()).toEqual([egg, corn, cal, pie].sort());
  });
});

describe("serviço solto que vira escolha", () => {
  it("leva a duração junto: a foto não diz, e a agenda conta com ela", async () => {
    const id = await make("Adicional de hidratação", "Adicionais", 4000, { durationMin: 30 });
    const m = cleanPhotoReading([{ groups: [group("a", "Tratamentos", "Hidratação = 40,00, Matização = 30,00")], raw: [item("Corte", "80,00", "Cabelo", ["a"])] }]);
    expect(await save(m, {}, { remove: [id] })).toMatchObject({ ok: true, message: "Pronto: 1 item novo e o grupo “Tratamentos”. 1 produto solto saiu da loja." });
    const [g] = await optionsOf("Corte");
    expect(g.choices.map((c) => [c.name, c.minutes])).toEqual([["Hidratação", 30], ["Matização", undefined]]);
  });
});

describe("transformar produtos em adicionais", () => {
  const shop = async () => {
    const [burger, pie] = [await make("X-Um", "Lanches", 2000), await make("Pastel", "Pastéis", 1200)];
    await make("Suco", "Bebidas", 800);
    const loose = [await make("Adicional de bacon", "Adicionais", 400, { description: "Fatias" }), await make("Adicional ovo", "Adicionais", 250, { available: false }), await make("Milho", "Adicionais", 150, { promoPrice: 100 })];
    const s = (await storeConvert(store.id, "food")).suspects!.sets[0];
    return { burger, pie, loose, input: { name: s.name, min: 0, max: 20, choices: s.items.map((i) => ({ productId: i.id, name: i.name, price: i.price })), targets: s.targets } };
  };
  const order = async (productId: string) => {
    const o = await db.order.create({ data: { storeId: store.id, idemKey: randomUUID(), subtotal: 400, total: 400, items: [], itemCount: 1 }, select: { id: true } });
    return (await db.orderItem.create({ data: { orderId: o.id, productId, name: "Adicional de bacon", qty: 1, unitPrice: 400 } })).id;
  };

  it("cria o grupo, liga, tira os produtos e o pedido antigo continua certo; Desfazer devolve tudo", async () => {
    const { loose, input } = await shop();
    const line = await order(loose[0]);
    const before = await db.product.findMany({ where: { storeId: store.id }, orderBy: { id: "asc" } });
    const r = await transformProducts(input);
    expect(r).toMatchObject({ ok: true, message: "Pronto: 3 produtos viraram adicionais em “Adicionais”, que vale em 2 itens." });
    expect(await names()).toEqual(["X-Um", "Pastel", "Suco"]);
    expect(await optionsOf("X-Um")).toMatchObject([{ name: "Adicionais", min: 0, choices: [{ name: "Bacon", price: 400 }, { name: "Ovo", price: 250, off: true }, { name: "Milho", price: 100 }] }]);
    expect(await db.orderItem.findUniqueOrThrow({ where: { id: line } })).toMatchObject({ productId: null, name: "Adicional de bacon", unitPrice: 400 });
    // toque duplo
    expect(await transformProducts(input)).toMatchObject({ ok: true, undo: null });
    expect(await listAddonGroups(store.id)).toHaveLength(1);

    const undo = r.ok ? r.undo! : "";
    for (let i = 0; i < 2; i++) expect(await undoTransform(undo)).toEqual({ ok: true, message: "Desfeito: 3 produtos voltaram." });
    const after = await db.product.findMany({ where: { storeId: store.id }, orderBy: { id: "asc" } });
    const same = (list: typeof after) => list.map(({ updatedAt: _u, ...p }) => (void _u, p));
    expect(same(after)).toEqual(same(before));
    expect(await listAddonGroups(store.id)).toEqual([]);
    expect((await db.orderItem.findUniqueOrThrow({ where: { id: line } })).productId).toBe(loose[0]);
  });

  it("a loja já tem um grupo com o nome: pergunta, completa o que existe e o Desfazer volta ao que era", async () => {
    const { burger, input } = await shop();
    const { group: g } = await createAddonGroup(store.id, { name: "Adicionais", min: 0, max: 3, choices: [{ name: "Bacon", price: 300 }, { name: "Queijo", price: 200 }] }, [burger]);
    const ask = await transformProducts(input);
    expect(ask).toMatchObject({ ok: false, code: "ASK", ask: { id: g.id, items: 1, change: { prices: [{ name: "Bacon", from: 300, to: 400 }], added: [{ name: "Ovo" }, { name: "Milho" }], stay: ["Queijo"] } } });
    expect(await names()).toHaveLength(6);
    const r = await transformProducts({ ...input, into: g.id, rev: g.rev });
    expect(r).toMatchObject({ ok: true, group: { id: g.id, max: 3 } });
    expect(await groupsOf("Pastel")).toEqual(["Adicionais: Bacon 400, Queijo 200, Ovo 250, Milho 100"]);
    await setAddonOff(store.id, g.id, g.choices[1].id, true);
    expect(await undoTransform(r.ok ? r.undo! : "")).toMatchObject({ ok: true });
    expect(await optionsOf("X-Um")).toMatchObject([{ name: "Adicionais", choices: [{ name: "Bacon", price: 300 }, { name: "Queijo", off: true }] }]);
    expect(await optionsOf("Pastel")).toEqual([]);
    expect(await names()).toHaveLength(6);
  });

  /** dois conjuntos, um atrás do outro, no mesmo grupo: o segundo repete “Bacon” com outro preço */
  const twice = async (second: { name: string; price: number }[], over: object = {}) => {
    const { pie, input } = await shop();
    const more = await Promise.all(second.map((c) => make(`Extra ${c.name}`, "Turbine", c.price)));
    const all = () => db.product.findMany({ where: { storeId: store.id }, orderBy: { id: "asc" } }).then((l) => l.map(({ updatedAt: _u, ...p }) => (void _u, p)));
    const before = await all();
    const a = await transformProducts({ ...input, targets: input.targets.filter((id) => id !== pie), ...over });
    if (!a.ok) throw new Error(a.message);
    const b = await transformProducts({ ...input, name: a.group!.name, choices: second.map((c, i) => ({ productId: more[i], ...c })), into: a.group!.id, rev: a.group!.rev });
    if (!b.ok) throw new Error(b.message);
    return { all, before, a: a.undo!, b: b.undo!, id: a.group!.id };
  };

  it("dois conjuntos no mesmo grupo: o Desfazer volta os dois, sem perder nem duplicar", async () => {
    const { all, before, a, b } = await twice([{ name: "Bacon", price: 500 }, { name: "Cheddar", price: 300 }]);
    expect(await groupsOf("X-Um")).toEqual(["Adicionais: Bacon 500, Ovo 250, Milho 100, Cheddar 300"]);
    expect(await listAddonGroups(store.id)).toHaveLength(1);
    for (let i = 0; i < 2; i++) expect(await undoTransform([a, b, b])).toEqual({ ok: true, message: "Desfeito: 5 produtos voltaram." });
    expect(await all()).toEqual(before);
    expect(await listAddonGroups(store.id)).toEqual([]);
  });

  it("o grupo já era da loja: desfazer os dois devolve o grupo como estava", async () => {
    const { group: g } = await createAddonGroup(store.id, { name: "Da casa", min: 0, max: 5, choices: [{ name: "Bacon", price: 300 }] });
    const { all, before, a, b } = await twice([{ name: "Cheddar", price: 300 }], { into: g.id, rev: g.rev });
    expect(await undoTransform([a, b])).toMatchObject({ ok: true });
    expect(await all()).toEqual(before);
    expect(await listAddonGroups(store.id)).toMatchObject([{ id: g.id, max: 5, choices: [{ id: g.choices[0].id, name: "Bacon", price: 300 }], productIds: [] }]);
  });

  it("só o primeiro dos dois é recusado, mesmo quando o segundo não mudou nada no grupo", async () => {
    const { all, before, a, b } = await twice([{ name: "Bacon", price: 400 }]);
    const names0 = await names();
    expect(await undoTransform(a)).toEqual({ ok: false, message: "“Adicionais” mudou depois. Para voltar atrás, cadastre os itens de novo e tire do grupo." });
    expect(await names()).toEqual(names0);
    expect(await undoTransform([a, b])).toMatchObject({ ok: true });
    expect(await all()).toEqual(before);
  });

  it("um grupo mudou e o outro não: volta o que dá, diz qual ficou e o plano vale para a soma", async () => {
    const { input } = await shop();
    const one = await transformProducts({ ...input, choices: input.choices.slice(0, 1), name: "Carnes" });
    const two = await transformProducts({ ...input, choices: input.choices.slice(1), name: "Molhos" });
    const tokens = [one, two].map((r) => (r.ok ? r.undo! : ""));
    max = 5;
    expect(await undoTransform(tokens)).toEqual({ ok: false, message: "Seu plano permite 5 produtos: não cabem mais estes 3." });
    expect(await names()).toHaveLength(3);
    max = null;
    await saveAddonChoice(store.id, one.ok ? one.group!.id : "", { name: "Queijo", price: 200 });
    expect(await undoTransform(tokens)).toEqual({ ok: true, message: "Desfeito: 2 produtos voltaram. “Carnes” mudou depois. Para voltar atrás, cadastre os itens de novo e tire do grupo.", left: [tokens[0]] });
    expect((await listAddonGroups(store.id)).map((g) => g.name)).toEqual(["Carnes"]);
    expect(await names()).toHaveLength(5);
  });

  it("itens criados no mesmo instante: a janela mostra sempre na mesma ordem", async () => {
    // gravados do último id para o primeiro: sem o desempate, viriam nessa ordem
    const rows = ["e", "d", "c", "b", "a"].map((x, i) => ({ id: `${x}-${randomUUID()}`, storeId: store.id, name: `Item ${x}`, section: i % 2 ? "Adicionais" : "Lanches", price: 500, createdAt: new Date(0) }));
    await db.product.createMany({ data: rows });
    const { items, suspects } = await storeConvert(store.id, "food");
    expect(items.map((p) => p.name)).toEqual(["Item a", "Item b", "Item c", "Item d", "Item e"]);
    expect(suspects!.sets[0].items.map((p) => p.name)).toEqual(["Item b", "Item d"]);
  });

  it("dois ao mesmo tempo criam um grupo só", async () => {
    const { input } = await shop();
    const r = await Promise.all([transformProducts(input), transformProducts(input)]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(await listAddonGroups(store.id)).toHaveLength(1);
    expect(await names()).toHaveLength(3);
  });

  it("não desfaz o que mudou depois, o que não é da loja, o que não foi assinado nem o que não cabe no plano", async () => {
    const { input } = await shop();
    const r = await transformProducts(input);
    const undo = r.ok ? r.undo! : "";
    const no = { ok: false, message: "Não dá mais para desfazer." };
    for (const bad of [`${undo}x`, "a.b", "", undefined as never]) expect(await undoTransform(bad)).toEqual(no);
    as = other;
    expect(await undoTransform(undo)).toEqual(no);
    as = store;
    max = 5;
    expect(await undoTransform(undo)).toMatchObject({ ok: false, message: expect.stringContaining("Seu plano permite 5") });
    max = null;
    const [g] = await listAddonGroups(store.id);
    await saveAddonChoice(store.id, g.id, { name: "Queijo", price: 200 });
    expect(await undoTransform(undo)).toMatchObject({ ok: false, message: expect.stringContaining("mudou depois") });
    expect(await names()).toHaveLength(3);
  });

  it("recusa sem mudar nada: prêmio, combo, preço próprio, sem item para valer, outra loja", async () => {
    const { loose, input } = await shop();
    const alien = (await db.product.create({ data: { storeId: other.id, name: "Bacon", section: "Adicionais", price: 400 } })).id;
    const refuse = async (over: object, text: string) => expect(await transformProducts({ ...input, ...over } as never)).toMatchObject({ ok: false, message: expect.stringContaining(text) });
    await refuse({ choices: [] }, "Marque pelo menos um");
    await refuse({ targets: [] }, "em quais itens");
    await refuse({ targets: [loose[0]] }, "em quais itens");
    await refuse({ targets: [alien] }, "Nenhum desses itens");
    await refuse({ choices: [{ productId: alien }] }, "mudaram");
    await refuse({ name: "" }, "Dê um nome");
    await refuse({ choices: [{ productId: loose[0], name: "Bacon", price: -1 }] }, "preço");
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: loose[0] } });
    await refuse({}, "prêmio do cartão");
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: false } });
    await make("Combo", "Combos", 3000, { comboItems: [{ productId: loose[1], qty: 2 }] });
    await refuse({}, "faz parte de um combo");
    expect(await db.product.count({ where: { id: { in: loose } } })).toBe(3);
    expect(await listAddonGroups(store.id)).toEqual([]);
  });

  it("obrigatório com tudo esgotado bloquearia os itens: pede confirmação antes, sem gravar", async () => {
    const { loose, input } = await shop();
    await db.product.updateMany({ where: { id: { in: loose } }, data: { available: false } });
    const must = { ...input, min: 1, max: 1 };
    expect(await transformProducts(must)).toMatchObject({ ok: false, code: "CONFIRM" });
    expect(await names()).toHaveLength(6);
    expect(await listAddonGroups(store.id)).toEqual([]);
    expect(await transformProducts({ ...must, sure: true })).toMatchObject({ ok: true });
  });

  it("alguém pediu Avise-me: sem Desfazer, porque o aviso não voltaria", async () => {
    const { loose, input } = await shop();
    await db.stockAlert.create({ data: { productId: loose[1], endpoint: `https://x.teste/${TAG}`, p256dh: "a", auth: "b" } });
    expect(await transformProducts(input)).toMatchObject({ ok: true, undo: null });
  });
});

describe("o que sai da loja tem que continuar à venda no grupo", () => {
  const full = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, min: 0, max: 1, choices: [{ id: `c${i}`, name: "A", price: 0 }] }));
  const one = (raw = [item("Lanche assado", "30,00", "Assados", ["a"])]) => cleanPhotoReading([{ groups: [group("a", "Carnes", "Bacon = 4,00, Ovo = 2,50")], raw }]);
  const FICOU = "“Adicional bacon” ficou: o grupo não entrou em nenhum item.";

  it("grupo que não ficou em item nenhum (sem item ou item com 8 grupos): o solto fica e a mensagem diz", async () => {
    const id = await make("Adicional bacon", "Adicionais", 400);
    const empty = await save(one([item("Lanche assado", "30,00", "Assados")]), {}, { remove: [id] });
    expect(empty).toMatchObject({ ok: true, created: 1, message: expect.stringContaining(FICOU) });
    expect(await names()).toEqual(["Adicional bacon", "Lanche assado"]);
    await db.product.updateMany({ where: { storeId: store.id, name: "Lanche assado" }, data: { options: full } });
    expect(await save(one(), {}, { remove: [id] })).toMatchObject({ ok: true, message: expect.stringContaining(FICOU) });
    expect(await names()).toEqual(["Adicional bacon", "Lanche assado"]);
  });

  it("plano cheio: o solto que fica conta no limite, e o grupo de quem ficou de fora não leva o solto embora", async () => {
    const bacon = await make("Adicional bacon", "Adicionais", 400);
    const corn = await make("Adicional milho", "Adicionais", 150);
    const m = cleanPhotoReading([
      { groups: [group("a", "Molhos", "Milho = 1,50"), group("b", "Carnes", "Bacon = 4,00")], raw: [item("Prato 1", "30,00", "Pratos", ["a"]), item("Prato 2", "30,00", "Pratos"), item("Prato 3", "30,00", "Pratos", ["b"])] },
    ]);
    max = 2;
    const r = await save(m, {}, { remove: [bacon, corn] });
    expect(r).toMatchObject({ ok: true, created: 1, message: expect.stringContaining(FICOU) });
    expect(r!.message).toContain("2 ficaram de fora");
    expect(await names()).toEqual(["Adicional bacon", "Prato 1"]);
    expect((await listAddonGroups(store.id)).map((g) => g.name)).toEqual(["Molhos"]);
  });

  it("importar: a escolha nova de um solto esgotado entra esgotada, em grupo novo e no que já existe", async () => {
    const id = await make("Adicional ovo", "Adicionais", 250, { available: false });
    expect(await save(one(), {}, { remove: [id] })).toMatchObject({ ok: true });
    expect((await optionsOf("Lanche assado"))[0].choices.map((c) => [c.name, c.off])).toEqual([["Bacon", undefined], ["Ovo", true]]);
    const milk = await make("Adicional milho", "Adicionais", 150, { stock: 0 });
    const m = cleanPhotoReading([{ groups: [group("a", "Carnes", "Bacon = 4,00, Ovo = 2,50, Milho = 1,50")], raw: [item("Lanche assado", "30,00", "Assados", ["a"])] }]);
    const q = (await save(m, {}, { remove: [milk] }))!.ask![0];
    expect(await save(m, { g0: { into: q.id, rev: q.rev } }, { remove: [milk] })).toMatchObject({ ok: true });
    expect((await optionsOf("Lanche assado"))[0].choices.map((c) => [c.name, c.off])).toEqual([["Bacon", undefined], ["Ovo", true], ["Milho", true]]);
  });

  it("transformar para dentro de um grupo que já existe: o esgotado entra esgotado", async () => {
    const dish = await make("X-Um", "Lanches", 2000);
    const { group: g } = await createAddonGroup(store.id, { name: "Adicionais", min: 0, max: 20, choices: [{ name: "Bacon", price: 400 }] }, [dish]);
    const [egg, corn, ham] = [await make("Adicional ovo", "Adicionais", 250, { available: false }), await make("Adicional milho", "Adicionais", 150, { stock: 0 }), await make("Adicional presunto", "Adicionais", 200)];
    expect(await transformProducts({ name: "Adicionais", min: 0, max: 20, choices: [egg, corn, ham].map((productId) => ({ productId })), targets: [dish], into: g.id, rev: g.rev })).toMatchObject({ ok: true });
    expect((await optionsOf("X-Um"))[0].choices.map((c) => [c.name, c.off])).toEqual([["Bacon", undefined], ["Ovo", true], ["Milho", true], ["Presunto", undefined]]);
  });

  it("estoque contado: pergunta antes, sem gravar, ao transformar e ao importar", async () => {
    const dish = await make("Lanche assado", "Assados", 3000);
    const id = await make("Adicional bacon", "Adicionais", 400, { stock: 2 });
    const input = { name: "Adicionais", min: 0, max: 20, choices: [{ productId: id }], targets: [dish] };
    const ask = { ok: false, code: "CONFIRM", message: "“Adicional bacon” tem estoque contado. Como adicional, o app não conta a quantidade: quando acabar, você marca que acabou." };
    expect(await transformProducts(input)).toEqual(ask);
    expect(await save(one(), {}, { remove: [id] })).toEqual(ask);
    expect(await names()).toEqual(["Lanche assado", "Adicional bacon"]);
    expect(await listAddonGroups(store.id)).toEqual([]);
    const r = await transformProducts({ ...input, sure: true });
    expect(r).toMatchObject({ ok: true });
    expect(await undoTransform(r.ok ? r.undo! : "")).toMatchObject({ ok: true });
    expect(await save(one(), {}, { remove: [id], sure: true })).toMatchObject({ ok: true, message: expect.stringContaining("1 produto solto saiu") });
  });

  it("adicional com preço “a partir de” vira escolha com o preço que tem", async () => {
    await make("X-Um", "Lanches", 2000);
    await make("Adicional bacon", "Adicionais", 400, { priceType: "FROM" });
    await make("Adicional ovo", "Adicionais", 250);
    const s = (await storeConvert(store.id, "food")).suspects!.sets[0];
    expect(await transformProducts({ name: s.name, min: 0, max: 20, choices: s.items.map((i) => ({ productId: i.id, name: i.name, price: i.price })), targets: s.targets })).toMatchObject({ ok: true });
    expect(await groupsOf("X-Um")).toEqual(["Adicionais: Bacon 400, Ovo 250"]);
    expect(await names()).toEqual(["X-Um"]);
  });

  it("dois grupos de mesmo nome na lista e um na loja: responder “criar outro” não pergunta de novo sobre o mesmo", async () => {
    await createAddonGroup(store.id, { name: "Carnes", min: 0, max: 20, choices: [{ name: "Bacon", price: 300 }, { name: "Ovo", price: 200 }, { name: "Calabresa", price: 250 }] });
    const ask = await save();
    expect(ask!.ask).toHaveLength(1);
    expect(await save(menu(), { [ask!.ask![0].key]: { into: "new" } })).toMatchObject({ ok: true, created: 5 });
    expect((await listAddonGroups(store.id)).filter((g) => g.name === "Carnes")).toHaveLength(3);
  });
});

describe("quem quer quebrar", () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const one = (choices = "Bacon = 4,00, Ovo = 2,50") => cleanPhotoReading([{ groups: [group("a", "Carnes", choices)], raw: [item("Lanche assado", "30,00", "Assados", ["a"])] }]);

  it("mesmo nome em duas seções, sem a seção no nome: os dois entram, e de novo não duplica", async () => {
    const row = (section: string, price: string) => ({ ...cleanPhotoReading([{ groups: [], raw: [item("Calabresa", price, section)] }]).items[0], key: section });
    const list = [row("Pizzas", "40,00"), row("Esfihas", "6,00")];
    const all = async () => (await db.product.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } })).map((p) => [p.name, p.section, p.price]);
    for (let i = 0; i < 2; i++) {
      expect(await importPhotoProducts(list)).toMatchObject({ ok: true });
      expect(await all()).toEqual([["Calabresa", "Pizzas", 4000], ["Calabresa (Esfihas)", "Esfihas", 600]]);
    }
    // a loja tinha o item sem seção: ele vira um dos dois, e o outro entra como novo
    await db.product.deleteMany({ where: { storeId: store.id } });
    await make("Calabresa", "Cardápio", 3500);
    expect(await importPhotoProducts(list)).toMatchObject({ ok: true, created: 1, updated: 1 });
    expect(await all()).toEqual([["Calabresa", "Cardápio", 4000], ["Calabresa (Esfihas)", "Esfihas", 600]]);
  });

  it("Desfazer: o que acabou como adicional não volta à venda, e o prêmio e a denúncia voltam a apontar para o produto", async () => {
    const dish = await make("X-Um", "Lanches", 2000);
    const [bacon, egg] = [await make("Adicional bacon", "Adicionais", 400), await make("Adicional ovo", "Adicionais", 250)];
    await db.store.update({ where: { id: store.id }, data: { loyaltyRewardProductId: egg } });
    const report = await db.report.create({ data: { target: "PRODUCT", storeId: store.id, productId: bacon, reason: "OTHER" }, select: { id: true } });
    const r = await transformProducts({ name: "Adicionais", min: 0, max: 20, choices: [bacon, egg].map((productId) => ({ productId })), targets: [dish] });
    if (!r.ok) throw new Error(r.message);
    await setAddonOff(store.id, r.group!.id, r.group!.choices[0].id, true);
    expect(await undoTransform(r.undo!)).toMatchObject({ ok: true });
    expect((await db.product.findMany({ where: { id: { in: [bacon, egg] } }, orderBy: { price: "desc" } })).map((p) => p.available)).toEqual([false, true]);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).loyaltyRewardProductId).toBe(egg);
    expect((await db.report.findUniqueOrThrow({ where: { id: report.id } })).productId).toBe(bacon);
  });

  it("dois soltos do mesmo adicional, um esgotado: a escolha entra à venda, em qualquer ordem", async () => {
    for (const off of [0, 1]) {
      await db.product.deleteMany({ where: { storeId: store.id } });
      await db.addonGroup.deleteMany({ where: { storeId: store.id } });
      const remove = [await make("Adicional ovo", "Adicionais", 250, { available: off !== 0, sortOrder: 1 }), await make("Ovo", "Adicionais", 250, { available: off !== 1, sortOrder: 2 })];
      expect(await save(one(), {}, { remove })).toMatchObject({ ok: true });
      expect((await optionsOf("Lanche assado"))[0].choices.map((c) => c.off)).toEqual([undefined, undefined]);
    }
  });

  it("esgotou enquanto a gravação esperava a vez: vale o que ficou no banco", async () => {
    const dish = await make("X-Um", "Lanches", 2000);
    const id = await make("Adicional ovo", "Adicionais", 250);
    let go: Promise<unknown> | undefined;
    await db.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { available: false } });
      go = transformProducts({ name: "Adicionais", min: 0, max: 20, choices: [{ productId: id }], targets: [dish] });
      await wait(300);
    });
    expect(await go).toMatchObject({ ok: true });
    expect((await optionsOf("X-Um"))[0].choices[0].off).toBe(true);
  });

  it("cancelar um pedido no meio não trava com a gravação (os produtos são presos na ordem do id)", async () => {
    const tag = randomUUID().slice(0, 8);
    const [first, last] = [`a-${tag}`, `z-${tag}`];
    const during = async (run: () => Promise<unknown>) => {
      let go: Promise<unknown> | undefined;
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${first} FOR UPDATE`;
        go = run();
        await wait(400);
        await tx.$executeRaw`SET LOCAL lock_timeout = '200ms'`;
        await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${last} FOR UPDATE`;
      });
      expect(await go).toMatchObject({ ok: true });
    };
    await make("Adicional ovo", "Adicionais", 250, { id: first });
    await make("Lanche assado", "Assados", 2000, { id: last });
    await during(() => transformProducts({ name: "Adicionais", min: 0, max: 20, choices: [{ productId: first }], targets: [last] }));
    await db.product.deleteMany({ where: { storeId: store.id } });
    await make("Lanche na chapa", "Na chapa", 2000, { id: first, sortOrder: 2 });
    await make("Lanche assado", "Assados", 2000, { id: last, sortOrder: 1 });
    await during(() => importPhotoProducts(cleanPhotoReading([{ groups: [], raw: [item("Lanche assado", "30,00", "Assados"), item("Lanche na chapa", "26,00", "Na chapa")] }]).items));
  });

  it("plano cheio com um solto puxando o outro: para em poucas tentativas e nenhum solto some sem estar à venda", async () => {
    const n = 14;
    await make("X-Um", "Lanches", 2000);
    const loose = await Promise.all(Array.from({ length: n }, (_, i) => make(`Adicional tipo ${i}`, "Adicionais", 100 + i)));
    const m = cleanPhotoReading([
      { groups: Array.from({ length: n }, (_, i) => group(`k${i}`, `Grupo ${i}`, `Tipo ${i} = ${(100 + i) / 100}`.replace(".", ","))), raw: [item("Prato do dia", "30,00", "Pratos"), ...Array.from({ length: n - 1 }, (_, i) => item(`Prato ${i}`, "30,00", "Pratos", [`k${i}`]))] },
    ]);
    max = n + 1;
    const spy = vi.spyOn(db, "$transaction");
    const r = await save(m, {}, { remove: loose });
    const tries = spy.mock.calls.length;
    spy.mockRestore();
    expect(r).toMatchObject({ ok: true });
    expect(tries).toBeLessThanOrEqual(5);
    const left = await names();
    const sold = (await db.product.findMany({ where: { storeId: store.id } })).flatMap((p) => parseOptionGroups(p.options).flatMap((g) => g.choices.map((c) => c.name)));
    for (let i = 0; i < n; i++) expect([left.includes(`Adicional tipo ${i}`), sold.includes(`Tipo ${i}`)]).toContain(true);
    expect(left.length).toBeLessThanOrEqual(max);
  });

  it("duas linhas para o mesmo item da loja com preços diferentes: recusa sem gravar, em vez de perder uma calado", async () => {
    await make("Calabresa", "Esfihas", 500);
    const rows = ["Calabresa", "Calabresa (Esfihas)"].map((name, i) => ({ ...cleanPhotoReading([{ groups: [], raw: [item("Calabresa", `${6 + i},00`, "Esfihas")] }]).items[0], name, key: name }));
    expect(await importPhotoProducts(rows)).toMatchObject({ ok: false, message: expect.stringContaining("aparece duas vezes com preços diferentes") });
    expect(await db.product.findMany({ where: { storeId: store.id }, select: { price: true } })).toEqual([{ price: 500 }]);
  });

  it("item com preço zero e o valor no tamanho obrigatório: importar não soma o preço duas vezes", async () => {
    const size = { id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 3000 }, { id: "g", name: "G", price: 4000 }] };
    await make("Pizza", "Pizzas", 0, { options: [size] });
    expect(await importPhotoProducts(cleanPhotoReading([{ groups: [], raw: [item("Pizza", "30,00", "Pizzas")] }]).items)).toMatchObject({ ok: true, updated: 0 });
    expect((await db.product.findFirstOrThrow({ where: { storeId: store.id } })).price).toBe(0);
  });

  it("preço mudou em outro aparelho com a janela aberta: o adicional entra com o preço de agora", async () => {
    await make("X-Um", "Lanches", 2000);
    const id = await make("Adicional bacon", "Adicionais", 400);
    const { suspects, items } = await storeConvert(store.id, "food");
    const set = suspects!.sets[0];
    await db.product.update({ where: { id }, data: { price: 600 } });
    expect(await transformProducts(convertInput(set, startStep(set), receivers(items, suspects!.sets)))).toMatchObject({ ok: true });
    expect(await groupsOf("X-Um")).toEqual(["Adicionais: Bacon 600"]);
  });

  it("descrição cortada no meio de um emoji não derruba a gravação, nem no item novo nem no que já existe", async () => {
    const m = cleanPhotoReading([{ groups: [], raw: [item("Lanche assado", "30,00", "Assados")] }]).items.map((r) => ({ ...r, description: `${"a".repeat(399)}🍔` }));
    for (let i = 0; i < 2; i++) expect(await importPhotoProducts(m)).toMatchObject({ ok: true });
    expect((await db.product.findFirstOrThrow({ where: { storeId: store.id } })).description).toContain("aaa");
  });

  it("300 itens com 40 grupos: criar e atualizar ficam longe do limite de tempo", async () => {
    const sets = Array.from({ length: 40 }, (_, i) => group(`k${i}`, `Grupo ${i}`, Array.from({ length: 20 }, (_, j) => `Tipo ${i}-${j} = ${j + 1},00`).join(", ")));
    const list = (price: string) => cleanPhotoReading([{ groups: sets, raw: Array.from({ length: 300 }, (_, i) => item(`Prato ${i}`, price, `Seção ${i % 20}`, Array.from({ length: 6 }, (_, j) => `k${(i + j) % 40}`))) }]);
    for (const price of ["30,00", "31,00"]) {
      const at = Date.now();
      expect(await save(list(price))).toMatchObject({ ok: true });
      expect(Date.now() - at).toBeLessThan(20_000);
    }
    expect(await db.product.count({ where: { storeId: store.id, price: 3100 } })).toBe(300);
    expect((await optionsOf("Prato 0")).map((g) => g.choices.length)).toEqual(Array(6).fill(20));
  }, 60_000);
});
