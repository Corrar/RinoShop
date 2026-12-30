import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";
import { DEFAULT_CONFIG, LABEL_PRESETS, cleanConfig, paperDots, withPaper, type CopyKind, type PrinterConfig } from "@/lib/printer/config";
import { emojiInk, splitEmoji } from "@/lib/printer/emoji";
import { escpos, type Bitmap } from "@/lib/printer/encode";
import { layoutTicket, wrap, type Page, type Piece } from "@/lib/printer/layout";
import { autoPrint } from "@/lib/printer/once";
import { logoInk } from "@/lib/printer/logo";
import { orderTickets, type Row, type TicketOrder } from "@/lib/printer/ticket";

/* Casos achados ao conferir a comanda no papel (dados inventados) */

let saved: PrinterConfig = DEFAULT_CONFIG;
vi.mock("@/components/site/cart/local-store", async (real) => ({ ...(await real<object>()), useLocalStore: () => saved }));

const measure = (t: string, px: number) => [...t].length * px * 0.5;
const nb = (s: string) => s.replace(/\u00a0/g, " ");
const item = (o: object = {}) => ({ productId: "p", name: "Lanche teste", qty: 1, unitPrice: 2000, note: "", options: [], ...o }) as TicketOrder["items"][number];
const order = (o: Partial<TicketOrder> = {}): TicketOrder =>
  ({
    number: 4821, status: "ACCEPTED", items: [item()], subtotal: 2000, discount: 0, deliveryCharged: 500, total: 2500, mode: "DELIVERY", couponCode: null, gift: null, loyaltyDiscount: 0,
    customerName: "Ana Teste", customerPhone: "18999990000", customerOrders: 1, address: "Rua Inventada, 10", reference: "", payment: "CARD", changeFor: null, pix: null, preferredSlot: null, slotMinutes: null,
    professionalName: null, createdAt: "2026-12-26T22:00:00.000Z", acceptedAt: null, etaMinutes: null, courier: null, tz: "America/Sao_Paulo", ...o,
  }) as TicketOrder;
const store = { name: "Loja Teste", service: false };
const words = (rows: readonly Row[]) => nb(rows.map((r) => (r.k === "pair" ? `${r.l}|${r.r}` : r.k === "item" ? `${r.q} ${r.t}|${r.r ?? ""}` : "t" in r ? r.t : `<${r.k}>`)).join("\n"));
const say = (o: TicketOrder, kind: CopyKind = "full", s = store) => words(orderTickets(o, DEFAULT_CONFIG, s, kind)[0].rows);
const lay = (c: PrinterConfig, o: TicketOrder, kind: CopyKind, s = store, logo: { w: number; h: number } | null = null) => {
  const p = paperDots(c);
  return orderTickets(o, c, s, kind).map((t) => layoutTicket(t.rows, { width: p.width, height: p.height, mm: p.mm, text: c.text, title: t.title, alert: t.alert, measure, logo }));
};
const texts = (p: Page) => p.pieces.flatMap((x) => (x.k === "text" ? [nb(x.text)] : []));
const piece = (p: Page, find: string) => p.pieces.find((x) => x.k === "text" && nb(x.text).startsWith(find)) as Extract<Piece, { k: "text" }>;

describe("o que está escrito", () => {
  it("pedido já concluído não manda cobrar de novo nem levar troco", () => {
    for (const o of [order({ status: "COMPLETED", payment: "CASH", changeFor: 5000 }), order({ status: "COMPLETED", mode: "PICKUP", deliveryCharged: 0, total: 2000 }), order({ status: "COMPLETED", deliveryCharged: null })])
      for (const k of ["full", ...(o.mode === "DELIVERY" ? (["delivery"] as const) : [])] as const) {
        const t = say(o, k);
        expect(t).toContain("PEDIDO CONCLUÍDO");
        expect(t).not.toMatch(/COBRAR|Cobrar|de troco|antes de cobrar/);
      }
    const pix = { payload: null, amount: 2500, storeName: "" };
    expect(say(order({ status: "COMPLETED", payment: "PIX", pix: { ...pix, state: "PAID" } }))).toContain("JÁ PAGO");
    expect(say(order({ status: "COMPLETED", payment: "PIX", pix: { ...pix, state: "CLAIMED" } }))).toContain("PIX A CONFERIR");
  });
  it("nada a cobrar: também não manda levar troco", () => {
    for (const k of ["full", "delivery"] as const) {
      const t = say(order({ total: 0, discount: 2500, loyaltyDiscount: 2500, deliveryCharged: 0, payment: "CASH", changeFor: 5000 }), k);
      expect(t).toContain("NADA A COBRAR");
      expect(t).not.toMatch(/troco/i);
    }
  });
  it("item sem título de seção não parece ser da seção de cima", () => {
    const o = order({ items: [item({ name: "Suco", section: "Bebidas" }), item({ name: "Lanche", section: "Destaques" }), item({ name: "Água", section: "Bebidas" })] });
    for (const k of ["full", "kitchen"] as const) expect(say(o, k)).toMatch(/1x Suco\|.*\n<rule>\n1x Lanche\|.*\n<gap>\n\* Bebidas \*\n1x Água/);
  });
  it("roupa: a comanda diz o tamanho uma vez só", () => {
    const o = order({ items: [item({ options: [{ id: "m", group: "Tamanho", name: "Tamanho M", price: 0 }, { id: "z", group: "Cor", name: "Azul", price: 0 }] })] });
    const rows = orderTickets(o, DEFAULT_CONFIG, store, "full")[0].rows.flatMap((r) => (r.k === "text" ? [nb(r.t)] : []));
    expect(rows).toContain("Tamanho M");
    expect(rows).toContain("Cor: Azul");
  });
  it("cozinha e etiqueta por item: sabor, adicional e resposta em negrito, e maiores que o texto comum na cozinha", () => {
    const o = order({ items: [item({ options: [{ id: "s", group: "Sabores", name: "Calabresa", price: 0 }, { id: "a", group: "Adicionais", name: "Bacon", price: 300 }], answers: [{ q: "Ponto", a: "Ao ponto" }] })] });
    for (const k of ["kitchen", "item"] as const) {
      const rows = orderTickets(o, DEFAULT_CONFIG, store, k)[0].rows.filter((r) => r.k === "text" && /Calabresa|Bacon|Ao ponto/.test(r.t));
      expect(rows).toHaveLength(3);
      for (const r of rows) expect(r).toMatchObject({ b: true });
    }
    const page = lay(DEFAULT_CONFIG, o, "kitchen")[0][0];
    expect(piece(page, "+ Bacon").px).toBeGreaterThan(27);
    expect(piece(page, "+ Bacon").px).toBeLessThan(piece(page, "Lanche").px);
    expect(piece(page, "Quantidade").px * (piece(page, "Quantidade").tall ?? 1)).toBeLessThanOrEqual(piece(page, "+ Bacon").px);
    // na via completa, o sabor escolhido pesa igual ao que veio na observação
    expect(orderTickets(o, DEFAULT_CONFIG, store, "full")[0].rows.find((r) => r.k === "text" && r.t.includes("Calabresa"))).toMatchObject({ b: true });
  });
  it("serviço: o profissional sai uma vez e a taxa se chama deslocamento", () => {
    const s = { ...store, service: true };
    const o = order({ preferredSlot: "2026-12-29|09:00", slotMinutes: 120, professionalName: "Otávio Lima", deliveryCharged: 0 });
    for (const k of ["full", "kitchen"] as const) expect(say(o, k, s).match(/Otávio Lima/g)).toHaveLength(1);
    expect(say(o, "full", s)).toContain("Deslocamento|grátis");
    expect(say({ ...o, deliveryCharged: null }, "delivery", s)).toContain("Deslocamento|a combinar");
    expect(say(o, "full", s)).not.toMatch(/^Entrega\|/m);
    // sem hora marcada, o nome continua saindo
    expect(say(order({ professionalName: "Otávio Lima" }), "kitchen", s)).toContain("Com Otávio Lima");
    for (const w of [58, 80]) for (const t of texts(lay(withPaper(DEFAULT_CONFIG, "roll", w), o, "full", s)[0][0])) expect(t).not.toMatch(/^·/);
  });
  it("rótulo de pagamento e de total cabe em uma linha no rolo de 58 mm", () => {
    const paid = order({ payment: "PIX", pix: { state: "PAID", payload: null, amount: 2500, storeName: "" } });
    for (const k of ["full", "delivery"] as const) expect(texts(lay(DEFAULT_CONFIG, paid, k)[0][0])).toEqual(expect.arrayContaining(["Forma de pagamento:", "Pix"]));
    // cancelado não tem a faixa JÁ PAGO: a linha avisa que o dinheiro entrou
    expect(say({ ...paid, status: "CANCELLED" })).toContain("já pago");
    const quote = order({ mode: "PICKUP", deliveryCharged: null, items: [item({ unitPrice: 14500, priceType: "FROM" }), item({ unitPrice: 0, priceType: "QUOTE" })], subtotal: 14500, total: 14500 });
    expect(say(quote)).toContain("Até agora|145,00 + orçamento");
    expect(say(quote)).not.toContain("Total dos itens");
    const fee = order({ items: [item({ unitPrice: 14500, priceType: "QUOTE" })], subtotal: 14500, total: 15000 });
    expect(texts(lay(DEFAULT_CONFIG, fee, "full")[0][0])).toContain("Total dos itens");
  });
});

describe("encaixe das linhas", () => {
  it("número e unidade não se separam", () => {
    const o = order({ items: [item({ name: "Batata frita crocante (200 g)" }), item({ name: "Refrigerante de guaraná 2 litros" }), item({ name: "Torta", options: [{ id: "h", group: "Adicionais", name: "Hambúrguer bovino de 150 g", price: 900 }] })] });
    for (const c of [DEFAULT_CONFIG, withPaper(DEFAULT_CONFIG, "label", 40, 30)])
      for (const k of ["full", "kitchen", "item"] as const)
        for (const t of lay(c, o, k).flat().flatMap(texts)) expect(t).not.toMatch(/^(g\)?|litros)$|(200|150|guaraná 2|^2)$/);
  });
  it("adicional comprido continua embaixo do nome, não do sinal nem da quantidade", () => {
    const o = order({ items: [item({ options: [{ id: "a", group: "X-Burguer 1: Ponto da carne", name: "Ao ponto e bem tostado por fora", price: 0 }, { id: "b", group: "Adicionais", name: "Hambúrguer bovino artesanal de costela", price: 900 }] })] });
    const next = (k: CopyKind, find: string) => {
      const page = lay(DEFAULT_CONFIG, o, k)[0][0];
      const all = page.pieces.filter((x) => x.k === "text");
      const first = piece(page, find);
      return { first, second: all[all.findIndex((x) => x === first) + (k === "full" && find === "1 Hamb" ? 2 : 1)] };
    };
    for (const [k, find] of [["kitchen", "+ X-Burguer"], ["full", "1 Hamb"]] as const) {
      const { first, second } = next(k, find);
      expect(second.y).toBeGreaterThan(first.y);
      expect(second.x - first.x).toBe(Math.round(measure("+ ", first.px)));
    }
  });
  it("nome comprido usa a largura toda a partir da segunda linha", () => {
    expect(wrap("aa bb cc dd ee", 50, 20, false, measure, 80)).toEqual(["aa bb", "cc dd ee"]);
    const page = lay(DEFAULT_CONFIG, order({ items: [item({ name: "Lanche artesanal da casa com queijo canastra e geleia de pimenta", unitPrice: 125000 })] }), "full")[0][0];
    const [first, second] = [piece(page, "Lanche"), piece(page, "Lanche")].map((p, i) => (i ? (page.pieces.filter((x) => x.k === "text" && x.x === p.x && x.y > p.y)[0] as typeof p) : p));
    expect(second.text.length).toBeGreaterThan(first.text.length);
  });
  it("sem coluna de quantidade, sabor e aviso de encomenda alinham com o nome", () => {
    for (const [w, h] of [[40, 30], [60, 40], [100, 50]]) {
      const page = lay(withPaper(DEFAULT_CONFIG, "label", w, h), order({ items: [item({ leadDays: 2, note: "Sabor: Guaraná zero" })] }), "item")[0][0];
      expect(piece(page, "Sabor:").x).toBe(piece(page, "Lanche").x);
      expect(piece(page, "Sob encomenda").x).toBe(piece(page, "Lanche").x);
    }
  });
});

describe("continuação na próxima etiqueta", () => {
  const long = "um bem passado e sem cebola, o outro ao ponto com molho à parte, cortar os dois ao meio e mandar guardanapo extra";
  it("etiqueta por item: a continuação diz o pedido, qual unidade, o produto, a parte e que é observação", () => {
    const c = withPaper(DEFAULT_CONFIG, "label", 40, 30);
    const o = order({ items: [item({ name: "Brasa Duplo Cheddar", qty: 2, note: `${long}, ${long}, ${long}` }), item({ name: "Suco" })] });
    const pages = lay(c, o, "item")[0];
    expect(pages.length).toBeGreaterThan(1);
    const [a, b] = [texts(pages[0]).join(" "), texts(pages[1]).join(" ")];
    expect(a).toContain(`parte 1/${pages.length}`);
    expect(b).toContain(`parte 2/${pages.length}`);
    expect(b).toMatch(/#4821 · 1\/3 · Brasa/);
    expect(b).toContain("Obs. (cont.):");
    // nada se perde no corte
    const note = pages.flatMap((p) => p.pieces.flatMap((x) => (x.k === "text" && x.white ? [nb(x.text)] : []))).join(" ").replace(/#4821|Obs\. \(cont\.\): |Obs\.: /g, "").trim();
    expect(note).toBe(o.items[0].note);
  });
  it("cancelado continua avisado em todas as partes", () => {
    const c = withPaper(DEFAULT_CONFIG, "label", 40, 30);
    const o = order({ status: "CANCELLED", items: [item({ note: `${long}, ${long}, ${long}` }), item({ name: "Suco de abacaxi com hortelã" })] });
    for (const k of ["full", "item", "kitchen", "delivery"] as const)
      for (const pages of lay(c, { ...o, address: "Avenida dos Exemplos, 1520, apartamento 34, bloco B, Vila Modelo", reference: "Prédio bege em frente à padaria, tocar duas vezes" }, k))
        for (const p of pages) expect(texts(p).join(" "), k).toContain("CANCELADO");
  });
  it("detalhe nunca fica sem o nome do item na mesma etiqueta", () => {
    const names = ["Pão francês", "Banana-prata (kg)", "Queijo mussarela fatiado", "Detergente neutro", "Leite integral 1 litro"];
    const items = Array.from({ length: 25 }, (_, i) => item({ name: `${names[i % 5]} n${i}x`, options: [{ id: "c", group: "Corte", name: `fino ${i}y`, price: 0 }], note: i % 3 ? "" : `o mais fresco que tiver ${i}z` }));
    for (const [w, h] of LABEL_PRESETS)
      for (const k of ["full", "kitchen"] as const)
        for (const p of lay(withPaper(DEFAULT_CONFIG, "label", w, h), order({ items, subtotal: 50000, total: 50500 }), k).flat()) {
          const all = texts(p).join(" ");
          for (const [, n] of all.matchAll(/(?:fino|tiver) (\d+)[yz]/g)) expect(all, `${w}x${h} ${k}`).toMatch(new RegExp(`n${n}x|\\(cont\\.\\)|…`));
        }
  });
  it("a faixa de cobrança e o valor saem na mesma etiqueta, e nenhuma etiqueta sai só com a sobra de um bloco", () => {
    const o = order({ address: "Avenida dos Exemplos, 1520, apto 34, Vila Modelo", reference: "Prédio bege em frente à padaria", items: [item({ name: "Clássico Simples", options: [{ id: "a", group: "Adicionais", name: "Alface", price: 150 }] }), item({ name: "Refrigerante de guaraná 2 litros" })], acceptedAt: "2026-12-26T22:10:00.000Z", etaMinutes: 40 });
    for (const [w, h] of LABEL_PRESETS)
      for (const k of ["full", "delivery"] as const) {
        const pages = lay(withPaper(DEFAULT_CONFIG, "label", w, h), o, k)[0].map((p) => texts(p).join(" "));
        const at = (s: string) => pages.findIndex((t) => t.includes(s));
        expect(at("Cobrar: 25,00"), `${w}x${h} ${k}`).toBe(at("COBRAR NA"));
        expect(at("Previsão")).toBe(at("Exemplos"));
      }
  });
  it("texto enorme sem espaço em etiqueta minúscula não trava nem perde letra", () => {
    const c = cleanConfig({ ...withPaper(DEFAULT_CONFIG, "label", 30, 15) });
    const name = "x".repeat(300);
    for (const k of ["item", "kitchen"] as const) {
      const pages = lay(c, order({ items: [item({ name, note: "y".repeat(400) })] }), k).flat();
      const all = pages.flatMap(texts).join("");
      expect((all.match(/x/g) ?? []).length).toBeGreaterThanOrEqual(300);
      expect((all.match(/y/g) ?? []).length).toBe(400);
    }
  });
});

describe("emoji na térmica", () => {
  it("separa o emoji inteiro do texto (pele, família, bandeira, tecla)", () => {
    expect(splitEmoji("Obs.: ❌ cebola 🙏🏽 1️⃣ 👨‍👩‍👧 🇧🇷 2x")).toEqual([
      { t: "Obs.: " }, { t: "❌", emoji: true }, { t: " cebola " }, { t: "🙏🏽", emoji: true }, { t: " " }, { t: "1️⃣", emoji: true }, { t: " " }, { t: "👨‍👩‍👧", emoji: true }, { t: " " }, { t: "🇧🇷", emoji: true }, { t: " 2x" },
    ]);
    expect(splitEmoji("Pão 12 #4821 *")).toEqual([{ t: "Pão 12 #4821 *" }]);
  });
  it("tecla com número vira só o número: o quadrado azul sairia vazio", () => {
    expect(say(order({ items: [item({ note: "1️⃣ sem cebola" })] }))).toContain("Obs.: 1 sem cebola");
  });
  const art = (color: number[], hole?: number[]) => {
    const px = new Uint8ClampedArray(20 * 20 * 4);
    for (let y = 4; y < 16; y++) for (let x = 4; x < 16; x++) px.set(hole && x > 7 && x < 12 && y > 7 && y < 12 ? hole : color, (y * 20 + x) * 4);
    return px;
  };
  it("vermelho vira tinta cheia, claro vira contorno, e o desenho de dentro aparece", () => {
    const at = (ink: Uint8Array, x: number, y: number) => ink[y * 20 + x];
    const red = emojiInk(art([221, 46, 68, 255]), 20, 20);
    expect([at(red, 10, 10), at(red, 4, 4), at(red, 1, 1)]).toEqual([1, 1, 0]);
    const yellow = emojiInk(art([255, 204, 77, 255], [60, 40, 30, 255]), 20, 20);
    expect([at(yellow, 4, 10), at(yellow, 6, 6), at(yellow, 10, 10)]).toEqual([1, 0, 1]);
    const check = emojiInk(art([40, 150, 70, 255], [255, 255, 255, 255]), 20, 20);
    expect([at(check, 6, 6), at(check, 10, 10)]).toEqual([1, 0]);
  });
});

it("logo em fundo claro colorido: a letra escura é tinta e o miolo branco é papel", () => {
  const px = new Uint8ClampedArray(60 * 60 * 4);
  for (let y = 0; y < 60; y++)
    for (let x = 0; x < 60; x++) {
      const [letter, white] = [x >= 15 && x < 45 && y >= 40 && y < 50, x >= 15 && x < 45 && y >= 10 && y < 35];
      px.set(letter ? [200, 30, 30, 255] : white ? [255, 255, 255, 255] : [255, 200, 0, 255], (y * 60 + x) * 4);
    }
  const ink = logoInk(px, 60, 60)!;
  const at = (x: number, y: number) => ink.data[(y - (50 - ink.h)) * ink.w + (x - 15)];
  expect(at(30, 45)).toBeGreaterThan(0.9);
  expect(ink.h <= 10 || at(30, 20) === 0).toBe(true);
  // só tem figura clara: aí ela é a tinta, senão a logo sumiria
  for (let i = 0; i < 3600; i++) if (px[i * 4 + 1] === 30) px.set([255, 200, 0, 255], i * 4);
  expect(Math.max(...logoInk(px, 60, 60)!.data)).toBeGreaterThan(0.5);
});

it("ESC/POS: o branco vai desenhado, porque há impressora que ignora o comando de avançar o papel", () => {
  const data = new Uint8Array(48 * 300);
  data.fill(255, 0, 48 * 20);
  data.fill(255, 48 * 200, 48 * 260);
  const b: Bitmap = { bytesPerRow: 48, height: 300, data };
  const out = escpos([b], { kind: "roll", cut: false, feed: 12, gap: 2 }, { mm: 8, top: 0 });
  const paper: number[] = [];
  // só existe imagem depois da abertura: nenhum outro comando mexe no papel
  for (let at = 5; at < out.length; ) {
    expect([...out.slice(at, at + 4)]).toEqual([0x1d, 0x76, 0x30, 0]);
    const w = out[at + 4] + out[at + 5] * 256;
    const h = out[at + 6] + out[at + 7] * 256;
    expect(h).toBeLessThanOrEqual(128);
    const image = out.slice(at + 8, at + 8 + h * w);
    // imagem estreita só para o branco: o Bluetooth é lento
    if (w !== 48) expect([w, image.every((v) => v === 0)]).toEqual([8, true]);
    for (let y = 0; y < h; y++) paper.push(...image.slice(y * w, (y + 1) * w), ...new Array(48 - w).fill(0));
    at += 8 + h * w;
  }
  expect(out.length).toBeLessThan(48 * 82 + 8 * 320);
  // a folha inteira e, no fim, 12 mm para rasgar sem levar a última linha
  expect(paper).toEqual([...data, ...new Array(48 * 96).fill(0)]);
});

describe("comanda impressa pelo sistema", () => {
  beforeEach(() => void (saved = DEFAULT_CONFIG));
  const html = async (o: Partial<TicketOrder> = {}) => {
    const { OrderTicket } = await import("@/components/painel/order-ticket");
    return nb(renderToStaticMarkup(createElement(OrderTicket, { o: order(o) as BoardOrder, slug: "loja", at: "2026-12-26T22:01:00.000Z", storeName: "Loja Teste", service: false, logoUrl: "/x.png", cnpj: "11.222.333/0001-81" })));
  };
  it("respeita o que a loja desligou neste aparelho e leva o recado", async () => {
    expect(await html()).toContain("CNPJ: 11.222.333/0001-81");
    saved = cleanConfig({ show: { cnpj: false, phone: false }, footer: "Volte sempre" });
    const t = await html();
    expect(t).not.toMatch(/CNPJ|99999-0000/);
    expect(t).toContain("Volte sempre");
    expect(t).toContain("Impresso em: 26/12/2026 19:01:00");
  });
  it("título da seção, item e detalhes formam um bloco que não quebra entre folhas", async () => {
    const t = await html({ items: [item({ section: "Lanches", note: "sem cebola" }), item({ name: "Suco", section: "Bebidas" })] });
    const blocks = t.split("break-inside-avoid").slice(1);
    const one = blocks.find((b) => b.includes("* Lanches *"))!;
    expect(one).toContain("Lanche teste");
    expect(one).toContain("sem cebola");
    expect(one).not.toContain("Suco");
    const charge = blocks.find((b) => b.includes("COBRAR NA ENTREGA"))!;
    // o valor já está no TOTAL, logo acima
    expect(charge).not.toContain("Cobrar:");
  });
  it("emoji na faixa preta ganha fundo branco", async () => {
    expect(await html({ items: [item({ note: "❌ cebola" })] })).toMatch(/<span class="[^"]*bg-white[^"]*">❌<\/span>/);
  });
  it("tocar em Imprimir enquanto a logo carrega não abre a janela duas vezes", async () => {
    vi.useFakeTimers();
    try {
      let ready = () => {};
      const print = vi.fn();
      const a = autoPrint(new Promise<void>((ok) => (ready = ok)), print);
      a.now();
      ready();
      await vi.advanceTimersByTimeAsync(5000);
      expect(print).toHaveBeenCalledTimes(1);
      // sem toque nenhum, abre sozinha uma vez; saiu da página antes, nenhuma
      autoPrint(Promise.resolve(), print);
      autoPrint(Promise.resolve(), print).cancel();
      await vi.advanceTimersByTimeAsync(5000);
      expect(print).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
