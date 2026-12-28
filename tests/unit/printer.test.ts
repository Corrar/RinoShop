import { describe, expect, it } from "vitest";
import { AUTO_OFF, PRINTED_MAX, addPrinted, cleanAuto, cleanPrinted, waitingToPrint } from "@/lib/printer/auto";
import { DEFAULT_CONFIG, LABEL_PRESETS, cleanConfig, paperDots, paperLabel, withPaper, type PrinterConfig } from "@/lib/printer/config";
import { escpos, toBitmap, tspl, type Bitmap } from "@/lib/printer/encode";
import { layoutTicket, wrap, type Page } from "@/lib/printer/layout";
import { UNITS_MAX, hasCopies, orderTickets, type Row, type TicketOrder } from "@/lib/printer/ticket";

const measure = (t: string, px: number, bold: boolean) => [...t].length * px * (bold ? 0.6 : 0.55);
const nb = (s: string) => s.replace(/\u00a0/g, " ");

const order = (o: Partial<TicketOrder> = {}): TicketOrder =>
  ({
    number: 42,
    status: "NEW",
    items: [
      {
        productId: "p1",
        name: "Pastel de carne com queijo",
        qty: 2,
        unitPrice: 1700,
        note: "sem cebola",
        options: [{ id: "a", group: "Recheio extra", name: "Catupiry", price: 300 }],
        answers: [{ q: "Ponto da massa", a: "Bem frita" }],
      },
      { productId: "p2", name: "Suco de abacaxi com hortelã", qty: 1, unitPrice: 1200, note: "", options: [] },
    ],
    subtotal: 4600,
    discount: 500,
    deliveryCharged: 700,
    total: 4800,
    mode: "DELIVERY",
    couponCode: "VOLTE",
    gift: null,
    loyaltyDiscount: 0,
    customerName: "Marina Souza",
    customerPhone: "18999990000",
    address: "Rua das Flores, 120, Centro",
    reference: "Portão azul",
    payment: "CASH",
    changeFor: 10000,
    pix: null,
    preferredSlot: null,
    slotMinutes: null,
    professionalName: null,
    createdAt: "2026-12-25T22:53:00.000Z",
    tz: "America/Sao_Paulo",
    ...o,
  }) as TicketOrder;

const store = { name: "Pastelaria Teste", service: false };
/** loja com logo e CNPJ (número inventado) */
const brand = { ...store, logoUrl: "/api/uploads/x.png", cnpj: "11.222.333/0001-81" };
const words = (rows: readonly Row[]) =>
  nb(rows.map((r) => (r.k === "pair" ? `${r.l}|${r.r}` : r.k === "item" ? `${r.q} ${r.t}${r.r ? `|${r.r}` : ""}` : "t" in r ? r.t : `<${r.k}>`)).join("\n"));
const pageText = (p: Page) => nb(p.pieces.map((x) => (x.k === "text" ? x.text : "")).join(" ")).replace(/\s+/g, " ");
const cfg = (c: Partial<PrinterConfig> = {}): PrinterConfig => ({ ...DEFAULT_CONFIG, ...c });

describe("configuração", () => {
  it("lixo do navegador vira a configuração padrão", () => {
    for (const v of [null, undefined, "x", 3, [], { width: "abc", copies: 7, show: null, dpi: 999 }]) expect(cleanConfig(v)).toEqual(DEFAULT_CONFIG);
  });
  it("aceita medida com vírgula e segura dentro do que existe", () => {
    expect(cleanConfig({ width: "57,5" }).width).toBe(57.5);
    expect(cleanConfig({ width: 900, height: 1 })).toMatchObject({ width: 112, height: 15 });
  });
  it("margem nunca come o papel todo", () => {
    const c = cleanConfig({ width: 30, margin: 10 });
    expect(c.width - 2 * c.margin).toBeGreaterThanOrEqual(20);
  });
  it("rolos comuns imprimem a largura certa: 384 e 576 pontos", () => {
    expect(paperDots(withPaper(DEFAULT_CONFIG, "roll", 58)).width).toBe(384);
    expect(paperDots(withPaper(DEFAULT_CONFIG, "roll", 80)).width).toBe(576);
  });
  it("largura é sempre múltipla de 8, em qualquer medida", () => {
    for (let w = 30; w <= 112; w += 0.5) for (const dpi of [203, 300] as const) expect(paperDots(cleanConfig({ width: w, dpi })).width % 8).toBe(0);
  });
  it("trocar de rolo para etiqueta acerta comandos, corte e vias sozinho", () => {
    const label = withPaper(withPaper(DEFAULT_CONFIG, "roll", 80), "label", 60, 40);
    expect(label).toMatchObject({ kind: "label", lang: "tspl", cut: false, copies: { full: 0, item: 1 } });
    expect(withPaper(label, "roll", 58)).toMatchObject({ kind: "roll", lang: "escpos", copies: { full: 1, item: 0 } });
    // só mudou a medida: as escolhas da loja ficam
    expect(withPaper({ ...label, lang: "escpos", copies: { full: 1, kitchen: 0, delivery: 1, item: 2 } }, "label", 50, 30)).toMatchObject({ lang: "escpos", copies: { full: 1, delivery: 1, item: 2 } });
  });
  it("mudar só a altura, ou tocar na mesma medida, não desfaz os ajustes finos", () => {
    const mine = cleanConfig({ ...withPaper(DEFAULT_CONFIG, "label", 60, 40), margin: 4 });
    expect(withPaper(mine, "label", 60, 42)).toMatchObject({ height: 42, margin: 4 });
    const roll = cleanConfig({ ...withPaper(DEFAULT_CONFIG, "roll", 80), cut: false });
    expect(withPaper(roll, "roll", 80).cut).toBe(false);
  });
  it("diz a medida como a loja fala", () => {
    expect(paperLabel({ kind: "label", width: 60, height: 40 })).toBe("60 × 40 mm");
    expect(paperLabel({ kind: "roll", width: 57.5, height: 40 })).toBe("57,5 mm");
  });
});

describe("o que sai em cada via", () => {
  it("completa: tudo que a loja precisa", () => {
    const t = words(orderTickets(order(), cfg({ footer: "Obrigado!" }), store)[0].rows);
    for (const s of ["#0042", "ENTREGA", "2x Pastel de carne com queijo|28,00", "2 Catupiry (Recheio extra)|6,00", "Ponto da massa: Bem frita", "Obs.: sem cebola", "Desconto VOLTE|-5,00", "Entrega|7,00", "TOTAL|48,00", "Forma de pagamento:|Dinheiro", "Troco para:|100,00", "Marina Souza", "(18) 99999-0000", "Rua das Flores, 120, Centro", "Ref.: Portão azul", "Obrigado!"])
      expect(t).toContain(s);
  });
  it("cozinha não mostra preço, telefone nem endereço", () => {
    const t = words(orderTickets(order(), cfg(), store, "kitchen")[0].rows);
    expect(t).toContain("Obs.: sem cebola");
    expect(t).not.toMatch(/R\$|\d,\d\d|99999|Rua das Flores/);
  });
  it("entregador: endereço e quanto receber; retirada não tem essa via", () => {
    const t = words(orderTickets(order(), cfg(), store, "delivery")[0].rows);
    expect(t).toContain("COBRAR NA ENTREGA\nCobrar: 48,00");
    expect(t).toContain("#0042|3 itens");
    expect(orderTickets(order({ mode: "PICKUP" }), cfg(), store, "delivery")).toEqual([]);
  });
  it("Pix já recebido: o entregador não cobra de novo", () => {
    const t = words(orderTickets(order({ payment: "PIX", pix: { state: "PAID", payload: null, amount: 4800, storeName: "" } }), cfg(), store, "delivery")[0].rows);
    expect(t).toContain("JÁ PAGO\nNão cobrar");
    expect(t).not.toMatch(/COBRAR|Cobrar:/);
  });
  it("uma etiqueta por unidade, numeradas", () => {
    const list = orderTickets(order(), cfg(), store, "item");
    expect(list.map((t) => (t.rows[0] as { r: string }).r)).toEqual(["1/3", "2/3", "3/3"]);
    expect(words(list[2].rows)).toContain("Suco de abacaxi com hortelã");
  });
  it("pedido enorme não gasta o rolo inteiro de etiquetas", () => {
    const o = order();
    o.items[0].qty = 500;
    // passou do limite: uma por item, com a quantidade, e nenhum item fica de fora
    const list = orderTickets(o, cfg(), store, "item").map((t) => words(t.rows));
    expect(list).toHaveLength(2);
    expect(list[0]).toContain("500x Pastel de carne com queijo");
    expect(list[1]).toContain("1x Suco de abacaxi com hortelã");
    o.items[0].qty = UNITS_MAX - 1;
    expect(orderTickets(o, cfg(), store, "item")).toHaveLength(UNITS_MAX);
  });
  it("brinde do cupom sai também nas etiquetas e na via do entregador", () => {
    const o = order({ gift: "Coca-Cola lata" });
    const list = orderTickets(o, cfg(), store, "item");
    expect(list).toHaveLength(4);
    expect(words(list[3].rows)).toContain("Coca-Cola lata");
    expect((list[3].rows[0] as { r: string }).r).toBe("4/4");
    expect(words(orderTickets(o, cfg(), store, "delivery")[0].rows)).toContain("Brinde: Coca-Cola lata");
  });
  it("valor em aberto: o entregador não recebe um total que ainda falta combinar", () => {
    const fee = order({ deliveryCharged: null });
    const priced = order();
    priced.items[1].priceType = "FROM";
    for (const o of [fee, priced]) {
      const t = words(orderTickets(o, cfg(), store, "delivery")[0].rows);
      expect(t).toContain("VALOR A CONFIRMAR");
      expect(t).not.toMatch(/COBRAR|Cobrar:|TOTAL/);
      const full = words(orderTickets(o, cfg(), store, "full")[0].rows);
      expect(full).toContain("VALOR A CONFIRMAR");
      expect(full).not.toMatch(/COBRAR|Cobrar:|TOTAL/);
    }
    expect(words(orderTickets(fee, cfg(), store, "delivery")[0].rows)).toContain("Entrega|a combinar");
    // retirada não tem taxa: não é valor em aberto
    expect(words(orderTickets(order({ mode: "PICKUP", deliveryCharged: null }), cfg(), store, "full")[0].rows)).not.toContain("VALOR A CONFIRMAR");
  });
  it("promoção de entrega grátis: a taxa sai grátis com o nome dela, e os itens não têm desconto", () => {
    const o = order({ couponCode: null, dealTitle: "Sexta sem taxa", discount: 700, deliveryCharged: 0, total: 4600 });
    const t = words(orderTickets(o, cfg(), store, "full")[0].rows);
    expect(t).toContain("Entrega|grátis (promoção Sexta sem taxa)");
    expect(t).toContain("TOTAL|46,00");
    expect(t).not.toContain("|-7,00");
  });
  it("Pix ainda não confirmado: manda conferir antes de cobrar", () => {
    const t = words(orderTickets(order({ payment: "PIX", pix: { state: "PAY", payload: null, amount: 4800, storeName: "" } }), cfg(), store, "delivery")[0].rows);
    expect(t).not.toMatch(/COBRAR|Cobrar:/);
    expect(t).toContain("PIX A CONFERIR");
    expect(t).toContain("Confirme com a loja se já caiu antes de cobrar");
  });
  it("escolhas dizem de qual grupo são; o que vem no combo sai limpo", () => {
    const o = order();
    o.items[0].options = [
      { id: "vem_1", group: "Vem no combo", name: "2× X-Burguer", price: 0 },
      { id: "b", group: "X-Burguer 2: Adicionais", name: "Bacon", price: 0 },
      { id: "c", group: "", name: "Avulso", price: 0 },
    ];
    const t = words(orderTickets(o, cfg(), store, "kitchen")[0].rows).split("\n");
    expect(t).toEqual(expect.arrayContaining(["+ 2× X-Burguer", "+ X-Burguer 2: Adicionais: Bacon", "+ Avulso"]));
  });
  it("agendado sai com a data, nunca com \"amanhã\" (o papel é lido depois)", () => {
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const t = words(orderTickets(order({ preferredSlot: `${day}|18:00` }), cfg(), store, "kitchen")[0].rows);
    expect(t).toContain(`${day.slice(8)}/${day.slice(5, 7)}, às 18:00`);
    expect(t).not.toMatch(/amanhã|hoje/);
  });
  it("troco menor que o total (o peso passou): a combinar, com o que o cliente pediu", () => {
    const t = words(orderTickets(order({ total: 21850, changeFor: 21000 }), cfg(), store)[0].rows);
    expect(t).toContain("Troco:|a combinar (pediu para 210,00)");
    expect(words(orderTickets(order({ changeFor: null }), cfg(), store)[0].rows)).toContain("Troco:|sem troco");
  });
  const cake = (measure: object, o: Partial<TicketOrder> = {}) =>
    order({
      items: [{ productId: "b", name: "Bolo por kg", qty: 1, unitPrice: 18_000, note: "", priceType: "ABOUT", measure: { unit: "kg", asked: 2000, amount: 2000, rate: 7500, weigh: true, ...measure },
        options: [{ id: "med_amount", group: "Peso", name: "2 kg", price: 0 }, { id: "n", group: "Sabor", name: "Ninho", price: 1500, per: true, role: "flavor" }] }] as TicketOrder["items"],
      subtotal: 18_000, discount: 0, total: 18_700, couponCode: null, changeFor: null, ...o,
    });
  it("por kg, falta pesar: a quantidade em destaque, valor aproximado e ninguém cobra ainda", () => {
    const [full] = orderTickets(cake({}), cfg(), store);
    const t = words(full.rows);
    expect(t).toContain("1x Bolo por kg|aprox. 180,00\nPeso: 2 kg\nSabor: Ninho");
    expect(full.rows.find((r) => r.k === "text" && r.t.startsWith("Peso"))).toMatchObject({ b: true });
    // o preço do sabor é por kg: sozinho na linha dele, a conta não fecharia
    expect(t).not.toContain("15,00");
    expect(t).toContain("Total aproximado|187,00");
    expect(t).toContain("VALOR APROXIMADO\nO total certo sai ao pesar.");
    expect(t).not.toMatch(/Cobrar:|TOTAL|≈/);
    const road = words(orderTickets(cake({}), cfg(), store, "delivery")[0].rows);
    expect(road).toContain("VALOR APROXIMADO\nConfirme o valor com a loja antes de cobrar.");
    // na cozinha, o peso não leva o "+" de adicional
    expect(words(orderTickets(cake({}), cfg(), store, "kitchen")[0].rows)).toContain("\nPeso: 2 kg\n+ Sabor: Ninho");
  });
  it("por kg, já pesado: total fechado e o que cobrar", () => {
    const o = cake({ amount: 2100, done: true });
    o.items[0] = { ...o.items[0], priceType: undefined, unitPrice: 18_900 };
    const t = words(orderTickets({ ...o, subtotal: 18_900, total: 19_600 }, cfg(), store)[0].rows);
    expect(t).toContain("1x Bolo por kg|189,00");
    expect(t).toContain("TOTAL|196,00");
    expect(t).toContain("COBRAR NA ENTREGA");
  });
  it("falta pesar e falta combinar a entrega: vale o aviso de combinar", () => {
    expect(words(orderTickets(cake({}, { deliveryCharged: null }), cfg(), store)[0].rows)).toContain("VALOR A CONFIRMAR\nCombine o valor com o cliente.");
  });
  it("cento e sabor são o preço do item, não adicional; o adicional pago continua na linha dele", () => {
    const o = order();
    o.items = [{ productId: "c", name: "Brigadeiro", qty: 1, unitPrice: 16_000, note: "", options: [
      { id: "q1", group: "Quantidade", name: "Cento", price: 5500, role: "pack" }, { id: "e1", group: "Sabor", name: "Ninho", price: 2500, role: "flavor" }, { id: "x", group: "Adicionais", name: "Caixinha", price: 500 }] }];
    const t = words(orderTickets(o, cfg(), store)[0].rows);
    expect(t).toContain("1x Brigadeiro|155,00\nQuantidade: Cento\nSabor: Ninho\n1 Caixinha|5,00");
    // na cozinha o cento é a quantidade, não um "+"
    expect(words(orderTickets(o, cfg(), store, "kitchen")[0].rows)).toContain("1x Brigadeiro\nQuantidade: Cento\n+ Sabor: Ninho\n+ Caixinha");
  });
  it("item sob encomenda sai avisado", () => {
    const o = order();
    o.items[1].leadDays = 3;
    for (const k of ["full", "kitchen", "item"] as const) expect(words(orderTickets(o, cfg(), store, k).flatMap((t) => t.rows))).toContain("Sob encomenda");
  });
  it("vias na quantidade escolhida e na ordem do trabalho", () => {
    const c = cfg({ copies: { full: 1, kitchen: 2, delivery: 1, item: 0 } });
    expect(orderTickets(order(), c, store).map((t) => t.kind)).toEqual(["kitchen", "kitchen", "full", "delivery"]);
    expect(hasCopies({ copies: { full: 0, kitchen: 0, delivery: 0, item: 0 } })).toBe(false);
  });
  it("esconde o que a loja desligou", () => {
    const t = words(orderTickets(order(), cfg({ show: { logo: false, store: false, cnpj: false, date: false, prices: false, payment: false, phone: false, address: false } }), { ...store, logoUrl: "/api/uploads/x.png", cnpj: "11.222.333/0001-81" })[0].rows);
    expect(t).not.toMatch(/PASTELARIA|<logo>|CNPJ|\d,\d\d|COBRAR|Dinheiro|99999|Rua|Criado|Impresso/);
    expect(t).toContain("Marina Souza");
  });
  it("começa pela loja: logo, cupom não fiscal, nome em maiúsculas, CNPJ, entrega e número em faixa", () => {
    const rows = orderTickets(order(), cfg(), brand, "full")[0].rows;
    const t = words(rows.filter((r) => r.k !== "rule" && r.k !== "gap")).split("\n");
    expect(t.slice(0, 7)).toEqual(["<logo>", "CUPOM NÃO FISCAL", "PASTELARIA TESTE", "CNPJ: 11.222.333/0001-81", "ENTREGA", "#0042", "Criado em:|25/12/2026 19:53:00"]);
    expect(rows.find((r) => r.k === "band" && r.t === "#0042")).toMatchObject({ fit: true });
  });
  it("CPF nunca sai no papel, nem CNPJ pela metade", () => {
    for (const cnpj of ["529.982.247-25", "52998224725", "1122233300018", "", null]) expect(words(orderTickets(order(), cfg(), { ...store, cnpj }, "full")[0].rows)).not.toMatch(/CNPJ|529/);
    expect(words(orderTickets(order(), cfg(), { ...store, cnpj: "11222333000181" }, "full")[0].rows)).toContain("CNPJ: 11.222.333/0001-81");
  });
  it("seção do cardápio vira título, sem repetir em itens seguidos; Destaques e pedido antigo não têm título", () => {
    const o = order();
    const [a, b] = o.items;
    o.items = [
      { ...a, section: "Pastéis" },
      { ...b, name: "Pastel doce", section: "Pastéis" },
      { ...b, section: "Bebidas" },
      { ...b, name: "Do topo", section: "Destaques" },
      { ...b, name: "Antigo" },
    ] as TicketOrder["items"];
    for (const k of ["full", "kitchen"] as const) {
      const t = words(orderTickets(o, cfg(), store, k)[0].rows);
      expect(t.match(/\* Pastéis \*/g)).toHaveLength(1);
      expect(t.match(/\* Bebidas \*/g)).toHaveLength(1);
      expect(t).not.toMatch(/Destaques|undefined/);
    }
  });
  it("a coluna de valor fecha com o total dos itens, mesmo com adicionais e quantidade", () => {
    const o = order();
    o.items = [
      { productId: "a", name: "Lanche", qty: 3, unitPrice: 2599, note: "", options: [{ id: "x", group: "Adicionais", name: "Bacon", price: 433 }, { id: "y", group: "Molho", name: "Alho", price: 0 }, { id: "z", group: "Adicionais", name: "Queijo", price: 166 }] },
      { productId: "b", name: "Suco", qty: 1, unitPrice: 1105, note: "", options: [] },
    ] as TicketOrder["items"];
    o.subtotal = 3 * 2599 + 1105;
    const rows = orderTickets(o, cfg(), store, "full")[0].rows;
    const end = rows.findIndex((r) => r.k === "pair" && r.l === "Quantidade de itens:");
    const values = rows.slice(0, end).flatMap((r) => ((r.k === "item" || r.k === "pair") && /^\d[\d.]*,\d\d$/.test(r.r ?? "") ? [Number(r.r!.replace(/\D/g, ""))] : []));
    expect(values).toEqual([6000, 1299, 498, 1105]);
    expect(values.reduce((x, y) => x + y)).toBe(o.subtotal);
    const t = words(rows);
    for (const s of ["3x Lanche|60,00", "3 Bacon|12,99", "Molho: Alho", "3 Queijo|4,98", "Quantidade de itens:|4"]) expect(t).toContain(s);
  });
  it("valor no tamanho, a partir de ou orçamento: o total fica na linha do item, sem separar", () => {
    const size = [{ id: "g", group: "Tamanho", name: "Grande", price: 4000 }];
    const one = (it: object) => words(orderTickets(order({ items: [{ productId: "p", name: "Pizza", qty: 2, unitPrice: 4000, note: "", options: size, ...it }] as TicketOrder["items"] }), cfg(), store, "full")[0].rows);
    expect(one({})).toContain("2x Pizza|80,00\nTamanho: Grande\n");
    expect(one({ unitPrice: 9000, priceType: "FROM" })).toContain("2x Pizza|a partir de 180,00\nTamanho: Grande\n");
    expect(one({ priceType: "QUOTE" })).toContain("2x Pizza|80,00 + orçamento\nTamanho: Grande\n");
  });
  it("troco: quanto o cliente vai dar e quanto levar", () => {
    const t = (o: Partial<TicketOrder>, k: "full" | "delivery" = "full") => words(orderTickets(order(o), cfg(), store, k)[0].rows);
    for (const k of ["full", "delivery"] as const) expect(t({}, k)).toContain("Troco para:|100,00\nLevar 52,00 de troco");
    expect(t({ mode: "PICKUP", deliveryCharged: null, total: 4100 })).toContain("Separar 59,00 de troco");
    expect(t({ changeFor: null })).toContain("Troco:|sem troco");
    // valor ainda em aberto ou cancelado: não dá para dizer quanto levar
    expect(t({ deliveryCharged: null })).not.toContain("de troco");
    expect(t({ status: "CANCELLED" })).not.toContain("de troco");
  });
  it("a cobrança diz a situação certa em cada caso", () => {
    const t = (o: Partial<TicketOrder>, s = store, k: "full" | "delivery" = "full") => words(orderTickets(order(o), cfg(), s, k)[0].rows);
    expect(t({}, store, "delivery")).toContain("COBRAR NA ENTREGA\nCobrar: 48,00");
    expect(t({})).toContain("COBRAR NA ENTREGA");
    expect(t({ mode: "PICKUP" })).toContain("COBRAR NA RETIRADA");
    expect(t({}, { ...store, service: true })).toContain("COBRAR NO ATENDIMENTO");
    const pix = { state: "PAID", payload: null, amount: 4800, storeName: "" } as const;
    expect(t({ payment: "PIX", pix })).toContain("JÁ PAGO\nNão cobrar");
    expect(t({ payment: "PIX", pix: { ...pix, state: "CLAIMED" } })).toContain("PIX A CONFERIR");
    expect(t({ total: 0, discount: 5300 })).toContain("NADA A COBRAR");
    for (const k of ["full", "delivery"] as const) {
      const c = t({ status: "CANCELLED" }, store, k);
      expect(c).toContain("CANCELADO");
      expect(c).not.toMatch(/COBRAR|Cobrar/);
    }
  });
  it("cliente: quantos pedidos já fez nesta loja", () => {
    const t = (customerOrders?: number | null) => words(orderTickets(order({ customerOrders }), cfg(), store, "full")[0].rows);
    expect(t(2)).toContain("Total de pedidos: 2");
    expect(t(1)).toContain("Primeiro pedido nesta loja");
    for (const n of [null, undefined]) expect(t(n)).not.toMatch(/Total de pedidos|Primeiro pedido/);
  });
  it("previsão só quando a loja já informou o prazo, no fuso dela", () => {
    const t = (o: Partial<TicketOrder>) => words(orderTickets(order(o), cfg(), store, "full")[0].rows);
    const acceptedAt = "2026-12-25T23:03:00.000Z";
    expect(t({ status: "ACCEPTED", acceptedAt, etaMinutes: 40 })).toContain("Previsão: cerca de 20:43");
    expect(t({ status: "ACCEPTED", acceptedAt, etaMinutes: 3 * 1440 })).toContain("Previsão: até 28/12");
    for (const o of [{}, { acceptedAt }, { etaMinutes: 40 }, { acceptedAt, etaMinutes: 40, status: "CANCELLED" as const }]) expect(t(o)).not.toContain("Previsão");
  });
  it("quem entrega e quando imprimiu", () => {
    const t = words(orderTickets(order({ courier: { name: "Entregador Teste" } }), cfg(), store, "full", new Date("2026-12-25T22:54:06.000Z"))[0].rows);
    expect(t).toContain("Entregador: Entregador Teste");
    // "ENTREGA" já está no alto
    expect(t).not.toContain("Entrega feita");
    expect(t).toContain("Impresso em: 25/12/2026 19:54:06\nVitraa · vitraa.com.br");
  });
  it("logo e CNPJ entram ligados, também para quem já tinha escolhas salvas", () => {
    expect(cleanConfig({ show: { store: false } }).show).toMatchObject({ store: false, logo: true, cnpj: true });
    expect(cleanConfig({ show: { logo: false } }).show).toMatchObject({ logo: false, cnpj: true });
  });
  it("pedido cancelado e agendado saem em destaque", () => {
    const t = orderTickets(order({ status: "CANCELLED", preferredSlot: "2026-12-26|18:00" }), cfg(), store)[0].rows;
    expect(t.filter((r) => r.k === "band").length).toBeGreaterThanOrEqual(3);
  });
});

describe("ajuste ao papel", () => {
  const lay = (c: PrinterConfig, rows: Row[], title = "#0042", logo = { w: 300, h: 280 }) => {
    const p = paperDots(c);
    return { p, pages: layoutTicket(rows, { width: p.width, height: p.height, mm: p.mm, text: c.text, title, measure, logo }) };
  };
  it("nada passa da largura nem da altura, em todas as medidas, letras e vias", () => {
    const papers = [30, 58, 80, 112].map((w) => withPaper(DEFAULT_CONFIG, "roll", w)).concat(LABEL_PRESETS.map(([w, h]) => withPaper(DEFAULT_CONFIG, "label", w, h)), withPaper(DEFAULT_CONFIG, "label", 30, 15));
    for (const paper of papers)
      for (const text of ["S", "M", "L"] as const)
        for (const dpi of [203, 300] as const)
          for (const kind of ["full", "kitchen", "delivery", "item"] as const) {
            const c = cleanConfig({ ...paper, text, dpi });
            for (const t of orderTickets(order(), c, brand, kind)) {
              const { p, pages } = lay(c, t.rows);
              for (const page of pages)
                for (const x of page.pieces) {
                  if (x.k === "fill" || x.k === "logo") expect(x.x >= 0 && x.x + x.w <= p.width + 1, `${paperLabel(c)} ${text} ${kind}: ${x.k}`).toBe(true);
                  if (x.k === "text") {
                    expect(x.x + measure(x.text, x.px, x.bold), `${paperLabel(c)} ${text} ${kind}: ${x.text}`).toBeLessThanOrEqual(p.width + 1);
                    if (p.height && p.height > 160) expect(x.y + x.px, `${paperLabel(c)} ${text} ${kind}: ${x.text}`).toBeLessThanOrEqual(p.height);
                  }
                }
            }
          }
  });
  it("etiqueta pequena: some o enfeite, nunca o item, o sabor ou a observação", () => {
    const c = withPaper(DEFAULT_CONFIG, "label", 50, 30);
    const { pages } = lay(c, orderTickets(order(), c, store, "item")[0].rows);
    const all = pages.map(pageText).join(" ");
    for (const s of ["#0042", "Pastel de carne", "Catupiry", "sem cebola", "Bem frita", "Marina"]) expect(all).toContain(s);
  });
  it("não coube em uma: continua na próxima, com o número do pedido e a página", () => {
    const c = withPaper(DEFAULT_CONFIG, "label", 40, 30);
    const { pages } = lay(c, orderTickets(order(), c, store, "full")[0].rows);
    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((p, i) => expect(pageText(p)).toContain(`${i ? "#0042" : "Continua"} parte ${i + 1}/${pages.length}`));
    expect(pageText(pages[0])).toContain("#0042");
    const all = pages.map(pageText).join(" ");
    for (const s of ["Suco de abacaxi", "48,00", "Rua das Flores", "Portão azul"]) expect(all).toContain(s);
  });
  it("etiqueta grande comporta o pedido inteiro em uma só", () => {
    const c = withPaper(DEFAULT_CONFIG, "label", 100, 150);
    expect(lay(c, orderTickets(order(), c, store, "full")[0].rows).pages).toHaveLength(1);
  });
  it("sobrou espaço na etiqueta: a letra cresce, sem quebrar mais linhas", () => {
    const rows: Row[] = [{ k: "text", t: "Bolo", s: "md" }];
    const px = (w: number, h: number) => {
      const x = lay(withPaper(DEFAULT_CONFIG, "label", w, h), rows).pages[0].pieces;
      expect(x).toHaveLength(1);
      return (x[0] as { px: number }).px;
    };
    expect(px(60, 40)).toBeGreaterThan(35);
  });
  it("a quantidade tem coluna própria, e nome, adicional e observação começam alinhados depois dela", () => {
    const c = withPaper(DEFAULT_CONFIG, "roll", 80);
    const x = (find: string) => {
      const t = lay(c, orderTickets(order(), c, store, "full")[0].rows).pages[0].pieces.find((q) => q.k === "text" && q.text.startsWith(find));
      return (t as { x: number }).x;
    };
    expect(x("2x")).toBe(0);
    expect(x("Pastel")).toBeGreaterThan(20);
    expect(x("Suco")).toBe(x("Pastel"));
    expect(x("Obs.: sem")).toBe(x("Pastel"));
    expect(x("2 Catupiry")).toBeGreaterThan(x("Pastel"));
  });
  it("número do pedido e observação: letra branca numa faixa só do tamanho do texto", () => {
    const c = withPaper(DEFAULT_CONFIG, "roll", 80);
    const { p, pages } = lay(c, orderTickets(order(), c, store, "full")[0].rows);
    for (const find of ["#0042", "Obs.: sem"]) {
      const t = pages[0].pieces.find((q) => q.k === "text" && q.text.startsWith(find)) as { x: number; y: number; text: string; px: number; bold: boolean; white?: boolean };
      expect(t.white).toBe(true);
      const w = measure(t.text, t.px, t.bold);
      const box = pages[0].pieces.find((q) => q.k === "fill" && q.x <= t.x && q.x + q.w >= t.x + w && q.y <= t.y && q.y + q.h >= t.y + t.px) as { w: number };
      expect(box, find).toBeTruthy();
      expect(box.w).toBeLessThan(Math.min(p.width * 0.75, w + 3 * t.px));
    }
  });
  it("logo centralizada no rolo, sem passar de um tamanho sensato, e sem logo nada muda", () => {
    const c = withPaper(DEFAULT_CONFIG, "roll", 80);
    const rows = orderTickets(order(), c, brand, "full")[0].rows;
    const { p, pages } = lay(c, rows);
    const logo = pages[0].pieces.find((x) => x.k === "logo") as { x: number; w: number; h: number };
    expect(Math.abs(logo.x + logo.w / 2 - p.width / 2)).toBeLessThanOrEqual(1);
    expect(logo.w / logo.h).toBeCloseTo(300 / 280, 1);
    expect(logo.h).toBeLessThanOrEqual(26 * p.mm);
    // não carregou: a comanda começa no texto
    const bare = layoutTicket(rows, { width: p.width, height: null, mm: p.mm, text: "M", title: "#0042", measure });
    expect(bare[0].pieces.some((x) => x.k === "logo")).toBe(false);
    expect(bare[0].height).toBeLessThan(pages[0].height);
  });
  it("etiqueta: logo, CNPJ e rodapé são os primeiros a sair; item, sabor e observação ficam em todas as medidas", () => {
    for (const [w, h] of LABEL_PRESETS) {
      const c = withPaper(DEFAULT_CONFIG, "label", w, h);
      const { pages } = lay(c, orderTickets(order(), c, brand, "full")[0].rows);
      const all = pages.map(pageText).join(" ").replace(/\s+/g, " ");
      for (const s of ["#0042", "Pastel", "Catupiry", "Bem frita", "sem cebola", "Suco"]) expect(all, `${w}x${h}`).toContain(s);
      if (w <= 60) {
        expect(pages.flatMap((p) => p.pieces).some((x) => x.k === "logo"), `${w}x${h}`).toBe(false);
        expect(all).not.toMatch(/CNPJ|vitraa/);
      }
    }
  });
  it("palavra maior que o papel quebra em vez de sair cortada", () => {
    const parts = wrap("Paralelepipedo🍕🍕🍕", 60, 20, false, measure);
    expect(parts.join("")).toBe("Paralelepipedo🍕🍕🍕");
    for (const p of parts) expect(measure(p, 20, false)).toBeLessThanOrEqual(60);
  });
});

describe("rolo sem informação repetida e com respiro", () => {
  const full = (o: Partial<TicketOrder>, c: Partial<PrinterConfig> = {}) => words(orderTickets(order(o), cfg(c), store, "full")[0].rows);
  const it2 = (name: string, section: string) => ({ productId: name, name, qty: 1, unitPrice: 1000, note: "", options: [], section }) as unknown as TicketOrder["items"][number];
  it("o título da seção não repete o nome do item", () => {
    const t = full({ items: [it2("Monte & Saboreie - Base", "Monte & Saboreie"), it2("Molho extra", "Monte & Saboreie"), it2("Refrigerante lata", "Bebidas"), it2("Combos do dia", "COMBOS"), it2("Pastelão", "Pastel")] });
    expect(t).not.toContain("* COMBOS *");
    // o nome seguinte não diz a seção: aí o título faz falta e sai em cima dele, uma vez só
    expect(t).toContain("1x Monte & Saboreie - Base|10,00\n<gap>\n* Monte & Saboreie *\n1x Molho extra");
    expect(t.match(/\* Monte & Saboreie \*/g)).toHaveLength(1);
    expect(t).toContain("* Bebidas *\n1x Refrigerante lata");
    // palavra parecida não é a mesma
    expect(t).toContain("* Pastel *\n1x Pastelão");
    // sem título, uma linha separa da seção de cima
    expect(t).toContain("<rule>\n1x Combos do dia");
  });
  it("o total aparece uma vez só; na etiqueta a cobrança pode sair em outra folha e leva o valor", () => {
    expect(full({}).match(/48,00/g)).toHaveLength(1);
    expect(full({})).toContain("COBRAR NA ENTREGA");
    expect(full({}, { kind: "label", width: 100, height: 150 })).toContain("Cobrar: 48,00");
    expect(words(orderTickets(order(), cfg(), store, "delivery")[0].rows)).toContain("Cobrar: 48,00");
  });
  it("sem taxa nem desconto, os itens já são o total", () => {
    const same = { mode: "PICKUP", deliveryCharged: 0, discount: 0, couponCode: null, total: 4600 } as const;
    expect(full(same)).not.toContain("Total dos itens");
    expect(full(same)).toContain("TOTAL|46,00");
    expect(full({ ...same, discount: 600, total: 4000 })).toContain("Total dos itens|46,00");
  });
  it("na etiqueta, as contas não se separam do TOTAL nem a previsão do endereço", () => {
    let broken = 0;
    for (const [w, h] of [[40, 30], [50, 30], [60, 40], [80, 50], [100, 50]])
      for (let n = 1; n <= 9; n++) {
        const c = withPaper(DEFAULT_CONFIG, "label", w, h);
        const p = paperDots(c);
        const o = order({ items: Array.from({ length: n }, (_, i) => it2(`Item ${i + 1}`, "")), acceptedAt: "2026-12-25T22:54:00.000Z", etaMinutes: 40 });
        const pages = layoutTicket(orderTickets(o, c, store, "full")[0].rows, { width: p.width, height: p.height, mm: p.mm, text: "M", title: "#0042", measure }).map(pageText);
        for (const t of pages) if (/^(Continua )?(#0042 )?(parte \d+\/\d+ )?(TOTAL|Previsão)/.test(t)) broken++;
      }
    expect(broken).toBe(0);
  });
  it("na etiqueta apertada, o título escondido não vira linha: ocupa o mesmo que o espaço comum", () => {
    const rows = (soft: boolean): Row[] => [{ k: "item", q: "1x", t: "a", s: "lg" }, soft ? { k: "rule", soft: true } : { k: "gap" }, { k: "item", q: "1x", t: "b", s: "lg" }];
    const lay = (r: Row[]) => layoutTicket(r, { width: 384, height: 75, mm: 8, text: "M", title: "", measure });
    expect(lay(rows(true))).toEqual(lay(rows(false)));
  });
  it("cada linha tracejada tem espaço dos dois lados, e a etiqueta continua compacta", () => {
    const rows: Row[] = [{ k: "text", t: "a", s: "sm" }, { k: "rule" }, { k: "text", t: "b", s: "sm" }, { k: "gap", air: true }, { k: "text", t: "c", s: "sm" }];
    const at = (height: number | null) => layoutTicket(rows, { width: 384, height, mm: 8, text: "M", title: "", measure })[0].pieces.map((x) => x.y);
    const [a, dash, b, c] = at(null);
    expect(dash - (a + 30)).toBeGreaterThanOrEqual(16);
    expect(b - dash).toBeGreaterThanOrEqual(16);
    expect(c - b).toBeGreaterThan(40);
    // na etiqueta o respiro extra não ocupa nada: a letra c vem logo depois da b
    const small = layoutTicket(rows, { width: 384, height: 111, mm: 8, text: "M", title: "", measure })[0].pieces.map((x) => x.y);
    expect(small[3] - small[2]).toBe(30);
  });
});

describe("comandos da impressora", () => {
  const bmp: Bitmap = { bytesPerRow: 2, height: 200, data: new Uint8Array(400).fill(0b10100000) };
  it("imagem vira 1 bit por ponto, preto = 1, transparente = papel", () => {
    const px = [0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0, 90, 90, 90, 255];
    expect([...toBitmap(px, 4, 1).data]).toEqual([0b10010000]);
  });
  it("ESC/POS: liga, manda em faixas e só corta quando pedido", () => {
    const p = { mm: 8, top: 0 };
    const out = escpos([bmp], { kind: "roll", cut: true, feed: 10, gap: 2 }, p);
    expect([...out.slice(0, 5)]).toEqual([0x1b, 0x40, 0x1b, 0x61, 1]);
    // 200 linhas = faixas de 128 e 72
    expect([...out.slice(5, 13)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 128, 0]);
    expect([...out.slice(13 + 256, 13 + 256 + 8)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 72, 0]);
    expect([...out.slice(-4)]).toEqual([0x1d, 0x56, 0x42, 0]);
    // 10 mm de papel em branco no fim: 80 linhas de imagem vazia
    expect([...escpos([bmp], { kind: "roll", cut: false, feed: 10, gap: 2 }, p).slice(-168)]).toEqual([0x1d, 0x76, 0x30, 0, 2, 0, 80, 0, ...new Array(160).fill(0)]);
  });
  it("TSPL: tamanho e espaço da etiqueta, imagem invertida e uma impressão por página", () => {
    const out = tspl([bmp, bmp], { kind: "label", width: 60, height: 40, gap: 2, feed: 0, cut: false }, { mm: 8, left: 16, top: 12 });
    const text = String.fromCharCode(...out);
    expect(text).toContain("SIZE 60 mm,40 mm\r\nGAP 2 mm,0 mm\r\n");
    expect(text).toContain("BITMAP 16,12,2,200,0,");
    expect(text.match(/PRINT 1,1/g)).toHaveLength(2);
    expect(out[text.indexOf("200,0,") + 6]).toBe(0b01011111);
  });
});

describe("impressão automática", () => {
  const since = "2026-12-25T20:00:00.000Z";
  const now = Date.parse("2026-12-25T21:00:00.000Z");
  const on = { on: true, since, awake: true };
  const o = (id: string, at: string, status = "NEW", acceptedAt: string | null = null) => ({ id, status, createdAt: `2026-12-25T${at}:00.000Z`, acceptedAt: acceptedAt && `2026-12-25T${acceptedAt}:00.000Z` });
  it("só o que chegou depois de ligar, uma vez, do mais antigo para o mais novo", () => {
    const list = [o("c", "20:40"), o("velho", "19:59"), o("a", "20:10"), o("b", "20:20")];
    expect(waitingToPrint(list, on, "new", ["b"], now).map((x) => x.id)).toEqual(["a", "c"]);
    expect(waitingToPrint(list, AUTO_OFF, "new", [], now)).toEqual([]);
  });
  it("aceito em outro aparelho antes de imprimir ainda sai; concluído e cancelado, não", () => {
    const list = [o("a", "20:10", "ACCEPTED", "20:11"), o("b", "20:10", "COMPLETED"), o("c", "20:10", "CANCELLED")];
    expect(waitingToPrint(list, on, "new", [], now).map((x) => x.id)).toEqual(["a"]);
  });
  it("ao aceitar: vale a hora do aceite, mesmo de pedido que chegou antes de ligar", () => {
    const list = [o("a", "19:50", "ACCEPTED", "20:05"), o("b", "20:10")];
    expect(waitingToPrint(list, on, "accepted", [], now).map((x) => x.id)).toEqual(["a"]);
  });
  it("pedido aceito ontem não sai quando a impressora volta", () => {
    expect(waitingToPrint([o("a", "20:10", "ACCEPTED", "20:12")], on, "new", [], now + 13 * 3_600_000)).toEqual([]);
  });
  it("sem resposta desde ontem (loja fechada de noite): sai quando o aparelho liga", () => {
    expect(waitingToPrint([o("a", "20:10")], on, "new", [], now + 13 * 3_600_000).map((x) => x.id)).toEqual(["a"]);
    // a loja aceitou em casa agora há pouco: também não é pedido velho
    const casa = { ...o("b", "20:10", "ACCEPTED"), acceptedAt: "2026-12-26T09:30:00.000Z" };
    expect(waitingToPrint([casa], on, "new", [], now + 13 * 3_600_000).map((x) => x.id)).toEqual(["b"]);
  });
  it("aceito ontem para hoje: a idade conta da hora combinada, não do aceite", () => {
    const manha = now + 13 * 3_600_000; // 26/12, 07:00 em SP
    const aceito = (id: string, over: object) => ({ ...o(id, "20:10", "ACCEPTED", "20:12"), ...over });
    const list = [
      aceito("hora", { preferredSlot: "2026-12-26|18:30" }),
      aceito("periodo", { preferredSlot: "2026-12-26|MORNING" }),
      aceito("encomenda", { leadTimeDays: 2 }),
      aceito("prazo", { leadTimeDays: 1, etaMinutes: 3 * 1440 }),
      aceito("passou", { preferredSlot: "2026-12-25|17:30" }),
      aceito("rapido", { etaMinutes: 45 }),
    ];
    for (const when of ["new", "accepted"] as const) expect(waitingToPrint(list, on, when, [], manha).map((x) => x.id)).toEqual(["hora", "periodo", "encomenda", "prazo"]);
    // dois dias depois só a encomenda com prazo maior ainda está por fazer
    expect(waitingToPrint(list, on, "new", [], manha + 2 * 86_400_000).map((x) => x.id)).toEqual(["prazo"]);
  });
  it("a hora combinada é no relógio da cidade da loja (MS uma hora depois)", () => {
    const at = (tz: "America/Sao_Paulo" | "America/Campo_Grande") => ({ ...o(tz, "20:10", "ACCEPTED", "20:12"), preferredSlot: "2026-12-25|18:00", tz });
    const cedo = Date.parse("2026-12-26T09:30:00.000Z"); // 12h30 depois das 18:00 de SP, 11h30 depois das de MS
    expect(waitingToPrint([at("America/Sao_Paulo"), at("America/Campo_Grande")], on, "new", [], cedo).map((x) => x.id)).toEqual(["America/Campo_Grande"]);
  });
  it("lê o que está guardado sem quebrar", () => {
    expect(cleanAuto({ on: true })).toEqual({ on: false, since: null, awake: true });
    expect(cleanAuto({ on: true, since, awake: false })).toEqual({ on: true, since, awake: false });
    expect(cleanPrinted({})).toEqual([]);
    let list: string[] = [];
    for (let i = 0; i < PRINTED_MAX + 5; i++) list = addPrinted(list, `o${i}`);
    expect(list).toHaveLength(PRINTED_MAX);
    expect(list.at(-1)).toBe(`o${PRINTED_MAX + 4}`);
  });
});

it("só serviço sob orçamento: sem 'Total dos itens 0,00' em cima do total a combinar", () => {
  const quote = order({ items: [{ productId: "s", name: "Dia da noiva", qty: 1, unitPrice: 0, note: "", options: [], priceType: "QUOTE" }], subtotal: 0, discount: 0, deliveryCharged: 0, total: 0, mode: "PICKUP", couponCode: null });
  expect(orderTickets(quote, cfg(), store, "full").map((x) => words(x.rows)).join("\n")).not.toContain("Total dos itens");
  expect(orderTickets(order(), cfg(), store, "full").map((x) => words(x.rows)).join("\n")).toContain("Total dos itens|46,00");
});
