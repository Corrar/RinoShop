/** Adicionais da loja no banco: gravar em todos os itens, "acabou", corridas, loja alheia, cadastro do item, pedido e exclusão. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type Store = { id: string; slug: string };
let store: Store, other: Store;
let me: { id: string; role: string };
let as: Store;
const told: string[][] = [];
const paths: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<typeof import("@/lib/public-cache")>()), revalidatePath: (p: string) => void paths.push(p) }));
vi.mock("@/lib/stock-alert", async (orig) => ({ ...(await orig<typeof import("@/lib/stock-alert")>()), alertBackInStockLater: (ids: string[]) => void told.push(ids) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => undefined) }));
vi.mock("@/lib/app-platform", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/auth", () => ({
  hashPassword: async () => "x",
  getCurrentUser: async () => me,
  requireMerchant: async () => ({ user: me, store: await db.store.findUniqueOrThrow({ where: { id: as.id }, include: { category: true } }) }),
}));

const S = await import("@/lib/addons-server");
const A = await import("@/app/painel/produtos/adicionais/actions");
const { saveProduct } = await import("@/app/painel/produtos/actions");
const { toggleStaffAddon } = await import("@/app/equipe/actions");
const { createAppOrder } = await import("@/lib/orders");
const { parseOptionGroups } = await import("@/lib/cart");
const { MAX_ADDON_GROUPS } = await import("@/lib/addons");
const { getStorePage } = await import("@/lib/queries/public");
const { watchProduct } = await import("@/lib/stock-alert");
const { chargeWire, emptyCharge } = await import("@/components/painel/charge/form");
const { saveImportRows } = await import("@/lib/product-import-save");
const { closeStore } = await import("@/lib/store-removal");
const { eraseAccount } = await import("@/lib/account-deletion");
const { inviteStaff, acceptInvite } = await import("@/lib/staff");

const TAG = `adic-${randomUUID().slice(0, 8)}`;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const users: string[] = [];
const stores: string[] = [];
const makeUser = async (role: "MERCHANT" | "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name: "Teste", passwordHash: "x", role }, select: { id: true, role: true } });
  users.push(u.id);
  return u;
};
const makeStore = async (ownerId: string): Promise<Store> => {
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  const s = await db.store.create({
    data: { slug: `${TAG}-${stores.length}`, ownerId, categoryId: category.id, name: "Loja Adicionais", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true },
    select: { id: true, slug: true },
  });
  stores.push(s.id);
  return s;
};
const make = (name: string, options: unknown[] = [], over: object = {}) =>
  db.product.create({ data: { storeId: store.id, name, description: "", section: "Lanches", price: 2000, options: options as never, ...over }, select: { id: true } }).then((p) => p.id);
const optionsOf = async (id: string) => parseOptionGroups((await db.product.findUniqueOrThrow({ where: { id }, select: { options: true } })).options);
const extras = { name: "Adicionais", min: 0, max: 20, choices: [{ id: "bacon", name: "Bacon", price: 500 }, { id: "ovo", name: "Ovo", price: 200 }] };
const bread = { name: "Pão", min: 1, max: 1, choices: [{ id: "frances", name: "Francês", price: 0 }, { id: "brioche", name: "Brioche", price: 300 }] };
const own = (id: string, price = 100) => ({ id, name: "Molhos", min: 0, max: 2, choices: [{ id: `${id}a`, name: "Barbecue", price }, { id: `${id}b`, name: "Mostarda", price }] });
let phone = 18990200000;
const place = (productId: string, options: string[]) =>
  createAppOrder(
    { idemKey: randomUUID(), storeId: store.id, lines: [{ productId, qty: 1, note: "", options }], mode: "PICKUP", coupon: null, customer: { name: TAG, phone: String(phone++), address: "", reference: "" }, payment: "PIX", changeFor: null },
    null,
  );
async function save(id: string, options: unknown[], over: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id, name: "X-Tudo", description: "", price: "20,00", promoPrice: "", imageUrl: "", section: "Lanches", tags: "", available: "on", availableBefore: "1", options: JSON.stringify(options), ...over })) fd.set(k, v);
  return saveProduct(null, fd);
}

beforeAll(async () => {
  me = await makeUser("MERCHANT");
  store = await makeStore(me.id);
  other = await makeStore((await makeUser("MERCHANT")).id);
});
beforeEach(async () => {
  as = store;
  told.length = 0;
  paths.length = 0;
  await db.order.deleteMany({ where: { storeId: { in: stores } } });
  await db.product.deleteMany({ where: { storeId: { in: stores } } });
  await db.addonGroup.deleteMany({ where: { storeId: { in: stores } } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: stores } } });
  await db.storeEvent.deleteMany({ where: { storeId: { in: stores } } });
  await db.product.deleteMany({ where: { storeId: { in: stores } } });
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("um grupo, vários itens", () => {
  it("criar já vale nos itens; mudar o preço muda todos, na mesma posição e com os mesmos ids", async () => {
    const [a, b] = [await make("X-Salada", [own("m")]), await make("X-Bacon")];
    const { group } = await S.createAddonGroup(store.id, extras, [a, b]);
    expect(group.productIds).toEqual([a, b]);
    await db.product.update({ where: { id: a }, data: { options: [...(await optionsOf(a)).slice().reverse()] as never } });
    const saved = await S.saveAddonChoice(store.id, group.id, { id: "bacon", price: 650 });
    expect(saved).toMatchObject({ rev: 2, max: 20 });
    expect((await optionsOf(a)).map((g) => g.id)).toEqual([group.id, "m"]);
    for (const id of [a, b]) expect((await optionsOf(id)).find((g) => g.lib)).toMatchObject({ lib: group.id, max: 2, choices: [{ id: "bacon", price: 650 }, { id: "ovo", price: 200 }] });
  });

  it("adicional novo entra em todos; repetir o envio não duplica; o último não sai", async () => {
    const a = await make("X-Salada");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    await S.saveAddonChoice(store.id, group.id, { id: "novo1", name: "Cheddar", price: 400 });
    await S.saveAddonChoice(store.id, group.id, { id: "novo1", name: "Cheddar", price: 400 });
    expect((await optionsOf(a))[0]).toMatchObject({ max: 3, choices: [{ id: "bacon" }, { id: "ovo" }, { id: "novo1", name: "Cheddar" }] });
    await S.removeAddonChoice(store.id, group.id, "bacon");
    await S.removeAddonChoice(store.id, group.id, "ovo");
    await expect(S.removeAddonChoice(store.id, group.id, "novo1")).rejects.toThrow(/apague o grupo/);
    await expect(S.saveAddonChoice(store.id, group.id, { name: "cheddar", price: 1 })).rejects.toThrow(/repetido/);
    await expect(S.saveAddonChoice(store.id, group.id, { name: "" })).rejects.toThrow(/nome/);
  });

  it("não encosta em mais nada do item", async () => {
    const a = await make("X-Salada", [own("m")], { stock: 7, price: 1234, sortOrder: 9 });
    const before = await db.product.findUniqueOrThrow({ where: { id: a } });
    await S.createAddonGroup(store.id, extras, [a]);
    const { options, updatedAt, ...rest } = await db.product.findUniqueOrThrow({ where: { id: a } });
    expect((options as unknown[])[0]).toEqual((before.options as unknown[])[0]);
    expect(updatedAt).toBeInstanceOf(Date);
    expect(before).toMatchObject(rest);
  });

  it("em quais itens vale: soma e tira; item com 8 grupos fica de fora com o nome", async () => {
    const [a, b, full] = [await make("A"), await make("B"), await make("Cheio", Array.from({ length: 8 }, (_, i) => own(`m${i}`)))];
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    const r = await S.setAddonItems(store.id, group.id, [b, full, "não existe"], [a]);
    expect(r).toMatchObject({ full: ["Cheio"], group: { productIds: [b] } });
    expect(await optionsOf(a)).toEqual([]);
    expect(await optionsOf(full)).toHaveLength(8);
    const said = await A.setGroupItems(group.id, [full], []);
    expect(said).toMatchObject({ ok: true, message: expect.stringContaining("Não coube em Cheio") });
  });

  it("apagar: tira dos itens ou deixa cópia solta em cada um", async () => {
    const [a, b] = [await make("A"), await make("B")];
    const one = (await S.createAddonGroup(store.id, extras, [a, b])).group;
    expect(await S.deleteAddonGroup(store.id, one.id, "keep")).toMatchObject({ items: 2 });
    const [left] = await optionsOf(a);
    expect(left).toMatchObject({ name: "Adicionais", choices: [{ id: "bacon" }, { id: "ovo" }] });
    expect(left.lib).toBeUndefined();
    const two = (await S.createAddonGroup(store.id, bread, [a])).group;
    expect(await S.deleteAddonGroup(store.id, two.id, "remove")).toMatchObject({ items: 1 });
    expect((await optionsOf(a)).map((g) => g.name)).toEqual(["Adicionais"]);
    expect(await db.addonGroup.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("duplicar não repete ids nem leva itens; ordem salva; limite de grupos", async () => {
    const a = await make("A");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    const copy = await S.duplicateAddonGroup(store.id, group.id);
    expect(copy).toMatchObject({ name: "Adicionais (cópia)", productIds: [] });
    expect(copy.choices.map((c) => c.id)).not.toContain("bacon");
    await S.sortAddonGroups(store.id, [copy.id, group.id]);
    expect((await S.listAddonGroups(store.id)).map((g) => g.id)).toEqual([copy.id, group.id]);
    await db.addonGroup.createMany({ data: Array.from({ length: MAX_ADDON_GROUPS - 2 }, (_, i) => ({ id: `${TAG}${i}`, storeId: store.id, name: `G${i}`, choices: [{ id: "x", name: "X", price: 0 }] })) });
    await expect(S.createAddonGroup(store.id, bread)).rejects.toThrow(/até 40 grupos/);
  });
});

describe("dois aparelhos ao mesmo tempo", () => {
  it("salvar o grupo inteiro por cima do que mudou é recusado", async () => {
    const { group } = await S.createAddonGroup(store.id, extras);
    await S.saveAddonChoice(store.id, group.id, { id: "bacon", price: 700 });
    expect(await A.saveGroup(group.id, group.rev, extras)).toMatchObject({ ok: false, code: "CHANGED" });
    expect(await A.saveGroup(group.id, 2, { ...extras, name: "Extras" })).toMatchObject({ ok: true, group: { name: "Extras", rev: 3 } });
  });

  it("marcar itens, mudar preços e desligar juntos: nada se perde", async () => {
    const items = await Promise.all(Array.from({ length: 6 }, (_, i) => make(`Item ${i}`)));
    const { group } = await S.createAddonGroup(store.id, extras);
    await Promise.all([
      S.setAddonItems(store.id, group.id, items.slice(0, 3), []),
      S.setAddonItems(store.id, group.id, items.slice(3), []),
      S.saveAddonChoice(store.id, group.id, { id: "bacon", price: 900 }),
      S.saveAddonChoice(store.id, group.id, { id: "ovo", price: 250 }),
      S.setAddonOff(store.id, group.id, "ovo", true),
      S.saveAddonChoice(store.id, group.id, { id: "novo", name: "Picles", price: 100 }),
    ]);
    for (const id of items)
      expect((await optionsOf(id))[0].choices).toEqual([{ id: "bacon", name: "Bacon", price: 900 }, { id: "ovo", name: "Ovo", price: 250, off: true }, { id: "novo", name: "Picles", price: 100 }]);
  });

  it("salvar o item enquanto o grupo muda: o item sempre fica com o que está na tabela", async () => {
    const a = await make("X-Tudo");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    const screen = await optionsOf(a);
    for (let i = 1; i <= 8; i++) {
      const [r] = await Promise.all([save(a, screen), S.saveAddonChoice(store.id, group.id, { id: "bacon", price: 500 + i })]);
      expect(r?.ok ?? true).toBe(true);
      expect((await optionsOf(a))[0].choices[0].price).toBe(500 + i);
    }
  });

  it("salvar o item enquanto o grupo é apagado não deixa ligação morta", async () => {
    for (const how of ["remove", "keep"] as const) {
      const a = await make("X-Tudo");
      const { group } = await S.createAddonGroup(store.id, extras, [a]);
      const screen = await optionsOf(a);
      await Promise.all([save(a, screen), S.deleteAddonGroup(store.id, group.id, how)]);
      expect((await optionsOf(a)).filter((g) => g.lib)).toEqual([]);
    }
  });

  it("item apagado no meio é ignorado", async () => {
    const [a, b] = [await make("A"), await make("B")];
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    await db.product.delete({ where: { id: b } });
    expect((await S.setAddonItems(store.id, group.id, [b], [])).group.productIds).toEqual([a]);
  });
});

describe("loja alheia", () => {
  it("nenhuma ação alcança grupo ou item de outra loja", async () => {
    const a = await make("X-Tudo", [own("m")]);
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    const before = [await optionsOf(a), await db.addonGroup.findMany({ where: { storeId: store.id } })];
    as = other;
    const tries = [
      () => A.saveGroup(group.id, group.rev, { ...extras, name: "Invadido" }), () => A.saveChoice(group.id, { id: "bacon", price: 1 }), () => A.removeChoice(group.id, "bacon"), () => A.setChoiceOff(group.id, "bacon", true, true),
      () => A.setGroupItems(group.id, [], [a]), () => A.duplicateGroup(group.id), () => A.deleteGroup(group.id, "remove"), () => A.shareGroup(a, "m"),
    ];
    for (const t of tries) expect((await t()).ok).toBe(false);
    // o grupo é dele, o item não
    expect(await A.createGroup(extras, [a])).toMatchObject({ ok: true, group: { productIds: [] } });
    await A.sortGroups([group.id]);
    expect([await optionsOf(a), await db.addonGroup.findMany({ where: { storeId: store.id } })]).toEqual(before);
  });

  it("cadastro do item recusa grupo de outra loja", async () => {
    const { group } = await S.createAddonGroup(other.id, extras);
    const a = await make("X-Tudo");
    expect(await save(a, [{ id: group.id, lib: group.id, name: "Adicionais" }])).toMatchObject({ ok: false, errors: { options: [expect.stringContaining("não existe mais")] } });
    expect(await optionsOf(a)).toEqual([]);
  });

  it("lixo no lugar dos ids vira recusa, não erro", async () => {
    for (const bad of [null, undefined, 3, {}, "' OR 1=1"]) expect((await A.setChoiceOff(bad as never, bad as never, true)).ok).toBe(false);
    expect((await A.createGroup(null as never)).ok).toBe(false);
    expect((await A.saveChoice("x", null as never)).ok).toBe(false);
    expect((await A.mergeGroups({} as never)).ok).toBe(false);
  });
});

describe("cadastro do item", () => {
  it("liga pelo id, sem confiar no conteúdo, e guarda max e minutos da tabela", async () => {
    const { group } = await S.createAddonGroup(store.id, { ...extras, choices: [{ id: "bacon", name: "Bacon", price: 500, minutes: 15 }] });
    const a = await make("X-Tudo");
    await save(a, [{ id: group.id, lib: group.id, name: "Outro", min: 0, max: 1, choices: [{ id: "bacon", name: "Bacon", price: 1 }] }, own("m")]);
    expect(await optionsOf(a)).toMatchObject([{ lib: group.id, name: "Adicionais", choices: [{ price: 500, minutes: 15 }] }, { id: "m" }]);
  });

  it("Mudar só neste: vira cópia solta e o grupo da loja não muda", async () => {
    const [a, b] = [await make("X-Tudo"), await make("Outro")];
    const { group } = await S.createAddonGroup(store.id, extras, [a, b]);
    const [g] = await optionsOf(a);
    await save(a, [{ ...g, lib: null, choices: [{ id: "bacon", name: "Bacon", price: 999 }] }]);
    expect((await optionsOf(a))[0]).toMatchObject({ choices: [{ price: 999 }] });
    expect((await optionsOf(a))[0].lib).toBeUndefined();
    await S.saveAddonChoice(store.id, group.id, { id: "bacon", price: 600 });
    expect((await optionsOf(a))[0].choices[0].price).toBe(999);
    expect((await optionsOf(b))[0].choices[0].price).toBe(600);
  });

  it("guardar para usar em outros: cria o grupo e liga; igual a um que já existe, liga nele", async () => {
    await save("", [{ ...own("m"), share: true }], { name: "Novo" });
    const [g] = await S.listAddonGroups(store.id);
    expect(g).toMatchObject({ name: "Molhos", max: 20, choices: [{ name: "Barbecue" }, { name: "Mostarda" }] });
    expect(g.productIds).toHaveLength(1);
    const b = await make("Outro", [own("x")]);
    await save(b, [{ ...own("x"), share: true }]);
    expect((await optionsOf(b))[0]).toMatchObject({ lib: g.id, choices: [{ was: "xa" }, { was: "xb" }] });
    expect(await db.addonGroup.count({ where: { storeId: store.id } })).toBe(1);
  });

  it("tirado do item em outro aparelho: salvar a tela aberta não põe de volta", async () => {
    const [a, b] = [await make("X-Tudo"), await make("Outro")];
    const { group } = await S.createAddonGroup(store.id, extras, [a, b]);
    const screen = await optionsOf(a);
    await S.setAddonItems(store.id, group.id, [], [a]);
    await save(a, [...screen, own("m")], { linksBefore: JSON.stringify([group.id]) });
    expect((await optionsOf(a)).map((g) => g.id)).toEqual(["m"]);
    // ligado agora, nesta tela: entra
    await save(a, [...screen, own("m")], { linksBefore: "[]" });
    expect((await optionsOf(a))[0].lib).toBe(group.id);
  });

  it("loja ocupada por uma importação: espera em vez de falhar", async () => {
    const a = await make("X-Tudo");
    const held = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${store.id} FOR UPDATE`;
        await new Promise((r) => setTimeout(r, 6000));
      },
      { timeout: 10_000 },
    );
    await new Promise((r) => setTimeout(r, 200));
    expect((await save(a, [own("m")]))?.ok ?? true).toBe(true);
    await held;
    expect(await optionsOf(a)).toHaveLength(1);
  }, 20_000);

  it("nove grupos: recusa com aviso, não corta calado", async () => {
    const a = await make("X-Tudo");
    expect(await save(a, Array.from({ length: 9 }, (_, i) => ({ ...own(`m${i}`), name: `Grupo ${i}` })))).toMatchObject({ ok: false, message: expect.stringContaining("até 8 grupos") });
  });

  it("por quantidade: ligar, salvar o preço e soltar passam pelo “Como você cobra?”", async () => {
    const { group } = await S.createAddonGroup(store.id, extras);
    await S.setAddonOff(store.id, group.id, "ovo", true);
    const f = emptyCharge("sweets", "qty");
    f.qty.packs.forEach((p, i) => (p.price = ["75,00", "130,00"][i]));
    const a = await make("X-Tudo");
    const charge = { charge: JSON.stringify(chargeWire(f, "sweets")) };
    await save(a, [{ id: group.id, lib: group.id, name: "Adicionais", min: 0, max: 1, choices: [] }], charge);
    expect((await optionsOf(a)).map((g) => g.role ?? g.lib)).toEqual(["pack", group.id]);
    expect((await optionsOf(a))[1].choices[1]).toMatchObject({ name: "Ovo", off: true });
    await save(a, [{ ...(await optionsOf(a))[1], lib: null }, { ...own("m"), share: true }], charge);
    const [pack, loose, shared] = await optionsOf(a);
    expect([pack.role, loose.lib, loose.choices[1].off, shared.name]).toEqual(["pack", undefined, true, "Molhos"]);
    expect(shared.lib).toBeTruthy();
  });

  it("importar planilha muda o preço e mantém a ligação", async () => {
    const a = await make("X-Tudo");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    await saveImportRows(store.id, [{ line: 1, name: "X-Tudo", price: 2500, promoPrice: null, promoGiven: false, description: "", section: "Lanches" }], null);
    expect((await optionsOf(a))[0].lib).toBe(group.id);
    expect((await db.product.findUniqueOrThrow({ where: { id: a } })).price).toBe(2500);
  });
});

describe("acabou", () => {
  it("some na vitrine e o pedido recusa dizendo qual; volta com um toque", async () => {
    const a = await make("X-Tudo");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    expect(await A.setChoiceOff(group.id, "bacon", true)).toMatchObject({ ok: true, message: "Bacon acabou: ninguém mais pede em 1 item." });
    await expect(place(a, ["bacon", "ovo"])).rejects.toThrow("Bacon acabou: tiramos de X-Tudo, que continua na sacola.");
    await expect(place(a, ["ovo"])).resolves.toBeTruthy();
    expect((await A.setChoiceOff(group.id, "bacon", false)).ok).toBe(true);
    await expect(place(a, ["bacon"])).resolves.toBeTruthy();
    expect(paths).toEqual(expect.arrayContaining([`/loja/${store.slug}`, "/painel/produtos/adicionais", `/equipe/${store.slug}/produtos`]));
    // o acabou não conta como mudança do grupo: a tela aberta ainda salva, e não religa nada
    await S.setAddonOff(store.id, group.id, "bacon", true);
    const saved = await S.saveAddonGroup(store.id, group.id, group.rev, extras);
    expect(saved.choices[0]).toMatchObject({ id: "bacon", off: true });
  });

  it("obrigatório: pergunta antes, o item sai de venda e quem esperava é avisado na volta", async () => {
    const a = await make("X-Tudo");
    const { group } = await S.createAddonGroup(store.id, bread, [a]);
    expect((await A.setChoiceOff(group.id, "frances", true)).ok).toBe(true);
    expect(await A.setChoiceOff(group.id, "brioche", true)).toMatchObject({ ok: false, code: "CONFIRM", message: expect.stringContaining("Sem Brioche, o item") });
    expect(await A.setChoiceOff(group.id, "brioche", true, true)).toMatchObject({ ok: true, group: { short: true } });
    await expect(place(a, ["brioche"])).rejects.toThrow();
    // sai da prévia do link e das vitrines, como um item esgotado
    expect((await getStorePage(store.slug))?.products).toEqual([]);
    expect(await watchProduct({ endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k".repeat(30), auth: "a".repeat(10) }, a)).toBe("watching");
    expect(told).toEqual([]);
    await A.setChoiceOff(group.id, "brioche", false);
    expect(told).toEqual([[a]]);
    await expect(place(a, ["brioche"])).resolves.toBeTruthy();
  });

  it("obrigatório sem item ligado não precisa perguntar", async () => {
    const { group } = await S.createAddonGroup(store.id, { ...bread, choices: bread.choices.slice(0, 1) });
    expect((await A.setChoiceOff(group.id, "frances", true)).ok).toBe(true);
  });

  it("atendente liga e desliga; entregador e estranho não", async () => {
    const owner = me;
    const a = await make("X-Tudo");
    const { group } = await S.createAddonGroup(store.id, extras, [a]);
    const [ana, joao, stranger] = [await makeUser("CUSTOMER"), await makeUser("CUSTOMER"), await makeUser("CUSTOMER")];
    for (const [u, role] of [[ana, "ATTENDANT"], [joao, "COURIER"]] as const) await acceptInvite((await inviteStaff(store.id, "Teste", role)).token, u.id);
    try {
      for (const u of [joao, stranger]) {
        me = u;
        expect((await toggleStaffAddon(store.slug, group.id, "bacon", true)).ok).toBe(false);
      }
      expect((await optionsOf(a))[0].choices[0].off).toBeUndefined();
      me = ana;
      expect((await toggleStaffAddon(store.slug, group.id, "bacon", true)).ok).toBe(true);
      expect((await toggleStaffAddon(other.slug, group.id, "bacon", false)).ok).toBe(false);
      expect((await optionsOf(a))[0].choices[0].off).toBe(true);
    } finally {
      me = owner;
    }
  });
});

describe("mudança que tira de venda ou deixa de graça pergunta antes", () => {
  const sizes = { name: "Tamanho", min: 1, max: 1, choices: [{ id: "peq", name: "Pequena", price: 3000 }, { id: "gra", name: "Grande", price: 5000 }] };
  it("item de preço zero com o valor no grupo: opcional, apagar, tirar do item e escolha a zero", async () => {
    const a = await make("Pizza", [], { price: 0 });
    const { group } = await S.createAddonGroup(store.id, sizes, [a]);
    const before = await optionsOf(a);
    const free = { ok: false, code: "CONFIRM", message: "Pizza vai sair de graça: o valor dele está nas escolhas de “Tamanho”." };
    expect(await A.saveGroup(group.id, group.rev, { ...sizes, min: 0 })).toEqual(free);
    expect(await A.deleteGroup(group.id, "remove")).toEqual(free);
    expect(await A.setGroupItems(group.id, [], [a])).toEqual(free);
    expect(await A.saveChoice(group.id, { id: "peq", price: 0 })).toEqual(free);
    // nada foi gravado
    expect(await optionsOf(a)).toEqual(before);
    expect((await S.listAddonGroups(store.id))[0]).toMatchObject({ rev: group.rev, min: 1, choices: [{ price: 3000 }, { price: 5000 }] });
    // deixar a cópia não muda o preço: não pergunta
    expect((await A.saveChoice(group.id, { id: "peq", price: 2500 })).ok).toBe(true);
    expect((await A.saveChoice(group.id, { id: "peq", price: 0 }, true)).ok).toBe(true);
    expect((await optionsOf(a))[0].choices[0].price).toBe(0);
  });

  it("obrigatório sem escolha: apagar, mudar a regra e ligar item novo perguntam; quem volta é avisado", async () => {
    const [a, b] = [await make("X-Tudo"), await make("X-Salada")];
    const { group } = await S.createAddonGroup(store.id, bread, [a]);
    await S.setAddonOff(store.id, group.id, "frances", true);
    const asked = { ok: false, code: "CONFIRM", message: expect.stringContaining("X-Tudo não vai poder ser pedido") };
    expect(await A.removeChoice(group.id, "brioche")).toMatchObject(asked);
    expect(await A.saveGroup(group.id, group.rev, { ...bread, min: 2, max: 2 })).toMatchObject(asked);
    expect((await A.removeChoice(group.id, "brioche", true)).ok).toBe(true);
    expect((await S.listAddonGroups(store.id))[0].short).toBe(true);
    expect(await A.setGroupItems(group.id, [b], [])).toMatchObject({ ok: false, code: "CONFIRM", message: expect.stringContaining("X-Salada não vai poder ser pedido") });
    expect(await optionsOf(b)).toEqual([]);
    // já estava fora de venda: mudar outra coisa não pergunta de novo
    expect((await A.saveChoice(group.id, { id: "frances", name: "Pão francês" })).ok).toBe(true);
    expect(told).toEqual([]);
    // volta à venda por um pão novo, não pela chave
    expect((await A.saveChoice(group.id, { id: "austr", name: "Australiano", price: 100 })).ok).toBe(true);
    expect(told).toEqual([[a]]);
  });

  it("tirar ou apagar o grupo em falta também devolve o item à venda", async () => {
    const [a, b] = [await make("X-Tudo"), await make("X-Salada")];
    const { group } = await S.createAddonGroup(store.id, bread, [a, b]);
    await S.setAddonOff(store.id, group.id, "frances", true);
    await S.setAddonOff(store.id, group.id, "brioche", true, true);
    await A.setGroupItems(group.id, [], [a]);
    await A.deleteGroup(group.id, "remove");
    expect(told).toEqual([[a], [b]]);
  });
});

describe("roupa: tamanho com quantidade", () => {
  const size = { id: "eixo_tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [{ id: "tam_p", name: "P", price: 0 }, { id: "tam_m", name: "M", price: 0 }] };
  it("não vira adicional da loja nem dá lugar a um, mesmo mandando trocar", async () => {
    const [a, b] = [await make("Vestido", [size]), await make("Saia", [size])];
    expect((await S.addonBoard(store.id)).repeats).toEqual([]);
    await expect(S.shareProductGroup(store.id, a, "eixo_tam")).rejects.toThrow();
    const { group } = await S.createAddonGroup(store.id, { name: "Tamanho", min: 1, max: 1, choices: [{ name: "P", price: 0 }] }, []);
    const r = await S.setAddonItems(store.id, group.id, [a, b], [], { swap: [a, b] });
    expect(r.own.sort()).toEqual(["Saia", "Vestido"]);
    for (const id of [a, b]) expect(await optionsOf(id)).toEqual([expect.objectContaining({ id: "eixo_tam", axis: "size" })]);
  });
});

describe("desfazer", () => {
  it("tirar dos itens volta ao mesmo lugar, com os ids antigos", async () => {
    const a = await make("A", [own("m"), own("k", 300)]);
    const { group } = await S.shareProductGroup(store.id, a, "m").then((g) => ({ group: g }));
    const before = await optionsOf(a);
    const r = await A.setGroupItems(group.id, [], [a]);
    if (!r.ok) throw new Error(r.message);
    expect((await optionsOf(a)).map((g) => g.id)).toEqual(["k"]);
    // quem tem a outra lista de mesmo nome não é perguntado de novo: é um desfazer
    expect((await A.setGroupItems(group.id, [a], [], { places: r.places })).ok).toBe(true);
    expect(await optionsOf(a)).toEqual(before);
  });

  it("itens criados no mesmo instante: a ordem é sempre a mesma, sem depender do banco", async () => {
    const [a, b] = [await make("A"), await make("B")];
    const { group } = await S.createAddonGroup(store.id, extras, [a, b]);
    await db.product.updateMany({ where: { storeId: store.id }, data: { createdAt: new Date() } });
    // regravar um item muda o lugar dele na tabela
    for (const id of [a, b, a, b, a]) {
      await db.product.update({ where: { id }, data: { description: "Feito na hora" } });
      const board = await S.addonBoard(store.id);
      expect(board.products.map((p) => p.id)).toEqual([a, b]);
      expect((await S.listAddonGroups(store.id)).find((g) => g.id === group.id)?.productIds).toEqual([a, b]);
    }
  });

  it.each(["remove", "keep"] as const)("apagar o grupo (%s) e desfazer: mesmo id, ordem, lugar e o que tinha acabado", async (how) => {
    const [a, b] = [await make("A", [own("m")]), await make("B")];
    const first = (await S.createAddonGroup(store.id, bread)).group;
    const { group } = await S.createAddonGroup(store.id, extras, [a, b]);
    await S.setAddonOff(store.id, group.id, "ovo", true);
    await db.product.update({ where: { id: a }, data: { options: (await optionsOf(a)).reverse() as never } });
    const before = [await optionsOf(a), await optionsOf(b)];
    const gone = await A.deleteGroup(group.id, how);
    if (!gone.ok) throw new Error(gone.message);
    // a tela manda o que recebeu, em JSON
    const undo = JSON.parse(JSON.stringify(gone.deleted));
    expect(await A.restoreGroup(undo)).toMatchObject({ ok: true, group: { id: group.id, productIds: [a, b] } });
    expect([await optionsOf(a), await optionsOf(b)]).toEqual(before);
    expect((await S.listAddonGroups(store.id)).map((g) => g.id)).toEqual([first.id, group.id]);
    // dois toques no Desfazer não criam outro
    expect((await A.restoreGroup(undo)).ok).toBe(true);
    expect(await db.addonGroup.count({ where: { storeId: store.id } })).toBe(2);
    // outra loja com o mesmo pacote não alcança nada desta
    as = other;
    expect(await A.restoreGroup(undo)).toMatchObject({ ok: true, group: { productIds: [] } });
    expect([await optionsOf(a), await optionsOf(b)]).toEqual(before);
    expect((await A.restoreGroup(null as never)).ok).toBe(false);
  });

  it("junta, apaga deixando cópia e junta de novo: a sacola do começo continua valendo", async () => {
    const [a, b] = [await make("A", [own("m")]), await make("B", [own("n")])];
    const merge = async () => A.mergeGroups((await S.addonBoard(store.id)).repeats[0].key);
    const one = await merge();
    if (!one.ok) throw new Error(one.message);
    await A.deleteGroup(one.group!.id, "keep");
    // não é algo digitado de novo: a página fala em cópias
    expect((await S.addonBoard(store.id)).repeats).toMatchObject([{ copies: true, items: [{ id: a }, { id: b }] }]);
    expect((await merge()).ok).toBe(true);
    expect((await optionsOf(a))[0].choices[0].was).toEqual([one.group!.choices[0].id, "ma"]);
    for (const id of ["ma", one.group!.choices[0].id]) await expect(place(a, [id])).resolves.toBeTruthy();
  });
});

describe("item com uma lista só dele", () => {
  const mine = { ...extras, id: "meu", max: 2, choices: [{ id: "mb", name: "Bacon", price: 800 }] };
  it("ligar não soma dois “Adicionais”: fica de fora até mandar trocar, e o desfazer devolve o dele", async () => {
    const [a, b] = [await make("X-Tudo", [mine, own("m")]), await make("X-Salada")];
    const { group } = await S.createAddonGroup(store.id, extras);
    expect((await S.addonBoard(store.id)).products[0].own).toMatchObject([{ id: "meu", name: "Adicionais", choices: [{ id: "mb", name: "Bacon", price: 800 }] }]);
    expect(await A.setGroupItems(group.id, [a, b], [])).toMatchObject({ ok: true, group: { productIds: [b] }, message: expect.stringContaining("Não entrou em X-Tudo: já tem outro “Adicionais”.") });
    const r = await A.setGroupItems(group.id, [a], [], { swap: [a] });
    if (!r.ok) throw new Error(r.message);
    expect(await optionsOf(a)).toMatchObject([{ lib: group.id, choices: [{ id: "bacon", price: 500, was: "mb" }, { id: "ovo" }] }, { id: "m" }]);
    expect((await A.setGroupItems(group.id, [], [a], { places: r.places })).ok).toBe(true);
    expect(await optionsOf(a)).toMatchObject([{ id: "meu", choices: [{ id: "mb", price: 800 }] }, { id: "m" }]);
    expect((await optionsOf(a))[0].lib).toBeUndefined();
  });

  it("fazer o mesmo na lista dele: acabou e preço, só do que é da loja e é só do item", async () => {
    const a = await make("X-Tudo", [mine]);
    const { group } = await S.createAddonGroup(store.id, extras, [await make("X-Salada")]);
    expect(await A.changeOwn([{ productId: a, groupId: "meu", choiceId: "mb", off: true }])).toMatchObject({ ok: true, message: "Mudado também em 1 item." });
    expect((await optionsOf(a))[0].choices[0]).toMatchObject({ off: true, price: 800 });
    await A.changeOwn([{ productId: a, groupId: "meu", choiceId: "mb", price: 650 }]);
    expect((await optionsOf(a))[0].choices[0]).toMatchObject({ off: true, price: 650 });
    expect((await A.changeOwn([{ productId: a, groupId: "meu", choiceId: "mb", price: -5 }])).ok).toBe(false);
    as = other;
    await A.changeOwn([{ productId: a, groupId: "meu", choiceId: "mb", off: false }]);
    expect((await optionsOf(a))[0].choices[0].off).toBe(true);
    expect(group.choices[0].price).toBe(500);
  });

  it("grupo que a página recusaria não é oferecido para juntar", async () => {
    const twice = (id: string) => ({ ...own(id), choices: [{ id: `${id}1`, name: "Bacon", price: 100 }, { id: `${id}2`, name: "bacon", price: 200 }] });
    await make("A", [twice("x")]);
    await make("B", [twice("y")]);
    expect((await S.addonBoard(store.id)).repeats).toEqual([]);
  });
});

describe("itens parados", () => {
  it("conta só o que está à venda e ninguém consegue pedir", async () => {
    const [a, b, c] = [await make("X-Tudo"), await make("X-Salada"), await make("Guardado", [], { available: false })];
    const { group } = await S.createAddonGroup(store.id, bread, [a, b, c]);
    expect(await S.countStuckItems(store.id)).toBe(0);
    await S.setAddonOff(store.id, group.id, "frances", true);
    expect(await S.countStuckItems(store.id)).toBe(0);
    await S.setAddonOff(store.id, group.id, "brioche", true, true);
    expect(await S.countStuckItems(store.id)).toBe(2);
    expect(await S.countStuckItems(other.id)).toBe(0);
  });
});

describe("reenvio e trava", () => {
  it("criar o mesmo grupo de novo acha o primeiro; o mesmo id com outro conteúdo vira outro grupo", async () => {
    const a = await make("A");
    const [one, two] = await Promise.all([A.createGroup(extras, [a]), A.createGroup(extras, [a])]);
    expect([one.ok, two.ok]).toEqual([true, true]);
    expect(await db.addonGroup.count({ where: { storeId: store.id } })).toBe(1);
    const other = await S.createAddonGroup(store.id, { ...extras, name: "Extras" }, [a]);
    expect(other.group.choices.map((c) => c.id)).not.toContain("bacon");
    expect(await optionsOf(a)).toHaveLength(2);
  });

  it("“acabou” em muitos itens junto com cancelamentos não se travam", async () => {
    const items = await Promise.all(Array.from({ length: 12 }, (_, i) => make(`Item ${i}`, [], { stock: 50, sortOrder: 12 - i })));
    const { group } = await S.createAddonGroup(store.id, extras, items);
    const { cancelOrderByStore } = await import("@/lib/orders");
    const order = () =>
      createAppOrder(
        { idemKey: randomUUID(), storeId: store.id, lines: items.map((productId) => ({ productId, qty: 1, note: "", options: [] })), mode: "PICKUP", coupon: null, customer: { name: TAG, phone: String(phone++), address: "", reference: "" }, payment: "PIX", changeFor: null },
        null,
      );
    for (let i = 0; i < 4; i++) {
      const o = await order();
      await Promise.all([cancelOrderByStore(store.id, o.id, "Teste"), order(), S.setAddonOff(store.id, group.id, "bacon", i % 2 === 0), S.setAddonOff(store.id, group.id, "ovo", i % 2 === 0)]);
    }
    expect((await db.product.findMany({ where: { storeId: store.id }, select: { stock: true } })).map((p) => p.stock)).toEqual(items.map(() => 46));
  });

  it("reenvio igual depois de o grupo virar da loja não aparece como pedido mudado", async () => {
    const a = await make("A", [own("m")]);
    const input = { idemKey: randomUUID(), storeId: store.id, lines: [{ productId: a, qty: 1, note: "", options: ["ma"] }], mode: "PICKUP" as const, coupon: null, customer: { name: TAG, phone: String(phone++), address: "", reference: "" }, payment: "PIX" as const, changeFor: null };
    const first = await createAppOrder(input, null);
    const shared = await S.shareProductGroup(store.id, a, "m");
    const again = await createAppOrder({ ...input, lines: [{ ...input.lines[0], options: [shared.choices[0].id] }] }, null);
    expect(again).toMatchObject({ id: first.id, resent: true });
    expect(again.changed).toBeUndefined();
    expect((await createAppOrder({ ...input, lines: [{ ...input.lines[0], options: [shared.choices[1].id] }] }, null)).changed).toBe(true);
  });
});

describe("juntar e usar em outros itens", () => {
  it("junta só quando pedem; sacola com os ids antigos continua valendo", async () => {
    const [a, b, c] = [await make("A", [own("m")]), await make("B", [own("n")]), await make("C", [own("k", 300)])];
    const { repeats, groups } = await S.addonBoard(store.id);
    expect(groups).toEqual([]);
    expect(repeats).toMatchObject([{ name: "Molhos", items: [{ id: a }, { id: b }] }]);
    const r = await A.mergeGroups(repeats[0].key);
    expect(r).toMatchObject({ ok: true, group: { productIds: [a, b], max: 20 } });
    expect((await optionsOf(c))[0].lib).toBeUndefined();
    const o = await place(b, ["na"]);
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { subtotal: true, items: true } });
    expect(saved.subtotal).toBe(2100);
    expect(JSON.stringify(saved.items)).toContain("Barbecue");
    expect((await S.addonBoard(store.id)).repeats).toEqual([]);
    expect(await A.mergeGroups(repeats[0].key)).toMatchObject({ ok: false, code: "CHANGED" });
  });

  it("grupo do item vira da loja uma vez só, mesmo com dois toques; quantidade não vira", async () => {
    const pack = { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "c", name: "Cento", units: 100, price: 0 }] };
    const a = await make("A", [pack, own("m")]);
    const done = await Promise.all([A.shareGroup(a, "m"), A.shareGroup(a, "m")]);
    expect(done.some((r) => r.ok)).toBe(true);
    expect(await db.addonGroup.count({ where: { storeId: store.id } })).toBe(1);
    expect((await optionsOf(a))[1]).toMatchObject({ choices: [{ was: "ma" }, { was: "mb" }] });
    expect((await A.shareGroup(a, "q")).ok).toBe(false);
  });
});

describe("excluir a loja ou a conta", () => {
  it("fechar a loja leva os grupos", async () => {
    const s = await makeStore((await makeUser("MERCHANT")).id);
    await S.createAddonGroup(s.id, extras);
    await closeStore(s);
    expect(await db.addonGroup.count({ where: { storeId: s.id } })).toBe(0);
  });
  it("excluir a conta leva os grupos da loja dela", async () => {
    const u = await makeUser("MERCHANT");
    const s = await makeStore(u.id);
    await S.createAddonGroup(s.id, extras);
    expect((await eraseAccount(u.id)).ok).toBe(true);
    expect(await db.addonGroup.count({ where: { storeId: s.id } })).toBe(0);
  });
});
