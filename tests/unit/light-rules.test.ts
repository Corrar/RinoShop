/** Área Clientes: a lista que nasce dos pedidos, quem é para chamar e o que cabe na ficha curta. */
import { describe, expect, it } from "vitest";
import { callMessage, cardFormSchema, customersOf, dueFirst, newCustomerSchema, agoText, seenText, validReturn, type LightCard, type SeenOrder } from "@/lib/clients/light-rules";

const now = new Date("2027-01-10T15:00:00Z");
const clock = { now, tz: "America/Sao_Paulo" } as const;
const today = "2027-01-10";
let n = 0;
const order = (o: Partial<SeenOrder> = {}): SeenOrder => ({ id: `pedido-${++n}`, customerName: "Caio Reis", customerPhone: "18990000001", channel: "APP", status: "COMPLETED", preferredSlot: null, createdAt: new Date("2026-12-20T12:00:00Z"), completedAt: new Date("2026-12-20T18:00:00Z"), ...o });
const card = (c: Partial<LightCard> = {}): LightCard => ({ id: "ficha-1", name: "Caio Reis", phone: "18990000001", returnOn: null, lastSeenOn: null, calledOn: null, createdAt: new Date("2026-12-20T12:00:00Z"), ...c });
const one = (cards: LightCard[], orders: SeenOrder[]) => customersOf(cards, orders, clock)[0];

describe("a lista", () => {
  it("junta os pedidos da mesma pessoa, com ou sem 55 e nono dígito, e usa o pedido mais novo como endereço", () => {
    const a = order({ id: "novo", customerName: "Caio R.", customerPhone: "5518990000001", createdAt: new Date("2027-01-02T12:00:00Z"), completedAt: new Date("2027-01-02T12:00:00Z") });
    const list = customersOf([], [a, order({ customerPhone: "1890000001" }), order({ customerPhone: "18990000002", customerName: "Bia Souto" })], clock);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: "novo", name: "Caio R.", last: "2027-01-02", times: 2 });
  });
  it("sem telefone, fica de fora", () => {
    expect(customersOf([], [order({ customerPhone: "" }), order({ customerPhone: "999" })], clock)).toEqual([]);
  });
  it("a ficha manda no nome e no endereço, e quem foi cadastrado à mão aparece sem pedido", () => {
    expect(one([card({ name: "Caio do corte" })], [order()])).toMatchObject({ id: "ficha-1", name: "Caio do corte", times: 1 });
    expect(one([card({ phone: "18990000009" })], [])).toMatchObject({ id: "ficha-1", last: null, times: 0 });
  });
  it("vinda: concluído, ou aceito com o dia já passado. O nunca aceito e a mensagem no WhatsApp, não", () => {
    const last = (o: Partial<SeenOrder>) => one([], [order(o)]).last;
    expect(last({ status: "ACCEPTED", completedAt: null, preferredSlot: "2027-01-08|MORNING" })).toBe("2027-01-08");
    expect(last({ status: "NEW", completedAt: null, preferredSlot: "2027-01-08|MORNING" })).toBeNull();
    expect(last({ status: "ACCEPTED", completedAt: null })).toBeNull();
    expect(last({ channel: "WHATSAPP", status: "NEW", completedAt: null })).toBeNull();
    // concluído no dia seguinte: vale o dia combinado
    expect(last({ preferredSlot: "2026-12-19|15:00" })).toBe("2026-12-19");
    // 23h de ontem na loja já é hoje no relógio do servidor
    expect(last({ completedAt: new Date("2027-01-10T02:00:00Z") })).toBe("2027-01-09");
  });
  it("hoje só conta como vinda depois de concluído: com a hora passada, continua marcado", () => {
    // 12h na loja
    const early = { status: "ACCEPTED", completedAt: null, preferredSlot: `${today}|09:00` };
    expect(one([], [order(early)])).toMatchObject({ last: null, times: 0, next: today });
    expect(one([], [order({ ...early, status: "COMPLETED", completedAt: now })])).toMatchObject({ last: today, times: 1, next: null });
  });
  it("quem vem primeiro aparece primeiro; depois, os outros do mais novo para o mais antigo", () => {
    const who = (id: string, phone: string, o: Partial<SeenOrder>) => order({ id, customerPhone: phone, ...o });
    const next = (day: string) => ({ status: "ACCEPTED", completedAt: null, preferredSlot: `${day}|09:00` });
    const list = customersOf([], [
      who("novo", "18990000003", { createdAt: new Date("2027-01-09T12:00:00Z") }),
      who("longe", "18990000004", { ...next("2027-01-20"), createdAt: new Date("2027-01-08T12:00:00Z") }),
      who("antigo", "18990000005", {}),
      who("perto", "18990000006", next("2027-01-11")),
    ], clock);
    expect(list.map((c) => c.id)).toEqual(["perto", "longe", "novo", "antigo"]);
  });
  it("diz quando a pessoa vem, ou a última vez e quantas", () => {
    expect(seenText(one([], [order({ status: "ACCEPTED", completedAt: null, preferredSlot: "2027-01-11|TIME" })]), today)).toBe("Ainda sem atendimento");
    expect(seenText(one([], [order({ status: "ACCEPTED", completedAt: null, preferredSlot: "2027-01-11|09:00" }), order()]), today)).toBe("Marcado para amanhã");
    expect(seenText(one([], [order(), order()]), today)).toBe("Veio há 21 dias · 2 vezes");
    expect(seenText(one([], [order()]), today)).toBe("Veio há 21 dias");
    // quem encomenda não "vem", e quem atende em casa vai até a pessoa
    expect(seenText(one([], [order()]), today, "Pediu")).toBe("Pediu há 21 dias");
  });
  it("o tempo em palavras curtas", () => {
    expect(["2027-01-10", "2027-01-09", "2027-01-01", "2026-11-11", "2026-09-10", "2025-12-30"].map((d) => agoText(d, today))).toEqual(["hoje", "ontem", "há 9 dias", "há 2 meses", "há 4 meses", "há 1 ano"]);
  });
});

describe("número corrigido", () => {
  const was = ["1890000001"];
  it("os pedidos feitos com o número antigo continuam na mesma pessoa, e os do novo também", () => {
    const list = customersOf([card({ phone: "18990000002", was })], [order({ customerPhone: "18990000002" }), order({ customerPhone: "18990000001" })], clock);
    expect(list).toMatchObject([{ id: "ficha-1", phone: "18990000002", times: 2 }]);
  });
  it("o número de agora de uma ficha vale mais do que o antigo de outra", () => {
    const list = customersOf([card({ id: "a", phone: "18990000002", was }), card({ id: "b", phone: "18990000001" })], [order({ customerPhone: "18990000001" })], clock);
    expect(list.map((c) => [c.id, c.times]).sort()).toEqual([["a", 0], ["b", 1]]);
  });
});

describe("para voltar", () => {
  const back = { returnOn: "2027-01-08", lastSeenOn: "2026-12-20" };
  it("passou da data e não marcou: entra. Marcou, voltou ou ainda não chegou o dia: não", () => {
    expect(one([card(back)], [order()])).toMatchObject({ due: true, returnOn: "2027-01-08" });
    expect(one([card({ ...back, returnOn: today })], [order()]).due).toBe(true);
    expect(one([card({ ...back, returnOn: "2027-01-11" })], [order()])).toMatchObject({ due: false, returnOn: "2027-01-11" });
    for (const o of [
      { status: "NEW", completedAt: null, preferredSlot: "2027-01-12|MORNING" },
      { status: "ACCEPTED", completedAt: null, preferredSlot: "2027-01-05|MORNING" },
      { completedAt: new Date("2027-01-03T12:00:00Z") },
      { status: "ACCEPTED", completedAt: null, createdAt: new Date("2027-01-09T12:00:00Z") },
    ])
      expect(one([card(back)], [order(o), order()]), JSON.stringify(o)).toMatchObject({ due: false, returnOn: null });
  });
  it("chamou: sai por 7 dias e volta. Chamado de antes da data nova não conta", () => {
    const due = (calledOn: string, returnOn = "2026-12-28") => one([card({ ...back, returnOn, calledOn })], [order()]).due;
    expect(due("2027-01-10")).toBe(false);
    expect(due("2027-01-03")).toBe(false);
    expect(due("2027-01-02")).toBe(true);
    expect(due("2027-01-05", "2027-01-08")).toBe(true);
  });
  it("o atraso maior primeiro", () => {
    const list = customersOf([card({ ...back, id: "b", phone: "18990000002" }), card({ ...back, id: "a", returnOn: "2027-01-01" }), card({ id: "c", phone: "18990000003" })], [], clock);
    expect(dueFirst(list).map((c) => c.id)).toEqual(["a", "b"]);
  });
  it("a conversa pronta não diz do que se trata, e quem encomenda não marca horário", () => {
    const who = { name: "Caio Reis", phone: "18990000001" };
    expect(callMessage(who, null, false)).toBe("Oi, Caio! Já está na hora de marcar o próximo horário. Qual dia fica bom?");
    expect(callMessage(who, "https://exemplo.test/loja/x", true)).toBe("Oi, Caio! Tudo bem? Quer fazer uma nova encomenda? Escolha aqui: https://exemplo.test/loja/x");
  });
  it("a volta é de amanhã até dois anos", () => {
    expect([today, "2027-01-11", "2029-01-09", "2029-02-01"].map((d) => validReturn(d, today))).toEqual([false, true, true, false]);
  });
});

describe("o que se escreve", () => {
  const schema = cardFormSchema({ fields: [{ key: "cut", label: "Corte" }], note: true });
  it("guarda só os campos desta loja, sem espaço sobrando", () => {
    expect(schema.parse({ f_cut: "  degradê   baixo ", f_allergy: "x", note: " prefere \r\n sábado " })).toEqual({ fields: { cut: "degradê baixo" }, note: "prefere\n sábado" });
    expect(schema.safeParse({ f_cut: "a".repeat(121) }).error?.issues[0].path).toEqual(["f_cut"]);
    expect(schema.safeParse({ note: "a".repeat(501) }).success).toBe(false);
  });
  it("sem observação na profissão, ela não entra", () => {
    expect(cardFormSchema({ fields: [], note: false }).parse({ note: "segredo", f_cut: "x" })).toEqual({ fields: {}, note: "" });
  });
  it("cadastrar à mão pede nome e WhatsApp", () => {
    expect(newCustomerSchema.parse({ name: " Bia  Souto ", phone: "+55 (18) 99000-0002" })).toEqual({ name: "Bia Souto", phone: "18990000002" });
    expect(newCustomerSchema.safeParse({ name: "Bia" }).success).toBe(false);
    expect(newCustomerSchema.safeParse({ name: "", phone: "18990000002" }).success).toBe(false);
  });
});
