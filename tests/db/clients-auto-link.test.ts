/** Pedido do app aceito vira ficha sozinho: liga à certa, cria quando não há, pergunta na dúvida e nunca derruba o aceite. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getClient, nearClients, removeEmptyClient, saveClient, saveRecord } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

// o que sai depois da resposta entra numa lista, para o teste esperar
const later: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => void later.push(Promise.resolve(f())) }));
const settle = async () => {
  while (later.length) await later.shift();
};

const { answersHome, autoLinkOrder } = await import("@/lib/clients/auto-link");
const { createIntake, intakeOf, submitIntake } = await import("@/lib/clients/intake");
const { advanceOrder, cancelOrderByCustomer, cancelOrderByStore, createAppOrder, deleteOrderByStore } = await import("@/lib/orders");
const { moveSlot } = await import("@/lib/slot-move");
const { linkOrder } = await import("@/lib/visits");

const TAG = `entrada-${randomUUID().slice(0, 8)}`;
const DAY = slotDay(new Date(), 5);
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));
const BOOKING = { mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 };
const PHONE = "18991112222";
let ownerId = "";
let storeId = "";
let productId = "";

const order = async (over: object = {}) =>
  (await db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", acceptedAt: new Date(), preferredSlot: `${DAY}|10:00`, slotMinutes: 60, items: [], itemCount: 1, subtotal: 0, total: 0, customerName: "Nina Rocha", customerPhone: PHONE, ...over }, select: { id: true } })).id;
const linked = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { clientId: true } })).clientId;
const people = () => db.storeClient.findMany({ where: { storeId }, select: { id: true, name: true, phone: true } });
const add = async (name: string, phone = PHONE, data: object = {}) => {
  const r = await saveClient(storeId, { name, phone, data: clientDataSchema.parse(data) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Consultório Exemplo", trade: "nutri", pickupAvailable: true, offersServices: true, openingHours: HOURS, state: "SP", booking: BOOKING, proName: "Lia Exemplo", clientsTermsAt: new Date() },
    })
  ).id;
  productId = (await db.product.create({ data: { storeId, name: "Consulta", price: 15000, durationMin: 60 } })).id;
});
beforeEach(async () => {
  await db.store.update({ where: { id: storeId }, data: { clientsTermsAt: new Date(), booking: BOOKING } });
});
afterEach(async () => {
  await settle();
  vi.restoreAllMocks();
  await db.order.deleteMany({ where: { storeId } });
  await db.storeClient.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  vi.unstubAllEnvs();
});

describe("número dividido", () => {
  it("mãe e filho: ligar a consulta do filho não põe o número da mãe na ficha dele, e a dela continua se ligando sozinha", async () => {
    const carla = await add("Carla Reis");
    const davi = await add("Davi Reis", "");
    await linkOrder(storeId, await order({ customerName: "Davi Reis", customerPhone: "+55 (18) 9111-2222" }), davi);
    expect((await getClient(storeId, davi))!.phone).toBe("");
    const next = await order({ customerName: "Carla Reis", preferredSlot: `${DAY}|15:00` });
    expect(await autoLinkOrder(next)).toBe(carla);
    // o de quem não tem o número em nenhuma outra ficha continua sendo completado
    await linkOrder(storeId, await order({ customerName: "Davi Reis", customerPhone: "18993334444", preferredSlot: `${DAY}|16:00` }), davi);
    expect((await getClient(storeId, davi))!.phone).toBe("18993334444");
  });
  it("desligar avisa quando o número sai da ficha, e só nesse caso", async () => {
    const nina = await add("Nina Rocha", "");
    const [a, b] = [await order(), await order({ preferredSlot: `${DAY}|15:00` })];
    await linkOrder(storeId, a, nina);
    expect(await autoLinkOrder(b)).toBe(nina);
    expect(await linkOrder(storeId, b, null)).toEqual({ ok: true, id: b, phoneGone: true });
    expect(await linkOrder(storeId, a, null)).toEqual({ ok: true, id: a });
  });
});

describe("a quem ligar", () => {
  it("ninguém com o telefone: cria a ficha só com nome e WhatsApp", async () => {
    const id = await order();
    const clientId = await autoLinkOrder(id);
    expect(await linked(id)).toBe(clientId);
    expect(await people()).toEqual([{ id: clientId, name: "Nina Rocha", phone: PHONE }]);
    const c = (await getClient(storeId, clientId!))!;
    expect(c.broken).toBe(false);
    expect(c.data).toMatchObject({ birth: null, sex: null, goal: "", guardian: null });
    // de novo não cria outra
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await people()).toHaveLength(1);
  });

  it("uma ficha só, com o mesmo telefone (com 55 ou sem o nove) e o nome que não contradiz", async () => {
    const nina = await add("NÍNA da Rocha Lima", "551891112222");
    const id = await order();
    expect(await autoLinkOrder(id)).toBe(nina);
    expect(await linked(id)).toBe(nina);
    expect(await people()).toHaveLength(1);
  });

  it("nome diferente, mais de uma ficha ou ficha arquivada: não liga nem cria", async () => {
    const rui = await add("Rui Rocha");
    const id = await order();
    expect(await autoLinkOrder(id)).toBeNull();
    const nina = await add("Nina Rocha");
    expect(await autoLinkOrder(id)).toBeNull();
    await db.storeClient.delete({ where: { id: rui } });
    await db.storeClient.update({ where: { id: nina }, data: { archivedAt: new Date() } });
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await linked(id)).toBeNull();
    expect(await people()).toHaveLength(1);
  });

  it("duas irmãs no mesmo número: não liga na ficha da outra", async () => {
    await add("Maria Clara Modelo");
    const id = await order({ customerName: "Maria Eduarda Modelo" });
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await linked(id)).toBeNull();
    expect(await people()).toHaveLength(1);
  });

  it("o número é o do responsável por alguém sem telefone: nem cria nem liga, e a agenda oferece as fichas", async () => {
    const davi = await add("Davi Reis", "", { birth: "2016-03-02", guardian: { name: "Carla Reis", phone: "(18) 99111-2222" } });
    const id = await order({ customerName: "Carla Reis" });
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await people()).toHaveLength(1);
    const who = { name: "Carla Reis", phone: PHONE };
    expect((await nearClients(db, storeId, [who]))[0].map((c) => c.name)).toEqual(["Davi Reis"]);
    // com a ficha da mãe, ainda pode ser a consulta do filho
    const carla = await add("Carla Reis");
    expect(await autoLinkOrder(id)).toBeNull();
    const [near, none] = await nearClients(db, storeId, [who, { name: "Rui Reis", phone: "18993334444" }]);
    expect(near.map((c) => c.id)).toEqual([carla, davi]);
    expect(none).toEqual([]);
    // o número da mãe não vira o da criança
    await linkOrder(storeId, id, davi);
    expect((await getClient(storeId, davi))!.phone).toBe("");
  });

  it("ficha sem telefone e com o mesmo nome completo: pergunta, e ao ligar completa o telefone", async () => {
    const nina = await add("Nína  Rocha", "");
    const id = await order();
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await people()).toHaveLength(1);
    expect((await nearClients(db, storeId, [{ name: "Nina Rocha", phone: PHONE }]))[0].map((c) => c.id)).toEqual([nina]);
    await linkOrder(storeId, id, nina);
    expect((await getClient(storeId, nina))!.phone).toBe(PHONE);
    // número que já está na ficha fica
    await linkOrder(storeId, await order({ customerPhone: "18993334444" }), nina);
    expect((await getClient(storeId, nina))!.phone).toBe(PHONE);
    // outra pessoa sem telefone não atrapalha
    await add("Bia Modelo", "");
    expect(await autoLinkOrder(await order({ customerName: "Rui Lima", customerPhone: "18993334444" }))).toBeTruthy();
  });

  it.each([
    ["esperando o aceite", { status: "NEW" }],
    ["cancelado", { status: "CANCELLED" }],
    ["sem horário", { preferredSlot: null, slotMinutes: null }],
    ["só o período", { preferredSlot: `${DAY}|MORNING`, slotMinutes: null }],
    ["fora do app", { channel: "WHATSAPP" }],
    ["sem telefone", { customerPhone: "" }],
  ])("%s: nada muda", async (_, over) => {
    const id = await order(over);
    expect(await autoLinkOrder(id)).toBeNull();
    expect(await linked(id)).toBeNull();
    expect(await people()).toHaveLength(0);
  });

  it("loja sem o aceite das fichas, ou sem o cofre: nada muda", async () => {
    const id = await order();
    await db.store.update({ where: { id: storeId }, data: { clientsTermsAt: null } });
    expect(await autoLinkOrder(id)).toBeNull();
    await db.store.update({ where: { id: storeId }, data: { clientsTermsAt: new Date() } });
    vi.stubEnv("COURIER_SECRET", "");
    try {
      expect(await autoLinkOrder(id)).toBeNull();
    } finally {
      vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
    }
    expect(await people()).toHaveLength(0);
  });

  it("dois pedidos da mesma pessoa aceitos juntos: uma ficha só", async () => {
    const ids = await Promise.all([order(), order({ preferredSlot: `${DAY}|14:00` })]);
    await Promise.all([...ids, ...ids].map((id) => autoLinkOrder(id)));
    const [one, ...rest] = await people();
    expect(rest).toEqual([]);
    expect(await Promise.all(ids.map(linked))).toEqual([one.id, one.id]);
  });

  it("uma falha não sai daqui, e o registro dela não leva o nome nem o telefone", async () => {
    const id = await order();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "$transaction").mockRejectedValueOnce(new Error(`Nina Rocha ${PHONE}`));
    expect(await autoLinkOrder(id)).toBeNull();
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Nina|1899/);
  });
});

describe("todos os caminhos do aceite", () => {
  const book = async (name = "Nina Rocha") =>
    createAppOrder(
      { idemKey: randomUUID(), storeId, lines: [{ productId, qty: 1, note: "" }], mode: "PICKUP", coupon: null, customer: { name, phone: PHONE, address: "", reference: "" }, payment: "PIX", changeFor: null, preferredSlot: `${DAY}|10:00`, professionalId: null },
      null,
    );

  it("a loja aceita no painel ou na equipe", async () => {
    const id = await order({ status: "NEW", acceptedAt: null });
    await advanceOrder(storeId, id, "NEW");
    await settle();
    expect(await linked(id)).toBeTruthy();
    // os passos seguintes não ligam de novo a consulta que ela desligou
    await linkOrder(storeId, id, null);
    await advanceOrder(storeId, id, "ACCEPTED");
    await settle();
    expect(await linked(id)).toBeNull();
  });

  it("o horário que nasce confirmado", async () => {
    const o = await book();
    expect(o.status).toBe("ACCEPTED");
    await settle();
    expect(await linked(o.id)).toBeTruthy();
  });

  it("o que esperava a loja e a troca de horário confirmou; desligada por ela, a troca não liga", async () => {
    await db.store.update({ where: { id: storeId }, data: { booking: { ...BOOKING, auto: false } } });
    const o = await book();
    await settle();
    expect(await linked(o.id)).toBeNull();
    await db.store.update({ where: { id: storeId }, data: { booking: BOOKING } });
    const move = (time: string) => moveSlot({ orderId: o.id, token: o.token, viewerId: null, slot: `${DAY}|${time}`, professionalId: null });
    expect((await move("11:00")).status).toBe("ACCEPTED");
    await settle();
    expect(await linked(o.id)).toBeTruthy();
    await linkOrder(storeId, o.id, null);
    await move("12:00");
    await settle();
    expect(await linked(o.id)).toBeNull();
  });
});

describe("Não é esta pessoa", () => {
  const byHand = () => db.store.update({ where: { id: storeId }, data: { booking: { ...BOOKING, auto: false } } });
  /** pedido do cliente numa loja que confirma na mão, aceito e ligado */
  const accepted = async (name = "Nina Rocha") => {
    await byHand();
    const o = await createAppOrder(
      { idemKey: randomUUID(), storeId, lines: [{ productId, qty: 1, note: "" }], mode: "PICKUP", coupon: null, customer: { name, phone: PHONE, address: "", reference: "" }, payment: "PIX", changeFor: null, preferredSlot: `${DAY}|10:00`, professionalId: null },
      null,
    );
    await advanceOrder(storeId, o.id, "NEW");
    await settle();
    return o;
  };
  /** o cliente troca a hora, o pedido volta a esperar, e a loja aceita de novo */
  const again = async (o: { id: string; token: string | null }, time = "11:00") => {
    expect((await moveSlot({ orderId: o.id, token: o.token, viewerId: null, slot: `${DAY}|${time}`, professionalId: null })).status).toBe("NEW");
    await advanceOrder(storeId, o.id, "NEW");
    await settle();
    return linked(o.id);
  };

  it("trocou o horário e a loja aceitou de novo: não liga à mesma ficha nem cria outra", async () => {
    const nina = await add("Nina Rocha");
    const o = await accepted();
    expect(await linked(o.id)).toBe(nina);
    await linkOrder(storeId, o.id, null);
    expect(await again(o)).toBeNull();
    // mexer na ficha pela tela não apaga a resposta dela
    await saveClient(storeId, { name: "Nina Rocha", phone: PHONE, data: clientDataSchema.parse({ goal: "Dormir" }) }, nina);
    expect(await again(o, "12:00")).toBeNull();
    expect(await people()).toHaveLength(1);
    // outro pedido da mesma pessoa continua ligando sozinho
    expect(await autoLinkOrder(await order({ preferredSlot: `${DAY}|15:00` }))).toBe(nina);
  });

  it("a ficha tinha recebido o telefone deste pedido e ele saiu: também não nasce uma ficha nova", async () => {
    const bia = await add("Bia Modelo", "");
    await byHand();
    const o = await order({ status: "NEW", acceptedAt: null });
    await linkOrder(storeId, o, bia);
    await linkOrder(storeId, o, null);
    await advanceOrder(storeId, o, "NEW");
    await settle();
    expect(await linked(o)).toBeNull();
    expect(await people()).toEqual([{ id: bia, name: "Bia Modelo", phone: "" }]);
  });

  it("desligou e apagou a ficha vazia que nasceu sozinha: ela não nasce de novo com a troca de horário nem com o toque do cliente", async () => {
    const o = await accepted();
    const born = (await linked(o.id))!;
    await linkOrder(storeId, o.id, null);
    expect(await removeEmptyClient(storeId, born)).toBe(true);
    expect(await again(o)).toBeNull();
    expect(await answersHome(storeId, o.id, null)).toBeNull();
    expect(await people()).toEqual([]);
    // à mão ela continua podendo ligar, e outro pedido da pessoa abre a ficha dela
    const nina = (await autoLinkOrder(await order({ preferredSlot: `${DAY}|15:00` })))!;
    expect(await people()).toHaveLength(1);
    expect(await again(o, "12:00")).toBeNull();
    await linkOrder(storeId, o.id, nina);
    expect(await linked(o.id)).toBe(nina);
  });

  it("apagou a ficha sem desligar a consulta: também não nasce de novo", async () => {
    const o = await accepted();
    expect(await removeEmptyClient(storeId, (await linked(o.id))!)).toBe(true);
    expect(await linked(o.id)).toBeNull();
    expect(await again(o)).toBeNull();
    expect(await people()).toEqual([]);
  });

  it("o telefone veio de outro pedido da mesma pessoa errada: sai junto, e o próximo não se liga sozinho", async () => {
    const maria = await add("Maria Souza", "");
    const theirs = (time: string) => order({ customerName: "Maria Souza", preferredSlot: `${DAY}|${time}` });
    const [a, b, c] = [await theirs("10:00"), await theirs("12:00"), await theirs("15:00")];
    await linkOrder(storeId, a, maria);
    expect(await autoLinkOrder(b)).toBe(maria);
    await linkOrder(storeId, b, null);
    expect((await getClient(storeId, maria))!.phone).toBe("");
    expect(await autoLinkOrder(c)).toBeNull();
    expect(await people()).toHaveLength(1);
  });

  it("o número que ela mesma escreveu, ou o de outro pedido com número diferente, fica", async () => {
    const own = await add("Maria Souza");
    const b = await order({ customerName: "Maria Souza" });
    expect(await autoLinkOrder(b)).toBe(own);
    await linkOrder(storeId, b, null);
    expect((await getClient(storeId, own))!.phone).toBe(PHONE);
    const rosa = await add("Rosa Prado", "");
    await linkOrder(storeId, await order({ customerName: "Rosa Prado", customerPhone: "18995550003" }), rosa);
    const other = await order({ customerName: "Rosa Prado", customerPhone: "18995550004" });
    await linkOrder(storeId, other, rosa);
    await linkOrder(storeId, other, null);
    expect((await getClient(storeId, rosa))!.phone).toBe("18995550003");
  });

  it("era ela mesmo: ligar de novo na agenda vale, e a troca de horário não desfaz", async () => {
    const nina = await add("Nina Rocha");
    const o = await accepted();
    await linkOrder(storeId, o.id, null);
    await linkOrder(storeId, o.id, nina);
    expect(await again(o)).toBe(nina);
  });
});

describe("pedido cancelado", () => {
  const made = async () => {
    const id = await order();
    return { id, clientId: (await autoLinkOrder(id))! };
  };
  const cancel = async (id: string) => {
    await cancelOrderByStore(storeId, id, "Imprevisto");
    await settle();
  };

  it("a ficha criada sozinha e ainda vazia sai", async () => {
    const { id } = await made();
    await cancel(id);
    expect(await people()).toEqual([]);
    expect(await linked(id)).toBeNull();
  });

  it("sai também quando o cliente cancela e quando a loja apaga o pedido", async () => {
    const userId = ownerId;
    const id = await order({ userId });
    await autoLinkOrder(id);
    await cancelOrderByCustomer(id, null, userId);
    await settle();
    expect(await people()).toEqual([]);
    const other = await made();
    await deleteOrderByStore(storeId, other.id);
    await settle();
    expect(await people()).toEqual([]);
  });

  it.each([
    ["que ela mexeu", (c: string) => saveClient(storeId, { name: "Nina Rocha", phone: PHONE, data: clientDataSchema.parse({}) }, c)],
    ["com avaliação", (c: string) => saveRecord(storeId, c, { kind: "NUTRI", day: "2026-12-01", data: { weightG: 70000, heightMm: 1650 } })],
    ["com retorno marcado", (c: string) => db.storeClient.update({ where: { id: c }, data: { returnOn: "2027-02-01" } })],
    ["com consulta marcada", (c: string) => db.storeVisit.create({ data: { storeId, clientId: c, slot: `${DAY}|16:00`, minutes: 60 } })],
    ["com outro pedido", (c: string) => order({ clientId: c, preferredSlot: `${DAY}|17:00` })],
    ["com link para preencher", (c: string) => db.clientIntake.create({ data: { id: randomUUID(), storeId, clientId: c, expiresAt: new Date() } })],
  ])("a ficha %s fica", async (_, touch) => {
    const { id, clientId } = await made();
    await touch(clientId);
    await cancel(id);
    expect((await people()).map((c) => c.id)).toEqual([clientId]);
  });

  it("a pessoa só tocou em preencher e não enviou: a ficha vazia sai do mesmo jeito; enviou, fica", async () => {
    const { id, clientId } = await made();
    const l = await createIntake(storeId, clientId, undefined, id);
    expect(l.ok).toBe(true);
    await cancel(id);
    expect(await people()).toEqual([]);

    const b = await made();
    const m = await createIntake(storeId, b.clientId, undefined, b.id);
    if (!m.ok) throw new Error(m.error);
    await db.clientIntake.update({ where: { id: m.id }, data: { doneAt: new Date(), tokenHash: null } });
    await cancel(b.id);
    expect((await people()).map((c) => c.id)).toEqual([b.clientId]);
  });

  describe("respostas à espera de a agenda dizer de quem é a consulta", () => {
    const waiting = async (send = true) => {
      const davi = await add("Davi Reis", "", { birth: "2016-03-02", guardian: { name: "Carla Reis", phone: PHONE } });
      const id = await order({ customerName: "Carla Reis", userId: ownerId });
      const home = (await answersHome(storeId, id, null))!;
      expect(home).toEqual({ clientId: davi, loose: true });
      const l = await createIntake(storeId, davi, undefined, id, home.loose);
      if (!l.ok) throw new Error(l.error);
      const ip = `teste-${randomUUID()}`;
      const fill = () => submitIntake(l.id, l.token, { birth: "1985-05-10", medicines: "remedio-inventado", consent: true }, ip);
      if (send) expect((await fill()).state).toBe("ok");
      return { davi, id, fill };
    };
    const left = () => db.clientIntake.count({ where: { storeId } });

    it.each([
      ["o cliente cancela", (id: string) => cancelOrderByCustomer(id, null, ownerId)],
      ["a loja cancela", (id: string) => cancelOrderByStore(storeId, id, "Imprevisto")],
      ["a loja apaga o pedido", (id: string) => deleteOrderByStore(storeId, id)],
    ])("%s: saem, e a ficha de quem não era volta a poder ser apagada", async (_, end) => {
      const { davi, id } = await waiting();
      expect(await left()).toBe(1);
      await end(id);
      await settle();
      expect(await left()).toBe(0);
      expect(await removeEmptyClient(storeId, davi)).toBe(true);
    });

    it("o link aberto e ainda sem resposta também sai, e não aceita mais nada", async () => {
      const { id, fill } = await waiting(false);
      await cancelOrderByCustomer(id, null, ownerId);
      expect(await left()).toBe(0);
      expect((await fill()).state).toBe("gone");
    });

    it("sobrou de um pedido já cancelado: apagar o pedido leva", async () => {
      const { id } = await waiting();
      await db.order.update({ where: { id }, data: { status: "CANCELLED" } });
      await deleteOrderByStore(storeId, id);
      expect(await left()).toBe(0);
    });

    it("a consulta já ligada a uma ficha: as respostas ficam nela, e as de outro pedido também", async () => {
      const { davi, id } = await waiting();
      const other = await order({ customerName: "Carla Reis", preferredSlot: `${DAY}|15:00` });
      const l = await createIntake(storeId, davi, undefined, other, true);
      expect(l.ok).toBe(true);
      await linkOrder(storeId, id, davi);
      await cancelOrderByStore(storeId, id, "Imprevisto");
      await settle();
      expect((await intakeOf(storeId, davi)).fresh?.answers?.about.medicines).toBe("remedio-inventado");
      expect(await left()).toBe(2);
    });
  });

  it("a ficha que já existia fica", async () => {
    const nina = await add("Nina Rocha");
    const { id, clientId } = await made();
    expect(clientId).toBe(nina);
    await cancel(id);
    expect((await people()).map((c) => c.id)).toEqual([nina]);
  });

  it("dois pedidos na mesma ficha: ela só sai quando o último é cancelado", async () => {
    const a = await made();
    const b = await order({ preferredSlot: `${DAY}|15:00` });
    expect(await autoLinkOrder(b)).toBe(a.clientId);
    await cancel(a.id);
    expect(await people()).toHaveLength(1);
    await cancel(b);
    expect(await people()).toHaveLength(0);
  });
});
