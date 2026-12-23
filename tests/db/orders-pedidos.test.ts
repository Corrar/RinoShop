/**
 * Pedidos contra o banco, numa loja criada só para estes testes (o banco local é
 * compartilhado): tudo leva o prefixo "pedidos-vt" e é apagado no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { cancelOrderByStore, createAppOrder, deleteOrderByStore, GUEST_STOCK_MAX, isLockConflict, OrderError, type CheckoutInput } from "@/lib/orders";
import { slotDay } from "@/lib/preferred-slot";

const TAG = `pedidos-vt-${randomUUID().slice(0, 8)}`;
const NAME = "Pedidos Vitest";

let ownerId = "";
let storeId = "";
let productA = "";

const input = (over: Partial<CheckoutInput> = {}): CheckoutInput => ({
  idemKey: randomUUID(),
  storeId,
  lines: [{ productId: productA, qty: 1, note: "" }],
  mode: "PICKUP",
  coupon: null,
  customer: { name: NAME, phone: "18990001000", address: "", reference: "" },
  payment: "PIX",
  changeFor: null,
  ...over,
});

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: NAME, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  ownerId = owner.id;
  const store = await db.store.create({
    data: { slug: TAG, ownerId, categoryId: category.id, name: "Pedidos Vitest", deliveryAvailable: true, pickupAvailable: true, deliveryFee: 500 },
  });
  storeId = store.id;
  productA = (await db.product.create({ data: { storeId, name: "Bolo A", price: 1000 }, select: { id: true } })).id;
});

afterAll(async () => {
  if (storeId) {
    await db.order.deleteMany({ where: { storeId } });
    await db.coupon.deleteMany({ where: { storeId } });
    await db.storeEvent.deleteMany({ where: { storeId } });
    await db.product.deleteMany({ where: { storeId } });
    await db.store.delete({ where: { id: storeId } }).catch(() => {});
  }
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("endereço de entrega", () => {
  it("endereço sem rua (', s/n, s/n') é recusado; com rua entra", async () => {
    const lixo = input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001001", address: ", s/n, s/n — Centro", reference: "" } });
    await expect(createAppOrder(lixo, null)).rejects.toThrow("Informe a rua do endereço de entrega.");
    const ok = await createAppOrder(
      input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001001", address: "Rua das Flores, 123", reference: "" } }),
      null,
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: ok.id } })).address).toBe("Rua das Flores, 123");
  });
});

describe("escolha que a loja não cadastrou", () => {
  it("sem dizer qual, o pedido é recusado; com a escolha na observação, entra e chega na loja", async () => {
    const p = await db.product.create({
      data: { storeId, name: "Frango c/ catupiry ou cheddar", description: "Colocar na observação se é com catupiry ou cheddar.", price: 2000 },
      select: { id: true },
    });
    const line = (note: string) => input({ lines: [{ productId: p.id, qty: 1, note }] });
    await expect(createAppOrder(line(""), null)).rejects.toThrow("Falta uma escolha em Frango c/ catupiry ou cheddar: Qual você quer?");
    await expect(createAppOrder(line("sem cebola"), null)).rejects.toThrow("Falta uma escolha");
    const ok = await createAppOrder(line("Opção: Cheddar · sem cebola"), null);
    expect((await db.orderItem.findFirstOrThrow({ where: { orderId: ok.id } })).note).toBe("Opção: Cheddar · sem cebola");
  });

  it("loja cadastrou as opções: a observação volta a ser livre", async () => {
    const p = await db.product.create({
      data: {
        storeId,
        name: "Refrigerante lata",
        description: "Coca\nFanta",
        price: 600,
        options: [{ id: "g1", name: "Sabor", min: 1, max: 1, choices: [{ id: "c1", name: "Coca", price: 0 }, { id: "c2", name: "Fanta", price: 0 }] }],
      },
      select: { id: true },
    });
    const ok = await createAppOrder(input({ lines: [{ productId: p.id, qty: 1, note: "", options: ["c2"] }] }), null);
    expect(ok.id).toBeTruthy();
  });
});

describe("dia preferido", () => {
  it("'Hoje, Manhã' às 21h é recusado com o motivo; a noite de hoje entra", async () => {
    const today = slotDay(new Date());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${today}T21:30:00-03:00`));
    try {
      await expect(createAppOrder(input({ preferredSlot: `${today}|MORNING` }), null)).rejects.toThrow(
        "Esse período de hoje já passou. Escolha outro dia ou horário.",
      );
      const ok = await createAppOrder(input({ preferredSlot: `${today}|EVENING` }), null);
      expect((await db.order.findUniqueOrThrow({ where: { id: ok.id } })).preferredSlot).toBe(`${today}|EVENING`);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("entrega ou retirada nunca muda calada", () => {
  it("loja desligou a entrega com a sacola aberta: recusa em vez de gravar sem endereço", async () => {
    await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: false, deliveryFee: 0 } });
    try {
      const delivery = input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001002", address: "Rua das Flores, 123", reference: "" } });
      await expect(createAppOrder({ ...delivery, expectedTotal: 1000 }, null)).rejects.toThrow(
        "A loja não está mais fazendo entrega agora. Atualize a página e escolha outra forma de receber.",
      );
      expect(await db.order.count({ where: { storeId, customerPhone: "18990001002" } })).toBe(0);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: true, deliveryFee: 500 } });
    }
  });

  it("retirada desligada também recusa; sem escolher o modo, recusa quando a loja oferece algum", async () => {
    await db.store.update({ where: { id: storeId }, data: { pickupAvailable: false } });
    try {
      await expect(createAppOrder(input({ mode: "PICKUP" }), null)).rejects.toThrow("A loja não está mais fazendo retirada agora.");
    } finally {
      await db.store.update({ where: { id: storeId }, data: { pickupAvailable: true } });
    }
    await expect(createAppOrder(input({ mode: null }), null)).rejects.toThrow("Escolha entrega ou retirada antes de enviar.");
  });
});

describe("pedidos ao mesmo tempo não travam um ao outro (deadlock)", () => {
  it("sacolas com os mesmos produtos em ordem diferente e cupom de boas-vindas: todos entram", async () => {
    const a = await db.product.create({ data: { storeId, name: "Estoque A", price: 500, stock: 1000 }, select: { id: true } });
    const b = await db.product.create({ data: { storeId, name: "Estoque B", price: 700, stock: 1000 }, select: { id: true } });
    const welcome = await db.coupon.create({
      data: { storeId, code: `BV${randomUUID().slice(0, 6).toUpperCase()}`, title: "Boas-vindas", discountType: "FIXED", discountValue: 100, firstOrderOnly: true },
    });
    const ab = [
      { productId: a.id, qty: 1, note: "" },
      { productId: b.id, qty: 1, note: "" },
    ];
    const ba = [...ab].reverse();
    const failures: string[] = [];
    for (let round = 0; round < 8; round++) {
      const user = await db.user.create({ data: { name: NAME, email: `${TAG}-u${round}@teste.local`, passwordHash: "x" }, select: { id: true } });
      const phone = (n: number) => `1899${String(round).padStart(3, "0")}${String(n).padStart(4, "0")}`;
      const runs = await Promise.allSettled([
        createAppOrder(input({ lines: ab, customer: { name: NAME, phone: phone(1), address: "", reference: "" } }), null),
        createAppOrder(input({ lines: ba, customer: { name: NAME, phone: phone(2), address: "", reference: "" } }), null),
        createAppOrder(input({ lines: ba, coupon: welcome.code, customer: { name: NAME, phone: phone(3), address: "", reference: "" } }), user.id),
        createAppOrder(input({ lines: ab, customer: { name: NAME, phone: phone(4), address: "", reference: "" } }), null),
      ]);
      for (const r of runs) if (r.status === "rejected") failures.push(String((r.reason as Error).message).slice(0, 120));
    }
    expect(failures).toEqual([]);
    expect((await db.product.findUniqueOrThrow({ where: { id: a.id }, select: { stock: true } })).stock).toBe(1000 - 32);
  });

  it("reconhece a queda por trava do banco (para tentar de novo) e não repete recusa do pedido", () => {
    expect(isLockConflict({ code: "P2010", meta: { code: "40P01" } })).toBe(true);
    expect(isLockConflict({ code: "P2034" })).toBe(true);
    expect(isLockConflict(new Error("Raw query failed. Code: `40P01`. Message: `ERROR: deadlock detected`"))).toBe(true);
    expect(isLockConflict(new OrderError("Bolo A acabou de esgotar."))).toBe(false);
    expect(isLockConflict({ code: "P2002" })).toBe(false);
  });
});

describe("cancelar devolve só o estoque que o pedido baixou", () => {
  it("controle de estoque ligado depois do pedido: cancelar não cria unidade que não existe", async () => {
    const p = await db.product.create({ data: { storeId, name: "Sem controle", price: 300 }, select: { id: true } });
    const o = await createAppOrder(input({ lines: [{ productId: p.id, qty: 3, note: "" }] }), null);
    // o lojista passa a controlar o estoque com a contagem real da prateleira
    await db.product.update({ where: { id: p.id }, data: { stock: 5 } });
    expect(await db.storeEvent.count({ where: { storeId, type: "PRODUCT_ORDER", refId: p.id } })).toBe(1);
    await cancelOrderByStore(storeId, o.id, "Teste");
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(5);
    // mesmo sem estoque baixado, o pedido cancelado sai do "Mais pedidos"
    expect(await db.storeEvent.count({ where: { storeId, type: "PRODUCT_ORDER", refId: p.id } })).toBe(0);
  });

  it("o que foi baixado volta", async () => {
    const p = await db.product.create({ data: { storeId, name: "Com controle", price: 300, stock: 10 }, select: { id: true } });
    const o = await createAppOrder(input({ lines: [{ productId: p.id, qty: 4, note: "" }] }), null);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(6);
    await cancelOrderByStore(storeId, o.id, "Teste");
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(10);
  });
});

describe("loja apaga pedido (testes)", () => {
  it("pedido aberto: some com as linhas e devolve estoque, cupom e \"Mais pedidos\"", async () => {
    const p = await db.product.create({ data: { storeId, name: "Apagar estoque", price: 800, stock: 10 }, select: { id: true } });
    const c = await db.coupon.create({
      data: { storeId, code: `AP${randomUUID().slice(0, 6).toUpperCase()}`, title: "Teste", discountType: "FIXED", discountValue: 100, oncePerCustomer: false },
    });
    const o = await createAppOrder(
      input({ lines: [{ productId: p.id, qty: 3, note: "" }], coupon: c.code, customer: { name: NAME, phone: "18990002001", address: "", reference: "" } }),
      null,
    );
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(7);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id }, select: { uses: true } })).uses).toBe(1);

    expect(await deleteOrderByStore(storeId, o.id)).toMatchObject({ id: o.id });

    expect(await db.order.findUnique({ where: { id: o.id } })).toBeNull();
    expect(await db.orderItem.count({ where: { orderId: o.id } })).toBe(0);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(10);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id }, select: { uses: true } })).uses).toBe(0);
    expect(await db.storeEvent.count({ where: { storeId, type: "PRODUCT_ORDER", refId: p.id } })).toBe(0);
  });

  it("pedido entregue também pode ser apagado (e devolve o estoque)", async () => {
    const p = await db.product.create({ data: { storeId, name: "Apagar entregue", price: 800, stock: 5 }, select: { id: true } });
    const o = await createAppOrder(input({ lines: [{ productId: p.id, qty: 2, note: "" }], customer: { name: NAME, phone: "18990002002", address: "", reference: "" } }), null);
    await db.order.update({ where: { id: o.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    expect(await deleteOrderByStore(storeId, o.id)).toMatchObject({ id: o.id });
    expect(await db.order.findUnique({ where: { id: o.id } })).toBeNull();
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(5);
  });

  it("pedido cancelado não devolve de novo o que o cancelamento já devolveu", async () => {
    const p = await db.product.create({ data: { storeId, name: "Apagar cancelado", price: 800, stock: 5 }, select: { id: true } });
    const o = await createAppOrder(input({ lines: [{ productId: p.id, qty: 2, note: "" }], customer: { name: NAME, phone: "18990002003", address: "", reference: "" } }), null);
    await cancelOrderByStore(storeId, o.id, "Teste");
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(5);
    expect(await deleteOrderByStore(storeId, o.id)).toMatchObject({ id: o.id });
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(5);
    expect(await db.order.findUnique({ where: { id: o.id } })).toBeNull();
  });

  it("não apaga pedido de outra loja", async () => {
    const o = await createAppOrder(input({ customer: { name: NAME, phone: "18990002004", address: "", reference: "" } }), null);
    expect(await deleteOrderByStore("outra-loja", o.id)).toBeNull();
    expect(await db.order.findUnique({ where: { id: o.id }, select: { id: true } })).not.toBeNull();
  });
});

describe("reenvio depois de a rede cair", () => {
  it("mesma chave com a sacola mudada devolve o pedido que já chegou, avisando que mudou", async () => {
    const first = input({ customer: { name: NAME, phone: "18990001003", address: "", reference: "" } });
    const a = await createAppOrder(first, null);
    // igual: o mesmo pedido, sem aviso
    const same = await createAppOrder({ ...first, expectedTotal: 1000 }, null);
    expect(same.id).toBe(a.id);
    expect(same.changed).toBeFalsy();
    // o cliente mudou para entrega e pôs mais um item antes de tocar de novo
    const changed = await createAppOrder(
      {
        ...first,
        mode: "DELIVERY",
        lines: [{ productId: productA, qty: 2, note: "" }],
        customer: { name: NAME, phone: "18990001003", address: "Rua das Flores, 123", reference: "" },
        expectedTotal: 2500,
      },
      null,
    );
    expect(changed.id).toBe(a.id);
    expect(changed.changed).toBe(true);
    expect(await db.order.count({ where: { idemKey: first.idemKey } })).toBe(1);
  });

  it("pedido sem conta que se perdeu e o cliente entrou na conta: devolve o mesmo, sem duplicar", async () => {
    const user = await db.user.create({ data: { name: NAME, email: `${TAG}-login@teste.local`, passwordHash: "x" }, select: { id: true } });
    const first = input({ customer: { name: NAME, phone: "18990001004", address: "", reference: "" } });
    const a = await createAppOrder(first, null);
    const again = await createAppOrder(first, user.id);
    expect(again.id).toBe(a.id);
    // pedido de outra conta continua fechado para quem não é dono
    const other = await db.user.create({ data: { name: NAME, email: `${TAG}-outra@teste.local`, passwordHash: "x" }, select: { id: true } });
    const mine = input({ customer: { name: NAME, phone: "18990001005", address: "", reference: "" } });
    await createAppOrder(mine, user.id);
    await expect(createAppOrder(mine, other.id)).rejects.toThrow("Pedido inválido.");
  });
});

describe("visitante sem conta e estoque", () => {
  it("sem conta não baixa mais que o limite de um produto com estoque; com conta pode", async () => {
    const p = await db.product.create({ data: { storeId, name: "Bolo de pote", price: 800, stock: 50 }, select: { id: true } });
    const many = (qty: number) => input({ lines: [{ productId: p.id, qty, note: "" }], customer: { name: NAME, phone: "18990001006", address: "", reference: "" } });
    await expect(createAppOrder(many(GUEST_STOCK_MAX + 1), null)).rejects.toThrow(
      `Sem conta, dá para pedir até ${GUEST_STOCK_MAX} unidades de Bolo de pote. Entre na sua conta para pedir mais.`,
    );
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { stock: true } })).stock).toBe(50);
    await createAppOrder(many(GUEST_STOCK_MAX), null);
    const user = await db.user.create({ data: { name: NAME, email: `${TAG}-estoque@teste.local`, passwordHash: "x" }, select: { id: true } });
    await createAppOrder(many(GUEST_STOCK_MAX + 5), user.id);
    // produto sem controle de estoque não tem limite
    await createAppOrder(input({ lines: [{ productId: productA, qty: 40, note: "" }] }), null);
  });
});
