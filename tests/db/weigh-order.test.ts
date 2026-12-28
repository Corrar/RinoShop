/** Pedido por kg ou medida: preço no servidor, reenvio, estoque, Pix que espera a balança, pesar, corrigir e quem pode. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
const jobs: Promise<unknown>[] = [];
const pushes: { to: string; title: string; body: string }[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me, requireUser: async () => me, requireMerchant: async () => ({ user: me, store: { id: storeId } }) }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const { advanceOrder, cancelOrderByStore, claimOrderPix, createAppOrder, getBoardOrder, getTrackedOrder, OrderError, placedBefore, priceOrder, readOrderItems, setOrderPixPaid, watchOrder, weighOrder } = await import("@/lib/orders");
const { weighOrderAction } = await import("@/app/painel/pedidos/actions");
const { acceptInvite, inviteStaff, removeStaff, courierDeliveries, advanceDelivery } = await import("@/lib/staff");
const { getCartPreview } = await import("@/lib/cart-preview");
const { getOrderInsights, getWaitingOrders } = await import("@/lib/queries/merchant");
const { getRewardProduct, listRewardProducts } = await import("@/lib/loyalty-server");
type Input = import("@/lib/orders").CheckoutInput;

const TAG = `peso-${randomUUID().slice(0, 8)}`;
const nb = (s: string) => s.replace(/\u00a0/g, " ");
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const KG = { unit: "kg", min: 1000, step: 500, weigh: true };
let owner: U, client: U, clerk: U, courier: U, stranger: U;
let storeId = "", otherStore = "";
let cake = "", soda = "", ribbon = "", salgado = "", free = "";
let courierMember = "";

const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const product = (name: string, price: number, extra: object = {}) => db.product.create({ data: { storeId, name, price, ...extra }, select: { id: true } }).then((p) => p.id);

let phone = 18992100000;
type Line = Input["lines"][number];
/** bolo de 2 kg com ninho (+R$ 15/kg) e topo (R$ 25): R$ 205,00 */
const bolo = (over: Partial<Line> = {}): Line => ({ productId: cake, qty: 1, amount: 2000, note: "", options: ["ninho", "topo"], ...over });
const input = (over: Partial<Input> = {}): Input =>
  ({ idemKey: randomUUID(), storeId, lines: [bolo()], mode: "PICKUP", coupon: null, customer: { name: "Cliente Peso", phone: String(phone++), address: "", reference: "" }, payment: "PIX", changeFor: null, ...over }) as Input;
const place = (over: Partial<Input> = {}, userId: string | null = null) => createAppOrder(input(over), userId);
const accepted = async (over: Partial<Input> = {}, userId: string | null = null) => {
  const o = await place(over, userId);
  await advanceOrder(storeId, o.id, "NEW");
  return o;
};
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { lines: true } });
const w = (amount: number, index = 0) => [{ index, amount }];

beforeAll(async () => {
  [owner, client, clerk, courier, stranger] = await Promise.all([user("dona", "MERCHANT"), user("cliente"), user("atendente"), user("entregador"), user("estranho")]);
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const mk = (slug: string) =>
    db.store.create({
      data: { slug, ownerId: owner.id, categoryId: category.id, name: "Doceria Peso", status: "ACTIVE", openingHours: allDay, deliveryAvailable: true, pickupAvailable: true, deliveryFee: 700, pixKey: "peso@teste.vitraa" },
      select: { id: true },
    });
  storeId = (await mk(TAG)).id;
  otherStore = (await mk(`${TAG}-b`)).id;
  cake = await product("Bolo de festa", 7500, {
    measure: KG,
    // sobrou um número de estoque de quando era vendido por unidade
    stock: 3,
    options: [
      { id: "sabor", name: "Sabor", min: 1, max: 1, role: "flavor", choices: [{ id: "choc", name: "Chocolate", price: 0, per: true }, { id: "ninho", name: "Ninho", price: 1500, per: true }] },
      { id: "extra", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "topo", name: "Topo de bolo", price: 2500 }] },
    ],
  });
  ribbon = await product("Recheio no pote", 1000, { measure: { unit: "100g", min: 1000, step: 1000, weigh: true } });
  free = await product("Suco da casa", 1200, { measure: { unit: "l", min: 1000, step: 500, weigh: false } });
  soda = await product("Vela de aniversário", 800, { stock: 5 });
  salgado = await product("Coxinha", 7500, {
    options: [
      { id: "qtd", name: "Quantidade", min: 1, max: 1, role: "pack", choices: [{ id: "meio", name: "Meio cento", price: 0, units: 50 }, { id: "cento", name: "Cento", price: 0, units: 100 }] },
      { id: "sab", name: "Sabor", min: 1, max: 1, role: "flavor", choices: [{ id: "frango", name: "Frango", price: 0, by: { meio: 0, cento: 5500 } }, { id: "camarao", name: "Camarão", price: 1500, by: { meio: 1500, cento: 8000 } }] },
    ],
  });
  await db.coupon.createMany({
    data: [
      { storeId, code: "DEZ", title: "10%", oncePerCustomer: false, discountType: "PERCENT", discountValue: 10, minOrder: 20000 },
      { storeId, code: "VINTE", title: "R$ 20", oncePerCustomer: false, discountType: "FIXED", discountValue: 2000 },
      { storeId, code: "BRINDE", title: "Um docinho", oncePerCustomer: false, discountType: "GIFT", discountValue: 0 },
    ],
  });
  const join = async (u: U, role: "ATTENDANT" | "COURIER") => {
    const { id, token } = await inviteStaff(storeId, u.name, role);
    await acceptInvite(token, u.id);
    return id;
  };
  await join(clerk, "ATTENDANT");
  courierMember = await join(courier, "COURIER");
});
beforeEach(async () => {
  await Promise.all(jobs.splice(0));
  pushes.length = 0;
  me = null;
});
afterAll(async () => {
  await Promise.all(jobs.splice(0));
  const mine = { storeId: { in: [storeId, otherStore] } };
  await db.order.deleteMany({ where: mine });
  await db.coupon.deleteMany({ where: mine });
  await db.storeEvent.deleteMany({ where: mine });
  await db.product.deleteMany({ where: mine });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherStore] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("preço e gravação", () => {
  it("2 kg com ninho e topo: R$ 205,00 aproximado, com a medida gravada", async () => {
    const o = await place({ expectedTotal: 20500 });
    const saved = await row(o.id);
    expect(saved).toMatchObject({ subtotal: 20500, total: 20500, itemCount: 1, lines: [{ qty: 1, unitPrice: 20500 }] });
    expect(readOrderItems(saved.items)[0]).toMatchObject({
      qty: 1, unitPrice: 20500, priceType: "ABOUT", measure: { unit: "kg", asked: 2000, amount: 2000, rate: 7500, weigh: true },
      options: [{ id: "med_amount", group: "Peso", name: "2 kg", price: 0 }, { id: "ninho", price: 1500, per: true }, { id: "topo", price: 2500 }],
    });
  });

  it("medida que não pesa já sai com o valor fechado", async () => {
    const o = await accepted({ lines: [{ productId: free, qty: 1, amount: 1500, note: "" }] });
    const t = (await getTrackedOrder(o.id, o.token, null))!;
    expect(t.total).toBe(1800);
    expect(t.items[0].priceType).toBeUndefined();
    expect(t.pix).toMatchObject({ state: "PAY", amount: 1800 });
    expect(await advanceOrder(storeId, o.id, "ACCEPTED")).toBe("READY");
  });

  it("por quantidade: o sabor vale o preço da quantidade escolhida", async () => {
    const o = await place({ lines: [{ productId: salgado, qty: 2, note: "", options: ["cento", "camarao"] }], expectedTotal: 31000 });
    expect(o.total).toBe(31000);
    await expect(place({ lines: [{ productId: salgado, qty: 1, note: "", options: ["camarao"] }] })).rejects.toThrow("As opções de Coxinha mudaram");
  });

  it("quantidade que a tela não monta é recusada com texto claro", async () => {
    const refuse = (line: Partial<Line>, text: string) => expect(place({ lines: [bolo(line)] })).rejects.toThrow(text);
    await refuse({ amount: undefined }, "este item agora é vendido por kg. Abra o item e escolha a quantidade.");
    await refuse({ amount: undefined, qty: 3 }, "vendido por kg");
    await refuse({ qty: 3 }, "vendido por kg");
    await refuse({ amount: 500 }, "a partir de 1 kg");
    await refuse({ amount: 2001 }, "a loja mudou as quantidades");
    await expect(place({ lines: [{ productId: soda, qty: 1, amount: 2000, note: "" }] })).rejects.toThrow("Vela de aniversário: a loja mudou o jeito de vender este item.");
    // 300 de "100 g" não são 300 de kg: a medida em que o cliente escolheu vai junto (tela antiga não manda)
    const pot = (unit?: "100g" | "kg", amount = 3000): Line => ({ productId: ribbon, qty: 1, amount, note: "", ...(unit ? { unit } : {}) });
    await expect(place({ lines: [pot("kg")] })).rejects.toThrow("Recheio no pote: este item mudou desde que você abriu a sacola e agora é vendido por 100 g.");
    expect((await place({ lines: [pot("100g")] })).total).toBe(3000);
    expect((await place({ lines: [pot()] })).total).toBe(3000);
    // a medida não entra como opção escolhida
    await expect(place({ lines: [bolo({ options: ["ninho", "med_amount"] })] })).rejects.toThrow(OrderError);
  });

  it("valor que não cabe no pedido é recusado antes do banco", async () => {
    const gold = await product("Peça de ouro", 90_000_000, { measure: KG });
    await expect(place({ lines: [{ productId: gold, qty: 1, amount: 400_000, note: "" }] })).rejects.toThrow("O valor passou do máximo");
  });

  it("estoque antigo do item por medida não baixa, não trava e não volta no cancelamento", async () => {
    const o = await place({ lines: [bolo(), bolo({ amount: 1500, note: "sem glúten" }), { productId: soda, qty: 2, note: "" }] });
    const stock = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock;
    expect([await stock(cake), await stock(soda)]).toEqual([3, 3]);
    await cancelOrderByStore(storeId, o.id, "teste de estoque");
    expect([await stock(cake), await stock(soda)]).toEqual([3, 5]);
  });

  it("prévia da sacola: valor aproximado da quantidade guardada", async () => {
    const p = await getCartPreview(storeId, [{ productId: cake, qty: 1, amount: 2000, options: ["ninho", "topo"] }]);
    expect(p).toMatchObject({ subtotal: 20500, estimate: "ABOUT", count: 1 });
  });

  it("vendido por kg ou por quantidade não pode ser prêmio do cartão", async () => {
    expect(await getRewardProduct(storeId, cake)).toMatchObject({ usable: false });
    const ids = (await listRewardProducts(storeId)).map((p) => p.id);
    expect(ids).toContain(soda);
    expect(ids).not.toContain(cake);
    expect(ids).not.toContain(salgado);
  });
});

describe("reenvio com a mesma chave", () => {
  it("igual devolve o mesmo pedido; outro peso avisa que mudou; pesar no meio não conta como mudança", async () => {
    const first = input({ expectedTotal: 20500, coupon: null });
    const o = await createAppOrder(first, null);
    expect(await placedBefore(first, null)).toMatchObject({ id: o.id });
    expect((await placedBefore(first, null))?.changed).toBeUndefined();
    expect((await placedBefore({ ...first, lines: [bolo({ amount: 2500 })], expectedTotal: undefined }, null))?.changed).toBe(true);
    await advanceOrder(storeId, o.id, "NEW");
    expect((await weighOrder(storeId, o.id, w(2150))).ok).toBe(true);
    expect((await placedBefore(first, null))?.changed).toBeUndefined();
  });

  it("com cupom de porcentagem e troco que saiu ao pesar, continua sendo o mesmo", async () => {
    const first = input({ coupon: "DEZ", payment: "CASH", changeFor: 19000, expectedTotal: 18450 });
    const o = await createAppOrder(first, null);
    await advanceOrder(storeId, o.id, "NEW");
    expect(await weighOrder(storeId, o.id, w(2200))).toMatchObject({ ok: true, total: 20070, changeShort: 19000 });
    expect((await placedBefore(first, null))?.changed).toBeUndefined();
  });
});

describe("a balança antes do Pronto e do Pix", () => {
  it("não avança nem abre o Pix sem pesar", async () => {
    const o = await accepted();
    await expect(advanceOrder(storeId, o.id, "ACCEPTED")).rejects.toThrow("Falta pesar ou medir: Bolo de festa.");
    expect((await getTrackedOrder(o.id, o.token, null))?.pix).toMatchObject({ state: "WAITING", payload: null, amount: null, weighing: true });
    expect((await getBoardOrder(storeId, o.id))?.pix?.state).toBe("WAITING");
    await expect(claimOrderPix(o.id, o.token, null)).rejects.toThrow("depois que a loja pesar");
    await expect(setOrderPixPaid(storeId, o.id, true)).rejects.toThrow("Falta pesar");
    expect((await row(o.id)).status).toBe("ACCEPTED");
  });

  it("pesar fecha o valor, marca Pronto, abre o Pix e atualiza a linha", async () => {
    const o = await accepted();
    expect(await weighOrder(storeId, o.id, w(2150))).toEqual({ ok: true, total: 21850, status: "READY", changed: true, corrected: false, changeShort: null });
    const saved = await row(o.id);
    expect(saved).toMatchObject({ status: "READY", subtotal: 21850, total: 21850, itemCount: 1 });
    expect(saved.readyAt).not.toBeNull();
    expect(saved.lines[0].unitPrice).toBe(21850);
    expect((saved.lines[0].options as { name: string }[])[0].name).toBe("2,15 kg (pediu 2 kg)");
    // o que não vai para a tela continua gravado
    expect((saved.items as { stocked?: boolean }[])[0].stocked).toBe(false);
    const t = (await getTrackedOrder(o.id, o.token, null))!;
    expect(t.items[0].priceType).toBeUndefined();
    expect(t.pix).toMatchObject({ state: "PAY", amount: 21850 });
    expect(t).toMatchObject({ total: 21850, items: [{ unitPrice: 21850, measure: { asked: 2000, amount: 2150, done: true } }] });
    expect(t.items[0]).not.toHaveProperty("off");
    expect(await advanceOrder(storeId, o.id, "READY")).toBe("COMPLETED");
    expect(await weighOrder(storeId, o.id, w(2000))).toMatchObject({ ok: false, code: "CHANGED" });
  });

  it("dois itens: pesar um só grava e espera o outro; linhas iguais ficam cada uma com o seu peso", async () => {
    const o = await accepted({ lines: [bolo(), { productId: soda, qty: 1, note: "" }, bolo()] });
    expect(await weighOrder(storeId, o.id, w(2150, 2))).toMatchObject({ ok: true, status: "ACCEPTED", total: 43150 });
    await expect(advanceOrder(storeId, o.id, "ACCEPTED")).rejects.toThrow("Falta pesar");
    expect(await weighOrder(storeId, o.id, w(1900, 0))).toMatchObject({ ok: true, status: "READY", total: 19600 + 800 + 21850 });
    expect((await row(o.id)).lines.map((l) => l.unitPrice).sort((a, b) => a - b)).toEqual([800, 19600, 21850]);
  });

  it("index e peso malandros, item que não pesa e pedido novo são recusados sem gravar nada", async () => {
    const o = await accepted({ lines: [bolo(), { productId: soda, qty: 1, note: "" }] });
    const bad = [w(2000, 9), w(2000, -1), w(2000, 0.5), w(2000, 1), [...w(2000), ...w(2100)], w(0), w(-5), w(2000.5), w(1_000_001), w(NaN), []];
    for (const weights of bad) expect(await weighOrder(storeId, o.id, weights, { confirmed: true })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await row(o.id)).toMatchObject({ status: "ACCEPTED", total: 21300 });
    expect(await weighOrder(storeId, (await place()).id, w(2000))).toMatchObject({ ok: false, code: "INVALID", message: "Aceite o pedido antes de informar o peso." });
  });

  it("pedido de outra loja não é encontrado", async () => {
    const o = await accepted();
    expect(await weighOrder(otherStore, o.id, w(2150))).toMatchObject({ ok: false, code: "INVALID", message: "Pedido não encontrado." });
    expect((await row(o.id)).total).toBe(20500);
  });

  it("mais de 15% acima pede para combinar; o segundo toque confirma", async () => {
    const o = await accepted();
    expect(await weighOrder(storeId, o.id, w(2300))).toMatchObject({ ok: true });
    const p = await accepted();
    expect(await weighOrder(storeId, p.id, w(2310))).toEqual({ ok: false, code: "TOO_MUCH", message: "Bolo de festa: deu 2,31 kg e o cliente pediu 2 kg. Combine com ele antes e confirme de novo." });
    expect((await row(p.id)).status).toBe("ACCEPTED");
    expect(await weighOrder(storeId, p.id, w(2310), { confirmed: true })).toMatchObject({ ok: true, total: 23290 });
  });

  it("menos da metade do pedido também pede o segundo toque, com o motivo dele", async () => {
    const o = await accepted();
    expect(await weighOrder(storeId, o.id, w(200))).toEqual({ ok: false, code: "TOO_MUCH", message: "Bolo de festa: deu 0,2 kg e o cliente pediu 2 kg. É bem menos que o pedido. Confira o número e confirme de novo." });
    expect(await row(o.id)).toMatchObject({ status: "ACCEPTED", total: 20500 });
    expect(await weighOrder(storeId, o.id, w(200), { confirmed: true })).toMatchObject({ ok: true, total: 4300 });
    expect(await weighOrder(storeId, (await accepted()).id, w(1000))).toMatchObject({ ok: true });
  });

  it("pedido antigo, sem o campo, segue como sempre", async () => {
    const o = await accepted({ lines: [{ productId: soda, qty: 1, note: "" }] });
    await db.order.update({ where: { id: o.id }, data: { items: [{ productId: soda, name: "Vela de aniversário", qty: 1, unitPrice: 800, note: "" }] } });
    expect(await weighOrder(storeId, o.id, w(1000))).toMatchObject({ ok: false, code: "INVALID" });
    expect(await advanceOrder(storeId, o.id, "ACCEPTED")).toBe("READY");
  });
});

describe("cupom, prêmio e troco ao pesar", () => {
  it("cupom de 10% acompanha o peso e não se perde abaixo do mínimo, mesmo apagado no meio", async () => {
    const o = await accepted({ coupon: "DEZ", mode: "DELIVERY", neighborhood: "Centro", customer: { name: "Cliente Peso", phone: String(phone++), address: "Rua A, 10", reference: "" } });
    expect(await row(o.id)).toMatchObject({ subtotal: 20500, discount: 2050, total: 20500 - 2050 + 700, couponCode: "DEZ" });
    // a tela da loja recebe a regra do desconto e mostra o total certo enquanto digita o peso
    expect((await getBoardOrder(storeId, o.id))!.off).toEqual({ pct: 10 });
    const coupon = await db.coupon.findFirstOrThrow({ where: { storeId, code: "DEZ" } });
    await db.coupon.delete({ where: { id: coupon.id } });
    try {
      // 1,8 kg = R$ 187,00: abaixo do mínimo de R$ 200,00
      expect(await weighOrder(storeId, o.id, w(1800))).toMatchObject({ ok: true, total: 18700 - 1870 + 700 });
    } finally {
      await db.coupon.create({ data: coupon });
    }
    expect(await row(o.id)).toMatchObject({ subtotal: 18700, discount: 1870, deliveryCharged: 700, couponCode: "DEZ" });
  });

  it("cupom de valor fixo e brinde ficam iguais", async () => {
    const a = await accepted({ coupon: "VINTE" });
    expect(await weighOrder(storeId, a.id, w(2150))).toMatchObject({ total: 19850 });
    expect((await row(a.id)).discount).toBe(2000);
    const b = await accepted({ coupon: "BRINDE" });
    expect(await weighOrder(storeId, b.id, w(2150))).toMatchObject({ total: 21850 });
    expect((await row(b.id)).giftTitle).toBe("Um docinho");
  });

  it("prêmio de porcentagem: refeito com o teto do dia do pedido, e volta se cancelar", async () => {
    const rules = { loyaltyEnabled: true, loyaltyRewardType: "PERCENT", loyaltyRewardPercent: 20, loyaltyMaxDiscount: 4000 };
    await db.store.update({ where: { id: storeId }, data: rules });
    await db.loyaltyCard.create({ data: { storeId, userId: client.id, rewards: 1 } });
    try {
      const o = await accepted({ useReward: true }, client.id);
      expect(await row(o.id)).toMatchObject({ loyaltyDiscount: 4000, total: 16500 });
      // a loja mudou a regra depois: vale a do pedido
      await db.store.update({ where: { id: storeId }, data: { loyaltyRewardPercent: 50, loyaltyMaxDiscount: null } });
      expect(await weighOrder(storeId, o.id, w(1700))).toMatchObject({ total: 17800 - 3560 });
      expect(await row(o.id)).toMatchObject({ loyaltyDiscount: 3560, discount: 3560 });
      await cancelOrderByStore(storeId, o.id, "teste do prêmio");
      expect((await db.loyaltyCard.findFirstOrThrow({ where: { storeId, userId: client.id } })).rewards).toBe(1);
    } finally {
      await db.loyaltyCard.deleteMany({ where: { storeId } });
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: false } });
    }
  });

  it("o pedido de troco fica gravado, mesmo quando deixa de cobrir o total", async () => {
    const o = await accepted({ payment: "CASH", changeFor: 21000 });
    expect(await weighOrder(storeId, o.id, w(2050))).toMatchObject({ total: 20950, changeShort: null });
    expect((await row(o.id)).changeFor).toBe(21000);
    expect(await weighOrder(storeId, o.id, w(2150))).toMatchObject({ total: 21850, changeShort: 21000, corrected: true });
    // some daqui e a loja leria "sem troco" de quem pediu troco
    expect((await row(o.id)).changeFor).toBe(21000);
  });
});

describe("corrigir e corridas", () => {
  it("Pronto: corrige até o cliente avisar o Pix ou a loja confirmar", async () => {
    const o = await accepted();
    await weighOrder(storeId, o.id, w(2150));
    expect(await weighOrder(storeId, o.id, w(2100))).toMatchObject({ ok: true, total: 21400, corrected: true, status: "READY" });
    await claimOrderPix(o.id, o.token, null);
    expect(await weighOrder(storeId, o.id, w(2000))).toMatchObject({ ok: false, code: "PAID" });
    // o toque repetido com o peso que já vale não é erro
    expect(await weighOrder(storeId, o.id, w(2100))).toMatchObject({ ok: true, changed: false });
    await setOrderPixPaid(storeId, o.id, true);
    expect(await weighOrder(storeId, o.id, w(2000))).toMatchObject({ ok: false, code: "PAID" });
    expect((await row(o.id)).total).toBe(21400);
  });

  it("'Já paguei' com o valor antigo na tela é recusado; com o certo, vale", async () => {
    const o = await accepted();
    await weighOrder(storeId, o.id, w(2150));
    const seen = (await getTrackedOrder(o.id, o.token, null))!.pix!.amount!;
    await weighOrder(storeId, o.id, w(2500), { confirmed: true });
    const err = await claimOrderPix(o.id, o.token, null, seen).then(() => null, (e: Error) => e);
    expect(err).toBeInstanceOf(OrderError);
    expect(nb(err!.message)).toBe("O valor mudou para R$ 250,00. Confira antes de avisar que pagou.");
    expect((await row(o.id)).pixClaimedAt).toBeNull();
    const now = (await getTrackedOrder(o.id, o.token, null))!.pix!.amount;
    expect(await claimOrderPix(o.id, o.token, null, now)).toEqual({ first: true });
    // já avisou: o toque repetido não vira erro
    expect(await claimOrderPix(o.id, o.token, null, seen)).toEqual({ first: false });
  });

  it("correção e 'Já paguei' juntos: o aviso nunca fica num valor que o cliente não viu", async () => {
    for (let i = 0; i < 8; i++) {
      const o = await accepted();
      await weighOrder(storeId, o.id, w(2150));
      const [, claim] = await Promise.allSettled([weighOrder(storeId, o.id, w(2000)), claimOrderPix(o.id, o.token, null, 21850)]);
      const now = await row(o.id);
      expect(now.pixClaimedAt !== null).toBe(claim.status === "fulfilled");
      if (now.pixClaimedAt) expect(now.total).toBe(21850);
      else expect(now.total).toBe(20500);
    }
  });

  it("dois toques juntos: pesa uma vez só", async () => {
    const o = await accepted();
    const res = await Promise.all([1, 2, 3].map(() => weighOrder(storeId, o.id, w(2150), { from: "ACCEPTED" })));
    expect(res.every((r) => r.ok && r.total === 21850)).toBe(true);
    expect(res.filter((r) => r.ok && r.changed)).toHaveLength(1);
  });

  it("dois aparelhos com pesos diferentes: a tela velha não troca o que o outro acabou de pesar", async () => {
    const o = await accepted();
    const res = await Promise.all([w(2150), w(2050)].map((x) => weighOrder(storeId, o.id, x, { from: "ACCEPTED" })));
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(res.find((r) => !r.ok)).toMatchObject({ code: "CHANGED" });
    const won = res.find((r) => r.ok) as { total: number };
    expect((await row(o.id)).total).toBe(won.total);
  });

  it("cliente avisa o Pix enquanto a loja corrige: ou corrige antes, ou não corrige", async () => {
    for (let i = 0; i < 6; i++) {
      const o = await accepted();
      await weighOrder(storeId, o.id, w(2150));
      const [fix, claim] = await Promise.all([weighOrder(storeId, o.id, w(2000)), claimOrderPix(o.id, o.token, null)]);
      const now = await row(o.id);
      expect(claim.first).toBe(true);
      expect(now.pixClaimedAt).not.toBeNull();
      if (fix.ok) expect(now.total).toBe(20500);
      else {
        expect(fix.code).toBe("PAID");
        expect(now.total).toBe(21850);
      }
    }
  });

  it("cancelar e pesar juntos: nunca volta de cancelado", async () => {
    for (let i = 0; i < 4; i++) {
      const o = await accepted();
      await Promise.all([weighOrder(storeId, o.id, w(2150)), cancelOrderByStore(storeId, o.id, "desistiu da compra")]);
      expect((await row(o.id)).status).toBe("CANCELLED");
    }
  });
});

describe("ação do painel e avisos", () => {
  it("dona e atendente pesam; entregador, estranho, quem saiu e sem login não", async () => {
    const o = await accepted();
    for (const u of [null, stranger, courier]) {
      me = u;
      expect(await weighOrderAction({ orderId: o.id, weights: w(2150) })).toMatchObject({ ok: false, message: expect.stringContaining("não tem acesso") });
    }
    const { id, token } = await inviteStaff(storeId, "Saiu", "ATTENDANT");
    await acceptInvite(token, stranger.id);
    await removeStaff(storeId, id);
    me = stranger;
    expect((await weighOrderAction({ orderId: o.id, weights: w(2150) })).ok).toBe(false);
    expect((await row(o.id)).total).toBe(20500);
    me = clerk;
    expect(await weighOrderAction({ orderId: o.id, weights: w(2150), from: "ACCEPTED" })).toMatchObject({ ok: true, status: "READY", total: 21850 });
    me = owner;
    expect(await weighOrderAction({ orderId: o.id, weights: w(2100), from: "READY" })).toMatchObject({ ok: true, total: 21400 });
  });

  it("entrada torta não vira erro 500", async () => {
    me = owner;
    const o = await accepted();
    for (const raw of [null, {}, { orderId: o.id }, { orderId: o.id, weights: "x" }, { orderId: o.id, weights: [{ index: "0", amount: 2000 }] }, { orderId: o.id, weights: w(2000), from: "COMPLETED" }])
      expect(await weighOrderAction(raw)).toMatchObject({ ok: false, code: "INVALID" });
  });

  it("cliente recebe peso e total uma vez só; a correção avisa de novo; o troco que saiu avisa a loja", async () => {
    me = owner;
    const o = await accepted({ payment: "CASH", changeFor: 21000 });
    await watchOrder(o.id, o.token, null, { endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "p", auth: "a" });
    const res = await weighOrderAction({ orderId: o.id, weights: w(2150) });
    expect(nb(res.message)).toBe("Pedido pronto: total R$ 218,50. O cliente foi avisado. O troco para R$ 210,00 não cobre mais o total: combine de novo com o cliente.");
    await weighOrderAction({ orderId: o.id, weights: w(2150) });
    await Promise.all(jobs.splice(0));
    expect(pushes.map((p) => nb(`${p.title}|${p.body}`))).toEqual(["Seu pedido ficou pronto|2,15 kg, total R$ 218,50. Doceria Peso: já pode retirar."]);
    pushes.length = 0;
    expect((await weighOrderAction({ orderId: o.id, weights: w(2000) })).message).toContain("Valor corrigido");
    await Promise.all(jobs.splice(0));
    expect(pushes.map((p) => nb(`${p.title}|${p.body}`))).toEqual(["A loja corrigiu o valor do seu pedido|2 kg, total R$ 205,00. Doceria Peso conferiu a quantidade de novo."]);
  });

  it("só diz que o cliente foi avisado quando há por onde avisar", async () => {
    me = owner;
    const reach = async (id: string) => (await getBoardOrder(storeId, id))?.reach;
    // sem aviso ligado e sem conversa no WhatsApp da loja
    const o = await accepted();
    expect(await reach(o.id)).toBeNull();
    const res = await weighOrderAction({ orderId: o.id, weights: w(2150) });
    expect(res.told).toBe(false);
    expect(nb(res.message)).toBe("Pedido pronto: total R$ 218,50. Avise o cliente pelo WhatsApp.");

    const { sealToken } = await import("@/lib/oauth");
    const b = await accepted();
    const waId = `55${(await row(b.id)).customerPhone}`;
    await db.storeWhatsApp.create({ data: { storeId, wabaId: TAG, phoneNumberId: TAG, accessToken: sealToken("t") } });
    try {
      // conversa de mais de um dia: a mensagem não sai
      await db.whatsAppContact.create({ data: { storeId, waId, lastInboundAt: new Date(Date.now() - 48 * 3_600_000) } });
      expect(await reach(b.id)).toBeNull();
      await db.whatsAppContact.updateMany({ where: { storeId, waId }, data: { lastInboundAt: new Date() } });
      expect(await reach(b.id)).toBe("whatsapp");
      // número gravado sem o 9, como a Meta às vezes manda
      await db.whatsAppContact.updateMany({ where: { storeId, waId }, data: { waId: waId.replace(/^(55\d{2})9/, "$1") } });
      expect(await reach(b.id)).toBe("whatsapp");
      await db.storeWhatsApp.update({ where: { storeId }, data: { statusUpdates: false } });
      expect(await reach(b.id)).toBeNull();
    } finally {
      await db.whatsAppContact.deleteMany({ where: { storeId } });
      await db.storeWhatsApp.deleteMany({ where: { storeId } });
    }
  });

  it("com item sob orçamento junto, o aviso não chama de total fechado", async () => {
    me = owner;
    const quote = await product("Decoração da mesa", 0, { priceType: "QUOTE" });
    const o = await accepted({ lines: [bolo(), { productId: quote, qty: 1, note: "" }], payment: "CARD" });
    const res = await weighOrderAction({ orderId: o.id, weights: w(2150) });
    expect(nb(res.message)).toContain("Pedido pronto: total até agora R$ 218,50 + orçamento.");
  });
});

describe("listas, entregador e relatório", () => {
  it("mostram a quantidade e tratam o valor sem pesar como aberto", async () => {
    await db.order.deleteMany({ where: { storeId } });
    const customer = { name: "Cliente Peso", phone: String(phone++), address: "Rua A, 10", reference: "" };
    const o = await place({ mode: "DELIVERY", neighborhood: "Centro", customer, lines: [bolo(), { productId: soda, qty: 1, note: "" }], payment: "CARD" });
    const [waiting] = await getWaitingOrders(storeId);
    expect(waiting.items).toBe("1× Bolo de festa (2 kg), 1× Vela de aniversário");
    expect(nb(waiting.total)).toBe("≈ R$ 220,00");
    await advanceOrder(storeId, o.id, "NEW");
    await db.order.update({ where: { id: o.id }, data: { courierId: courierMember } });
    const [d] = (await courierDeliveries(courierMember, storeId)).open;
    expect(d).toMatchObject({ openPrice: true, items: [{ name: "Bolo de festa (2 kg)" }, { name: "Vela de aniversário" }] });
    await expect(advanceDelivery(courier.id, o.id, "ACCEPTED")).rejects.toThrow("Falta pesar ou medir: Bolo de festa.");
    expect((await getOrderInsights(storeId, 30)).recent[0].estimate).toBe("ABOUT");
    await weighOrder(storeId, o.id, w(2150));
    expect((await courierDeliveries(courierMember, storeId)).open[0]).toMatchObject({ openPrice: false, total: 23350 });
    const data = await getOrderInsights(storeId, 30);
    expect(data.revenue).toBe(23350);
    expect(data.recent[0]).toMatchObject({ estimate: null, items: [{ name: "Bolo de festa (2,15 kg)", qty: 1 }, { qty: 1 }] });
    expect(data.top.find((t) => t.productId === cake)).toMatchObject({ qty: 1, amount: "2,15 kg", revenue: 21850 });
    expect(data.top.find((t) => t.productId === soda)?.amount).toBeNull();
  });

  it("sem conta e com cupom: a conta do servidor não muda nada nos itens comuns", async () => {
    const p = await priceOrder({ storeId, lines: [{ productId: ribbon, qty: 1, amount: 3000, note: "" }], mode: "PICKUP", coupon: null });
    expect(p).toMatchObject({ total: 3000, items: [{ options: [{ name: "300 g" }], priceType: "ABOUT" }], off: null });
  });
});
