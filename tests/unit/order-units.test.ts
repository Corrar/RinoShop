/** O pedido de um item que vem mais de um: cada unidade com as suas escolhas em toda saída (quadro, janela, cliente, papel, aviso, agenda, WhatsApp). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";
import { buildOrderMessage, resolveOptions, type ChosenOption, type OptionGroup } from "@/lib/cart";
import { eventDescription } from "@/lib/calendar-feed";
import { renderEmail } from "@/lib/email-template";
import { newOrderItemText, newOrderItemsText } from "@/lib/order-details";
import { unitLinesOf, unitParts, unitsWithGap } from "@/lib/order-units";
import { DEFAULT_CONFIG, paperDots, withPaper, type PrinterConfig } from "@/lib/printer/config";
import { layoutTicket, type Page } from "@/lib/printer/layout";
import { orderTickets, type Row } from "@/lib/printer/ticket";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, cancelMyOrder: null, moveMyOrder: null, unwatchMyOrder: null, watchMyOrder: null }));
vi.stubGlobal("document", { body: {} });
const { OrderDialog } = await import("@/components/painel/order-dialog");
const { OrderCard } = await import("@/components/painel/order-board");
const { OrderTicket } = await import("@/components/painel/order-ticket");
const { OrderTracker } = await import("@/components/site/order-tracker");

const opt = (unit: string, group: string, name: string, price = 0): ChosenOption => ({ id: `${unit}-${name}`, group: `${unit}: ${group}`, name, price, unit });
const TWO = [opt("Açaí 1", "Sabor", "Tradicional"), opt("Açaí 1", "Adicionais", "Granola"), opt("Açaí 1", "Adicionais", "Nutella", 300), opt("Açaí 2", "Sabor", "Ninho", 200), opt("Açaí 2", "Adicionais", "Banana")];
const acai = (over: object = {}) => ({ productId: "a", name: "Combo 2 açaís", qty: 1, unitPrice: 3000, note: "sem colher", options: TWO, ...over });
/** combo ligado: o que vem nele, a escolha de um dos lanches e a do combo inteiro */
const LINKED: ChosenOption[] = [
  { id: "vem_1", group: "Vem no combo", name: "2× X-Burguer", price: 0 },
  opt("X-Burguer 1", "ponto", "Mal passado"),
  opt("X-Burguer 2", "ponto", "Bem passado"),
  { id: "m", group: "Molho", name: "Barbecue", price: 0 },
];
/** como um pedido antigo ficou gravado */
const old = (options = TWO) => options.map(({ unit, ...o }) => (void unit, o));

const order = (items: object[], over: object = {}) =>
  ({
    id: "o1", number: 7, status: "ACCEPTED", items, itemCount: 1, subtotal: 3000, discount: 0, deliveryCharged: null, total: 3000, mode: "PICKUP", couponCode: null, loyaltyDiscount: 0,
    customerName: "Cliente", customerPhone: "18999990000", address: "", reference: "", payment: "CARD", changeFor: null, etaMinutes: null, leadTimeDays: null, preferredSlot: null, slotMinutes: null,
    professionalName: null, courierId: null, courier: null, cancelledBy: null, cancelReason: null, tz: "America/Sao_Paulo", off: null, pix: null, gift: null, hasAccount: false, reach: true,
    createdAt: "2026-12-20T12:00:00.000Z", acceptedAt: "2026-12-20T12:00:00.000Z", readyAt: null, completedAt: null, cancelledAt: null, ...over,
  }) as unknown as BoardOrder;
const nb = (s: string) => s.replace(/\u00a0/g, " ").replace(/&nbsp;/g, " ");
const words = (html: string) => nb(html).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const dialog = (items: object[]) =>
  words(renderToStaticMarkup(createElement(OrderDialog, { o: order(items), now: Date.parse("2026-12-20T13:00:00Z"), onClose() {}, onAdvance: async () => true, onCancel: async () => true, onPixPaid: async () => true, slug: "loja", storeName: "Loja", storeCity: "Cidade", printHref: "/x" })));
const card = (items: object[]) => words(renderToStaticMarkup(createElement(OrderCard, { o: order(items), now: Date.parse("2026-12-20T13:00:00Z"), storeName: "Loja", saving: false, onOpen() {}, onCancel() {}, onFail: async () => {}, onAdvance: async () => true })));
const tracker = (items: object[]) =>
  words(renderToStaticMarkup(createElement(OrderTracker, {
    token: "t", pushKey: null, renderedAt: Date.parse("2026-12-20T13:00:00Z"),
    initial: { status: "ACCEPTED", etaMinutes: null, tz: "America/Sao_Paulo", acceptedAt: null, readyAt: null, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, updatedAt: "2026-12-20T12:00:00.000Z" },
    order: {
      id: "o1", number: "#0007", createdAt: "2026-12-20T12:00:00.000Z", mode: "PICKUP", items, subtotal: 3000, discount: 0, deliveryCharged: null, total: 3000, couponCode: null, customerName: "Ana", address: "", reference: "", payment: "CARD", changeFor: null,
      store: { href: "/loja/loja", name: "Loja", logoUrl: null, brandColor: "#123456", whatsapp: "18990000000", phone: null, address: "", openingHours: "{}" },
    },
  } as unknown as Parameters<typeof OrderTracker>[0])));

describe("separar o item", () => {
  it("cada unidade com as suas; o que é do conjunto vem antes", () => {
    const p = unitParts({ options: LINKED });
    expect(p.general.map((o) => o.name)).toEqual(["2× X-Burguer", "Barbecue"]);
    expect(p.units.map((u) => [u.name, u.options.map((o) => o.name)])).toEqual([["X-Burguer 1", ["Mal passado"]], ["X-Burguer 2", ["Bem passado"]]]);
    expect(unitLinesOf({ options: LINKED })).toEqual(["2× X-Burguer, Barbecue", "X-Burguer 1: Mal passado", "X-Burguer 2: Bem passado"]);
  });
  it("pedido antigo: a lista de sempre, na ordem gravada", () => {
    const options = [...old()].reverse();
    expect(unitParts({ options })).toEqual({ general: options, units: [] });
    expect(unitParts({})).toEqual({ general: [], units: [] });
  });
  it("a unidade que ficou sem escolha não some", () => {
    const groups: OptionGroup[] = [1, 2, 3].map((u) => ({ id: `m${u}-g`, name: `Açaí ${u}: Adicionais`, unit: `Açaí ${u}`, min: 0, max: 2, choices: [{ id: `m${u}-gra`, name: "Granola", price: 0 }] }));
    const units = unitsWithGap(groups, resolveOptions(groups, ["m2-gra"]).chosen)!;
    expect(units).toEqual(["Açaí 1", "Açaí 2", "Açaí 3"]);
    const item = { options: resolveOptions(groups, ["m2-gra"]).chosen, units };
    expect(unitLinesOf(item)).toEqual(["Açaí 1: sem escolhas", "Açaí 2: Granola", "Açaí 3: sem escolhas"]);
    // todas montadas, nenhuma montada ou item comum: nada a gravar
    expect(unitsWithGap(groups, resolveOptions(groups, ["m1-gra", "m2-gra", "m3-gra"]).chosen)).toBeNull();
    expect(unitsWithGap(groups, [])).toBeNull();
    expect(unitsWithGap([{}], [{}])).toBeNull();
  });
});

describe("telas", () => {
  it("quadro: uma linha por unidade, e nenhuma some quando são muitas", () => {
    expect(card([acai()])).toContain("|1×| Combo 2 açaís| · sem colher|Açaí 1| Tradicional, Granola, Nutella|Açaí 2| Ninho, Banana|");
    const six = Array.from({ length: 6 }, (_, i) => opt(`Açaí ${i + 1}`, "Sabor", "Ninho"));
    const html = card([acai({ options: six, note: "" })]);
    expect(html).toContain("|Açaí 3| Ninho|+ Açaí 4, Açaí 5, Açaí 6|");
    expect(card([acai({ options: LINKED, note: "" })])).toContain("Combo 2 açaís| (2× X-Burguer, Barbecue)|X-Burguer 1| Mal passado|");
  });
  it("quadro: pedido antigo numa linha só", () => {
    expect(card([acai({ options: old() })])).toContain("|1×| Combo 2 açaís| (Tradicional, Granola, Nutella, Ninho, Banana)| · sem colher|");
  });
  it("janela do pedido: o nome da unidade em cima, o grupo sem repetir a unidade", () => {
    const html = dialog([acai()]);
    expect(html).toContain("|Açaí 1|Sabor: |Tradicional|Adicionais: |Granola|, |Nutella| (+R$ 3,00)|Açaí 2|Sabor: |Ninho| (+R$ 2,00)|Adicionais: |Banana|");
    expect(html).not.toContain("Açaí 1:");
    expect(dialog([acai({ options: old() })])).toContain("|Açaí 1: Sabor: |Tradicional|");
    expect(dialog([acai({ units: ["Açaí 1", "Açaí 2"], options: TWO.slice(0, 1) })])).toContain("|Açaí 2|Sem escolhas|");
  });
  it("dois combos iguais: quadro e janela dizem quantos fazer de cada", () => {
    expect(card([acai({ qty: 2 })])).toContain("|Açaí 1 (fazer 2)| Tradicional, Granola, Nutella|Açaí 2 (fazer 2)| Ninho, Banana|");
    expect(dialog([acai({ qty: 2 })])).toContain("|Açaí 1 (fazer 2)|Sabor: |");
    expect(card([acai()])).not.toContain("fazer");
  });
  it("quadro: muita escolha diz quantas faltam, em vez de cortar no meio", () => {
    const many = ["Leite condensado", "Granola", "Paçoca triturada", "Morango", "Banana", "Creme de avelã", "Leite em pó", "Gotas de chocolate"].map((n) => opt("Açaí 1", "Complementos", n));
    const html = card([acai({ options: [...many, opt("Açaí 2", "Complementos", "Uva")], note: "" })]);
    expect(html).toMatch(/\|Açaí 1\| Leite condensado, Granola, [^|]* \+\d\|Açaí 2\| Uva\|/);
  });
  it("cliente: acompanhamento separado por unidade", () => {
    expect(tracker([acai()])).toContain("|Combo 2 açaís|Açaí 1|Tradicional, Granola, Nutella|Açaí 2|Ninho, Banana|");
    expect(tracker([acai({ options: old() })])).toContain("|Combo 2 açaís|Tradicional, Granola, Nutella, Ninho, Banana|");
  });
});

const cfg = (c: Partial<PrinterConfig> = {}): PrinterConfig => ({ ...DEFAULT_CONFIG, ...c });
const store = { name: "Açaí da Praça", service: false };
const rowsText = (rows: readonly Row[]) => nb(rows.map((r) => (r.k === "pair" ? `${r.l}${r.r ? `|${r.r}` : ""}` : r.k === "item" ? `${r.q} ${r.t}${r.r ? `|${r.r}` : ""}` : "t" in r ? r.t : `<${r.k}>`)).join("\n"));
const paper = (items: object[], kind: "kitchen" | "full" | "item", c = cfg()) => orderTickets(order(items), c, store, kind)[0];

describe("papel", () => {
  it("cozinha: a unidade numa faixa e as escolhas dela embaixo", () => {
    const { rows } = paper([acai()], "kitchen");
    expect(rowsText(rows)).toContain("1x Combo 2 açaís\nAçaí 1\n+ Sabor: Tradicional\n+ Granola\n+ Nutella\nAçaí 2\n+ Sabor: Ninho\n+ Banana\nObs.: sem colher");
    const heads = rows.filter((r) => r.k === "pair" && /^Açaí \d$/.test(nb(r.l)));
    expect(heads).toHaveLength(2);
    expect(heads.every((r) => r.k === "pair" && r.inv && r.b && r.in === 1)).toBe(true);
    for (const r of rows) if ("t" in r && r.t.startsWith("+")) expect(r).toMatchObject({ in: 2 });
  });
  it("completa: o adicional com o valor dentro da unidade", () => {
    expect(rowsText(paper([acai()], "full").rows)).toContain("1x Combo 2 açaís|25,00\nAçaí 1\nSabor: Tradicional\nGranola\n1 Nutella|3,00\nAçaí 2\n1 Ninho (Sabor)|2,00\nBanana\nObs.: sem colher");
    expect(words(renderToStaticMarkup(createElement(OrderTicket, { o: order([acai()]), slug: "loja", at: "2026-12-20T13:00:00.000Z", storeName: "Loja", service: false })))).toContain("|Açaí 2|1 Ninho (Sabor)|2,00|Banana|");
  });
  it("dois combos iguais: diz quantos fazer de cada, e o adicional não parece dobrado no copo", () => {
    expect(rowsText(paper([acai({ qty: 2 })], "kitchen").rows)).toContain("2x Combo 2 açaís\nAçaí 1 (fazer 2)\n+ Sabor: Tradicional\n+ Granola\n+ Nutella\nAçaí 2 (fazer 2)\n");
    const full = rowsText(paper([acai({ qty: 2 })], "full").rows);
    // a coluna continua fechando com o total
    expect(full).toContain("2x Combo 2 açaís|50,00\nAçaí 1 (fazer 2)\nSabor: Tradicional\nGranola\n1 Nutella (2 x 3,00)|6,00\nAçaí 2 (fazer 2)\n1 Ninho (Sabor, 2 x 2,00)|4,00");
    // etiqueta de cada pacote: uma por combo, e nela é 1 de cada
    expect(rowsText(paper([acai({ qty: 2 })], "item").rows)).toContain("Açaí 1\n+ Sabor");
    // item comum: como sempre
    expect(rowsText(paper([acai({ qty: 2, options: [{ id: "n", group: "Adicionais", name: "Nutella", price: 300 }] })], "full").rows)).toContain("2 Nutella|6,00");
  });
  it("várias do mesmo grupo numa linha só, com o nome do grupo uma vez", () => {
    const free = ["Granola", "Leite em pó", "Paçoca"].map((n) => opt("Açaí 1", "Complementos grátis", n));
    const items = [acai({ options: [opt("Açaí 1", "Sabor", "Ninho"), ...free, opt("Açaí 2", "Sabor", "Tradicional")], note: "" })];
    expect(rowsText(paper(items, "kitchen").rows)).toContain("Açaí 1\n+ Sabor: Ninho\n+ Complementos grátis: Granola, Leite em pó, Paçoca\nAçaí 2\n");
    expect(dialog(items)).toContain("|Complementos grátis: |Granola|, |Leite em pó|, |Paçoca|Açaí 2|");
  });
  it("combo ligado: o que vem e a escolha do conjunto antes; unidade sem escolha aparece", () => {
    expect(rowsText(paper([acai({ options: LINKED, note: "" })], "kitchen").rows)).toContain("\n+ 2× X-Burguer\n+ Molho: Barbecue\nX-Burguer 1\n+ Ponto: Mal passado\nX-Burguer 2\n+ Ponto: Bem passado");
    expect(rowsText(paper([acai({ options: TWO.slice(0, 1), units: ["Açaí 1", "Açaí 2"], note: "" })], "item").rows)).toContain("Açaí 1\n+ Sabor: Tradicional\nAçaí 2\nsem escolhas");
  });
  it("pedido antigo sai como sempre", () => {
    expect(rowsText(paper([acai({ options: old() })], "kitchen").rows)).toContain("1x Combo 2 açaís\n+ Açaí 1: Sabor: Tradicional\n+ Açaí 1: Adicionais: Granola\n");
  });

  const measure = (t: string, px: number, bold: boolean) => [...t].length * px * (bold ? 0.6 : 0.55);
  const lay = (items: object[], kind: "kitchen" | "full" | "item", c: PrinterConfig) => {
    const { width, height } = paperDots(c);
    const t = paper(items, kind, c);
    return layoutTicket(t.rows, { width, height, mm: c.dpi / 25.4, text: c.text, title: t.title, measure });
  };
  const texts = (p: Page) => p.pieces.flatMap((x) => (x.k === "text" ? [nb(x.text)] : []));
  it("cabe em 58 e 80 mm, com as escolhas para dentro do nome da unidade", () => {
    for (const mm of [58, 80]) for (const kind of ["kitchen", "full"] as const) {
      const [page] = lay([acai()], kind, withPaper(DEFAULT_CONFIG, "roll", mm));
      for (const x of page.pieces) if (x.k === "text") expect(x.x + measure(x.text, x.px, x.bold), `${mm} ${kind} ${x.text}`).toBeLessThanOrEqual(page.width + 1);
      const at = (t: RegExp) => page.pieces.find((x) => x.k === "text" && t.test(nb(x.text)))!;
      expect((at(/Banana/) as { x: number }).x).toBeGreaterThan((at(/^Açaí 2$/) as { x: number }).x);
    }
  });
  it("etiqueta pequena: a continuação diz de qual unidade é, e o nome dela nunca fica sozinho no fim", () => {
    const many = ["Açaí 1", "Açaí 2"].flatMap((u) => ["Banana", "Granola", "Leite em pó", "Morango", "Paçoca", "Nutella", "Kiwi", "Uva"].map((n) => opt(u, "Adicionais", `${n} ${u.slice(-1)}`)));
    for (const [w, h] of [[50, 30], [60, 40], [40, 25], [80, 50]]) {
      const pages = lay([acai({ options: many })], "item", { ...withPaper(DEFAULT_CONFIG, "label", w), height: h }).map(texts);
      expect(pages.length, `${w}x${h}`).toBeGreaterThan(w === 80 ? 0 : 1);
      let last = "";
      for (const lines of pages) {
        let unit = "";
        for (const t of lines) {
          if (/^Açaí \d( \(cont\.\))?$/.test(t)) unit = t.slice(0, 6);
          const m = /^\+ .* ?([12])$/.exec(t);
          if (m) expect(unit, `${w}x${h}: ${lines.join(" / ")}`).toBe(`Açaí ${m[1]}`);
        }
        last = lines[lines.length - 1];
        expect(last, `${w}x${h}`).not.toMatch(/^Açaí \d$/);
      }
      // o nome inteiro sai uma vez só: a etiqueta que continua não parece outro açaí
      for (const u of ["Açaí 1", "Açaí 2"]) expect(pages.flat().filter((t) => t === u), `${w}x${h}`).toHaveLength(1);
      const all = pages.flat().join(" ");
      for (const o of many) expect(all).toContain(o.name);
    }
  });
});

describe("textos", () => {
  it("aviso do pedido novo: as duas unidades, cada uma com as suas", () => {
    expect(newOrderItemsText([acai()])).toBe("1× Combo 2 açaís (Açaí 1: Tradicional, Granola, Nutella; Açaí 2: Ninho, Banana; sem colher)");
    expect(newOrderItemsText([acai({ options: old() })])).toBe("1× Combo 2 açaís (Tradicional, Granola, Nutella, Ninho, Banana, sem colher)");
  });
  it("aviso comprido: corta as escolhas, nunca uma unidade", () => {
    const names = ["Leite condensado", "Granola", "Paçoca triturada", "Morango", "Banana", "Creme de avelã", "Leite em pó"];
    const six = Array.from({ length: 6 }, (_, i) => names.map((n) => opt(`Açaí ${i + 1}`, "Adicionais", n))).flat();
    const t = newOrderItemsText([acai({ options: six, note: "" })]);
    for (let i = 1; i <= 6; i++) expect(t).toContain(`Açaí ${i}: `);
    expect(t).toMatch(/Açaí 2: Leite condensado \+6; Açaí 3/);
    expect(t.length).toBeLessThan(260);
    // dois com muita coisa: cabe mais de cada
    expect(newOrderItemsText([acai({ options: six.slice(0, 14), note: "" })])).toBe("1× Combo 2 açaís (Açaí 1: Leite condensado, Granola, Paçoca triturada, Morango, Banana +2; Açaí 2: Leite condensado, Granola, Paçoca triturada, Morango, Banana +2)");
    // o pior caso ainda passa no limite de um aviso (4 KB)
    const huge = Array.from({ length: 6 }, (_, i) => Array.from({ length: 160 }, (_, n) => opt(`Açaí ${i + 1}`, "Adicionais", `${"ç".repeat(60)}${n}`))).flat();
    expect(Buffer.byteLength(newOrderItemsText(Array.from({ length: 5 }, () => acai({ options: huge, note: "" }))))).toBeLessThan(3000);
  });
  it("e-mail: o item e uma linha por unidade, sem cortar", () => {
    expect(newOrderItemText(acai({ qty: 2, note: "" }))).toBe("2× Combo 2 açaís\nAçaí 1 (fazer 2): Tradicional, Granola, Nutella\nAçaí 2 (fazer 2): Ninho, Banana");
    expect(newOrderItemText(acai())).toBe("1× Combo 2 açaís\nAçaí 1: Tradicional, Granola, Nutella\nAçaí 2: Ninho, Banana\nObs.: sem colher");
    expect(newOrderItemText(acai({ options: old() }))).toBe(newOrderItemsText([acai({ options: old() })]));
  });
  it("e-mail: as linhas do item saem separadas, sem deixar passar HTML", () => {
    const mail = renderEmail({ title: "T", intro: "I", button: "B", url: "https://x", outro: "O", list: { items: [{ text: "1× Combo\nAçaí 1: <b>Ninho</b>" }] } } as Parameters<typeof renderEmail>[0]);
    expect(mail.html).toContain("1× Combo<br>Açaí 1: &#60;b&#62;Ninho");
    expect(mail.text).toContain("- 1× Combo\n  Açaí 1: ");
  });
  it("agenda: uma linha por unidade", () => {
    const o = { id: "o", number: 7, preferredSlot: null, customerName: "Ana", customerPhone: "", address: "", mode: "PICKUP" };
    expect(eventDescription({ ...o, items: [acai({ options: LINKED })] }, "https://x").split("\n").slice(0, 4)).toEqual(["1x Combo 2 açaís (2× X-Burguer, Barbecue)", "  X-Burguer 1: Mal passado", "  X-Burguer 2: Bem passado", "  Obs.: sem colher"]);
    expect(eventDescription({ ...o, items: [acai({ options: old() })] }, "https://x").split("\n")[0]).toBe("1x Combo 2 açaís (Tradicional, Granola, Nutella, Ninho, Banana)");
  });
  it("WhatsApp: uma linha por unidade; sem unidade, como antes", () => {
    const send = (chosen: ChosenOption[], qty = 1) =>
      buildOrderMessage({
        storeName: "Açaí da Praça", mode: "PICKUP", payment: "PIX", customer: { name: "Ana", address: "", reference: "" },
        lines: [{ key: "a", ...acai({ qty }), options: [], listPrice: 3000, lineTotal: 3000, chosen }],
        totals: { subtotal: 3000, discount: 0, total: 3000, deliveryFee: null, deliveryCharged: null, deliveryDiscount: 0, loyaltyDiscount: 0, coupon: null, deal: null, estimate: null },
      } as unknown as Parameters<typeof buildOrderMessage>[0]);
    expect(send(TWO)).toContain("açaís — R$ 30,00\n   Açaí 1: Tradicional, Granola, Nutella\n   Açaí 2: Ninho, Banana\n   _Obs.: sem colher_");
    expect(send(TWO, 2)).toContain("\n   Açaí 1 (fazer 2): Tradicional, Granola, Nutella\n   Açaí 2 (fazer 2): Ninho, Banana\n");
    expect(send(old())).toContain("açaís — R$ 30,00\n   Tradicional, Granola, Nutella, Ninho, Banana\n");
  });
});
