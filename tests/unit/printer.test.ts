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
const words = (rows: readonly Row[]) => nb(rows.map((r) => (r.k === "pair" ? `${r.l}|${r.r}` : "t" in r ? r.t : `<${r.k}>`)).join("\n"));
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
    for (const s of ["#0042", "Entrega", "2x Pastel de carne com queijo|R$ 34,00", "+ Recheio extra: Catupiry", "Ponto da massa: Bem frita", "OBS: sem cebola", "Desconto VOLTE|-R$ 5,00", "Entrega|R$ 7,00", "TOTAL|R$ 48,00", "Pagamento|Dinheiro", "Troco para|R$ 100,00", "Marina Souza", "(18) 99999-0000", "Rua das Flores, 120, Centro", "Ref.: Portão azul", "Obrigado!"])
      expect(t).toContain(s);
  });
  it("cozinha não mostra preço, telefone nem endereço", () => {
    const t = words(orderTickets(order(), cfg(), store, "kitchen")[0].rows);
    expect(t).toContain("OBS: sem cebola");
    expect(t).not.toMatch(/R\$|99999|Rua das Flores/);
  });
  it("entregador: endereço e quanto receber; retirada não tem essa via", () => {
    const t = words(orderTickets(order(), cfg(), store, "delivery")[0].rows);
    expect(t).toContain("RECEBER|R$ 48,00");
    expect(t).toContain("#0042|3 itens");
    expect(orderTickets(order({ mode: "PICKUP" }), cfg(), store, "delivery")).toEqual([]);
  });
  it("Pix já recebido: o entregador não cobra de novo", () => {
    const t = words(orderTickets(order({ payment: "PIX", pix: { state: "PAID", payload: null, amount: 4800, storeName: "" } }), cfg(), store, "delivery")[0].rows);
    expect(t).toContain("TOTAL (pago)");
    expect(t).not.toContain("RECEBER");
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
      expect(t).toContain("Valor a confirmar com a loja");
      expect(t).not.toContain("RECEBER");
      expect(words(orderTickets(o, cfg(), store, "full")[0].rows)).toContain("Valor em aberto");
    }
    expect(words(orderTickets(fee, cfg(), store, "delivery")[0].rows)).toContain("Entrega|a combinar");
    // retirada não tem taxa: não é valor em aberto
    expect(words(orderTickets(order({ mode: "PICKUP", deliveryCharged: null }), cfg(), store, "full")[0].rows)).not.toContain("Valor em aberto");
  });
  it("Pix ainda não confirmado: manda conferir antes de cobrar", () => {
    const t = words(orderTickets(order({ payment: "PIX", pix: { state: "PAY", payload: null, amount: 4800, storeName: "" } }), cfg(), store, "delivery")[0].rows);
    expect(t).not.toContain("RECEBER");
    expect(t).toContain("confirme com a loja se já caiu");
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
    expect(t).toContain("Troco|a combinar (pediu para R$ 210,00)");
    expect(words(orderTickets(order({ changeFor: null }), cfg(), store)[0].rows)).toContain("Troco|sem troco");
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
    const t = words(orderTickets(order(), cfg({ show: { store: false, date: false, prices: false, payment: false, phone: false, address: false } }), store)[0].rows);
    expect(t).not.toMatch(/Pastelaria|R\$|Dinheiro|99999|Rua/);
    expect(t).toContain("Marina Souza");
  });
  it("pedido cancelado e agendado saem em destaque", () => {
    const t = orderTickets(order({ status: "CANCELLED", preferredSlot: "2026-12-26|18:00" }), cfg(), store)[0].rows;
    expect(t.filter((r) => r.k === "band").length).toBeGreaterThanOrEqual(3);
  });
});

describe("ajuste ao papel", () => {
  const lay = (c: PrinterConfig, rows: Row[], title = "#0042") => {
    const p = paperDots(c);
    return { p, pages: layoutTicket(rows, { width: p.width, height: p.height, mm: p.mm, text: c.text, title, measure }) };
  };
  it("nada passa da largura nem da altura, em todas as medidas, letras e vias", () => {
    const papers = [30, 58, 80, 112].map((w) => withPaper(DEFAULT_CONFIG, "roll", w)).concat(LABEL_PRESETS.map(([w, h]) => withPaper(DEFAULT_CONFIG, "label", w, h)), withPaper(DEFAULT_CONFIG, "label", 30, 15));
    for (const paper of papers)
      for (const text of ["S", "M", "L"] as const)
        for (const dpi of [203, 300] as const)
          for (const kind of ["full", "kitchen", "delivery", "item"] as const) {
            const c = cleanConfig({ ...paper, text, dpi });
            for (const t of orderTickets(order(), c, store, kind)) {
              const { p, pages } = lay(c, t.rows);
              for (const page of pages)
                for (const x of page.pieces) {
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
    pages.forEach((p, i) => expect(pageText(p)).toContain(`${i ? "#0042" : "Continua"} ${i + 1}/${pages.length}`));
    expect(pageText(pages[0])).toContain("#0042");
    const all = pages.map(pageText).join(" ");
    for (const s of ["Suco de abacaxi", "R$ 48,00", "Rua das Flores", "Portão azul"]) expect(all).toContain(s);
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
  it("palavra maior que o papel quebra em vez de sair cortada", () => {
    const parts = wrap("Paralelepipedo🍕🍕🍕", 60, 20, false, measure);
    expect(parts.join("")).toBe("Paralelepipedo🍕🍕🍕");
    for (const p of parts) expect(measure(p, 20, false)).toBeLessThanOrEqual(60);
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
    expect([...escpos([bmp], { kind: "roll", cut: false, feed: 10, gap: 2 }, p).slice(-3)]).toEqual([0x1b, 0x4a, 80]);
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

it("só serviço sob orçamento: sem 'Subtotal R$ 0,00' em cima do total a combinar", () => {
  const quote = order({ items: [{ productId: "s", name: "Dia da noiva", qty: 1, unitPrice: 0, note: "", options: [], priceType: "QUOTE" }], subtotal: 0, discount: 0, deliveryCharged: 0, total: 0, mode: "PICKUP", couponCode: null });
  expect(orderTickets(quote, cfg(), store, "full").map((x) => words(x.rows)).join("\n")).not.toContain("Subtotal");
  expect(orderTickets(order(), cfg(), store, "full").map((x) => words(x.rows)).join("\n")).toContain("Subtotal|R$ 46,00");
});
