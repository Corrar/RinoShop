/**
 * Pedidos contra o banco, numa loja criada só para estes testes (o banco local é
 * compartilhado): tudo leva o prefixo "pedidos-vt" e é apagado no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { cancelOrderByStore, createAppOrder, deleteOrderByStore, getBoardOrder, getOrderBoard, getUserOrders, GUEST_STOCK_MAX, OrderError, type CheckoutInput } from "@/lib/orders";
import { isLockConflict } from "@/lib/lock-retry";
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

  it("mudou só o troco, o telefone, a referência ou a resposta do serviço: avisa; igual não avisa", async () => {
    const who = { name: NAME, phone: "18990001007", address: "Rua das Flores, 123", reference: "Portão azul" };
    const service = await db.product.create({
      data: { storeId, name: "Higienização", price: 5000, questions: [{ id: "q1", label: "Modelo do carro", kind: "text", required: true }, { id: "q2", label: "Tem garagem?", kind: "yesno", required: false }] },
      select: { id: true },
    });
    const line = (answers: Record<string, string>) => [{ productId: service.id, qty: 1, note: "", answers }];
    const first = input({ mode: "DELIVERY", customer: who, payment: "CASH", changeFor: 10_000, lines: line({ q1: "Gol  2010", q2: "" }) });
    const a = await createAppOrder(first, null);
    const again = async (over: Partial<CheckoutInput>) => {
      const r = await createAppOrder({ ...first, ...over }, null);
      expect(r.id).toBe(a.id);
      return Boolean(r.changed);
    };
    expect(await again({})).toBe(false);
    // resposta de uma pergunta que a loja já não faz: o servidor tinha ignorado, não é mudança
    expect(await again({ lines: line({ q1: "Gol 2010", velha: "sim" }) })).toBe(false);
    expect(await again({ changeFor: 20_000 })).toBe(true);
    expect(await again({ changeFor: null })).toBe(true);
    expect(await again({ customer: { ...who, phone: "18990001008" } })).toBe(true);
    expect(await again({ customer: { ...who, reference: "Portão verde" } })).toBe(true);
    expect(await again({ lines: line({ q1: "Onix 2020" }) })).toBe(true);
    expect(await again({ lines: line({ q1: "Gol 2010", q2: "Sim" }) })).toBe(true);
    // a loja apagou a pergunta entre um envio e outro: o reenvio igual continua igual
    await db.product.update({ where: { id: service.id }, data: { questions: [] } });
    expect(await again({})).toBe(false);
  });

  it("troco 0 e troco fora do dinheiro contam como sem troco", async () => {
    const cash = input({ payment: "CASH", changeFor: 0 });
    await createAppOrder(cash, null);
    expect((await createAppOrder({ ...cash, changeFor: null }, null)).changed).toBeFalsy();
    const pix = input({ payment: "PIX", changeFor: 5000 });
    await createAppOrder(pix, null);
    expect((await createAppOrder(pix, null)).changed).toBeFalsy();
  });

  it("dois envios juntos com a mesma chave e telefone diferente: um pedido só, e quem chegou depois é avisado", async () => {
    const first = input({ customer: { name: NAME, phone: "18990001009", address: "", reference: "" } });
    const res = await Promise.all([createAppOrder(first, null), createAppOrder({ ...first, customer: { ...first.customer, phone: "18990001010" } }, null)]);
    expect(res[0].id).toBe(res[1].id);
    expect(res.filter((r) => r.changed)).toHaveLength(1);
    expect(await db.order.count({ where: { idemKey: first.idemKey } })).toBe(1);
  });

  it("pôs, trocou ou tirou um cupom de brinde depois do primeiro envio: avisa; igual não avisa", async () => {
    const gift = (code: string, minOrder: number | null = null) =>
      db.coupon.create({ data: { storeId, code, title: `Brinde ${code}`, discountType: "GIFT", discountValue: 0, oncePerCustomer: false, minOrder }, select: { id: true } });
    await gift("REENVIO1");
    await gift("REENVIO2");
    const high = await gift("REENVIOMIN", 5000);
    const resend = async (first: CheckoutInput, over: Partial<CheckoutInput> = {}) => Boolean((await createAppOrder({ ...first, ...over }, null)).changed);

    const plain = input({ expectedTotal: 1000 });
    await createAppOrder(plain, null);
    expect(await resend(plain)).toBe(false);
    expect(await resend(plain, { coupon: "REENVIO1" })).toBe(true);
    // abaixo do mínimo a sacola não prometeu brinde nenhum
    expect(await resend(plain, { coupon: "REENVIOMIN" })).toBe(false);

    const withGift = input({ coupon: "REENVIO1", expectedTotal: 1000 });
    await createAppOrder(withGift, null);
    expect(await resend(withGift)).toBe(false);
    expect(await resend(withGift, { coupon: " reenvio1 " })).toBe(false);
    expect(await resend(withGift, { coupon: "REENVIO2" })).toBe(true);
    expect(await resend(withGift, { coupon: null })).toBe(true);

    // cupom que o servidor ignorou no primeiro envio (abaixo do mínimo): igual continua igual, mesmo apagado depois
    const ignored = input({ coupon: "REENVIOMIN", expectedTotal: 1000 });
    const a = await createAppOrder(ignored, null);
    expect((await db.order.findUniqueOrThrow({ where: { id: a.id } })).couponCode).toBeNull();
    expect(await resend(ignored)).toBe(false);
    await db.coupon.delete({ where: { id: high.id } });
    expect(await resend(ignored)).toBe(false);
  });

  it("resposta guardada de pergunta apagada, com o mesmo texto de outra: igual não avisa", async () => {
    const yesno = (id: string) => ({ id, label: `Pergunta ${id}?`, kind: "yesno", required: false });
    const service = await db.product.create({ data: { storeId, name: "Instalação", price: 5000, questions: [yesno("q2")] }, select: { id: true } });
    const line = (answers: Record<string, string>) => ({ productId: service.id, qty: 1, note: "", answers });
    const resend = async (first: CheckoutInput, over: Partial<CheckoutInput> = {}) => Boolean((await createAppOrder({ ...first, ...over }, null)).changed);

    // a loja apagou q1 antes do primeiro envio: só q2 foi gravada
    const before = input({ lines: [line({ q1: "Sim", q2: "Sim" })] });
    await createAppOrder(before, null);
    expect(await resend(before)).toBe(false);
    expect(await resend(before, { lines: [line({ q1: "Sim", q2: "Não" })] })).toBe(true);

    // apagou q1 depois do primeiro envio: as duas foram gravadas, e cada linha tem a sua resposta
    await db.product.update({ where: { id: service.id }, data: { questions: [yesno("q1"), yesno("q2")] } });
    const after = input({ lines: [line({ q1: "Sim", q2: "Sim" }), line({ q1: "Não", q2: "Sim" })] });
    await createAppOrder(after, null);
    await db.product.update({ where: { id: service.id }, data: { questions: [yesno("q2")] } });
    expect(await resend(after)).toBe(false);
    expect(await resend(after, { lines: [...after.lines].reverse() })).toBe(false);
    expect(await resend(after, { lines: [line({ q1: "Sim", q2: "Não" }), line({ q1: "Não", q2: "Sim" })] })).toBe(true);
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

describe("reenvio enquanto o primeiro envio ainda está gravando", () => {
  const seqOf = async () => (await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { orderSeq: true } })).orderSeq;
  const newUser = (name: string) => db.user.create({ data: { name: NAME, email: `${TAG}-${name}@teste.local`, passwordHash: "x" }, select: { id: true } });

  /** Os dois envios passam das conferências e esperam a trava da loja; o segundo entra com o primeiro já gravado */
  async function overlapped(i: CheckoutInput, userId: string | null) {
    const seq = await seqOf();
    let sends: Promise<Awaited<ReturnType<typeof createAppOrder>>[]> | null = null;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
      sends = Promise.all([createAppOrder(i, userId), createAppOrder(i, userId)]);
      sends.catch(() => {});
      await new Promise((r) => setTimeout(r, 1200));
    });
    const [a, b] = await sends!;
    expect(b.id).toBe(a.id);
    expect(b.token).toBe(a.token);
    expect([a.changed, b.changed]).toEqual([undefined, undefined]);
    expect(await db.order.count({ where: { idemKey: i.idemKey } })).toBe(1);
    expect(await seqOf()).toBe(seq + 1);
    return a;
  }

  it("cupom de uso único: os dois recebem o mesmo pedido e o cupom gasta 1 uso", async () => {
    const user = await newUser("junto-cupom");
    const c = await db.coupon.create({ data: { storeId, code: "JUNTO", title: "R$ 1", discountType: "FIXED", discountValue: 100, oncePerCustomer: true }, select: { id: true } });
    await overlapped(input({ coupon: "JUNTO", customer: { name: NAME, phone: "18990001020", address: "", reference: "" }, expectedTotal: 900 }), user.id);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(1);
  });

  it("última unidade: os dois recebem o mesmo pedido e o estoque baixa 1", async () => {
    const p = await db.product.create({ data: { storeId, name: "Último bolo", price: 1000, stock: 1 }, select: { id: true } });
    await overlapped(input({ lines: [{ productId: p.id, qty: 1, note: "" }] }), null);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(0);
    // com estoque sobrando, o segundo envio também não baixa nada
    await db.product.update({ where: { id: p.id }, data: { stock: 5, available: true } });
    await overlapped(input({ lines: [{ productId: p.id, qty: 1, note: "" }] }), null);
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock).toBe(4);
  });

  it("último prêmio do cartão fidelidade: os dois recebem o mesmo pedido e gasta 1 prêmio", async () => {
    const user = await newUser("junto-premio");
    await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyGoal: 5, loyaltyRewardPercent: 50 } });
    await db.loyaltyCard.create({ data: { storeId, userId: user.id, rewards: 1 } });
    try {
      await overlapped(input({ useReward: true, expectedTotal: 500 }), user.id);
      expect((await db.loyaltyCard.findUniqueOrThrow({ where: { storeId_userId: { storeId, userId: user.id } } })).rewards).toBe(0);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: false } });
    }
  });

  it("o primeiro termina antes das conferências do segundo: devolve o pedido em vez de 'esgotou'", async () => {
    const p = await db.product.create({ data: { storeId, name: "Bolo único", price: 1000, stock: 1 }, select: { id: true } });
    const i = input({ lines: [{ productId: p.id, qty: 1, note: "" }] });
    const a = await createAppOrder(i, null);
    // a primeira procura do reenvio rodou antes de o pedido estar gravado
    const lookup = vi.spyOn(db.order, "findUnique").mockResolvedValueOnce(null as never);
    try {
      const b = await createAppOrder(i, null);
      expect(b.id).toBe(a.id);
      expect(b.changed).toBeUndefined();
    } finally {
      lookup.mockRestore();
    }
    // chave nova: a recusa de sempre
    await expect(createAppOrder({ ...i, idemKey: randomUUID() }, null)).rejects.toThrow("Nenhum item do pedido está disponível agora.");
  });
});

describe("brinde do cupom", () => {
  it("fica gravado no pedido: editar ou apagar o cupom não tira o brinde da loja", async () => {
    const c = await db.coupon.create({ data: { storeId, code: "BRINDE", title: "Ganhe uma coxinha", discountType: "GIFT", discountValue: 0, oncePerCustomer: false }, select: { id: true } });
    const o = await createAppOrder(input({ coupon: "BRINDE" }), null);
    const gift = async () => (await getBoardOrder(storeId, o.id))?.gift;
    expect(await gift()).toBe("Ganhe uma coxinha");
    expect(await getBoardOrder(storeId, o.id)).not.toHaveProperty("giftTitle");
    // pedido de antes da coluna: ainda lê do cupom
    await db.order.update({ where: { id: o.id }, data: { giftTitle: null } });
    expect(await gift()).toBe("Ganhe uma coxinha");
    await db.order.update({ where: { id: o.id }, data: { giftTitle: "Ganhe uma coxinha" } });
    await db.coupon.update({ where: { id: c.id }, data: { title: "Ganhe um suco" } });
    expect(await gift()).toBe("Ganhe uma coxinha");
    await db.coupon.delete({ where: { id: c.id } });
    expect(await gift()).toBe("Ganhe uma coxinha");
    expect((await getOrderBoard(storeId)).find((x) => x.id === o.id)?.gift).toBe("Ganhe uma coxinha");
  });

  it("cupom de desconto não grava brinde", async () => {
    await db.coupon.create({ data: { storeId, code: "DEZ", title: "10% off", discountType: "PERCENT", discountValue: 10, oncePerCustomer: false } });
    const o = await createAppOrder(input({ coupon: "DEZ" }), null);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).giftTitle).toBeNull();
    expect((await getBoardOrder(storeId, o.id))?.gift).toBeNull();
  });
});

describe("lista do cliente", () => {
  it("traz o que diz se a loja é de serviço (o texto da etapa muda)", async () => {
    const user = await db.user.create({ data: { name: NAME, email: `${TAG}-lista@teste.local`, passwordHash: "x" }, select: { id: true } });
    await createAppOrder(input(), user.id);
    expect((await getUserOrders(user.id))[0].store).toMatchObject({ offersServices: false, category: { slug: "lanches" } });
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
