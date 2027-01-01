/** A tela Pedidos desenhada: uma barra baixa, abas que a loja usa e o cartão com um passo só. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BoardOrder } from "@/lib/orders";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
const { OrderBoard } = await import("@/components/painel/order-board");
const { OrderBar } = await import("@/components/painel/order-bar");
const { OrderDialog } = await import("@/components/painel/order-dialog");
const { OrdersHeader } = await import("@/components/painel/orders-tabs");
const { boardWords } = await import("@/components/painel/order-words");

beforeAll(() => {
  vi.stubGlobal("document", { body: {} });
  // "hoje" no horário marcado vem do relógio
  vi.useFakeTimers({ now: Date.parse("2026-12-28T12:00:00-03:00"), toFake: ["Date"] });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const plain = (html: string) => html.replace(/\u00a0/g, " ").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const names = (html: string) => [...html.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
const NOW = Date.parse("2026-12-28T12:00:00-03:00");
const order = (over: object = {}) =>
  ({
    id: "o1", number: 7, status: "NEW", items: [{ productId: "b", name: "Corte", qty: 1, unitPrice: 4000, note: "", options: [] }], itemCount: 1, subtotal: 4000, discount: 0, deliveryCharged: null, total: 4000, mode: null,
    customerName: "Ana Souza", customerPhone: "18999990000", address: "", reference: "", payment: null, changeFor: null, etaMinutes: null, leadTimeDays: null, preferredSlot: null, slotMinutes: null, professionalName: null, couponCode: null, loyaltyDiscount: 0,
    courierId: null, courier: null, offer: null, handoff: null, fail: null, track: null, tz: "America/Sao_Paulo", off: null, pix: null, payChange: null, gift: null, hasAccount: false, reach: null, trackPath: null,
    createdAt: "2026-12-28T14:58:00.000Z", movedAt: null, acceptedAt: null, readyAt: null, completedAt: null, cancelledAt: null, ...over,
  }) as unknown as BoardOrder;
const chair = boardWords({ service: true, agenda: true });
const desk = { newQuotes: 0, newestQuote: null, quotesVersion: "" } as never;
const board = (orders: BoardOrder[], more: object = {}) =>
  renderToStaticMarkup(createElement(OrderBoard, { initial: orders, quotes: desk, enrollments: desk, acceptingOrders: true, tz: "America/Sao_Paulo", slug: "x", storeName: "X", storeOpen: true, pushKey: null, renderedAt: NOW, ...more }));
const serves = { service: true, words: chair };

describe("abas da área", () => {
  const tabs = (newQuotes: number | null, active: "ao-vivo" | "orcamentos" | "historico" = "ao-vivo", newCount = 2) => plain(renderToStaticMarkup(createElement(OrdersHeader, { active, newCount, newQuotes, enrollments: null })));
  it("Orçamentos só para quem usa, ou para quem abriu o endereço", () => {
    expect(tabs(null)).not.toContain("Orçamentos");
    expect(tabs(0)).toContain("Orçamentos");
    expect(tabs(null, "orcamentos")).toContain("Orçamentos");
    for (const t of [tabs(null), tabs(0)]) expect(t).toMatch(/Histórico\|Relatório/);
  });
  it("no quadro, a contagem de novos não se repete na aba", () => {
    expect(tabs(null)).not.toContain("Ao vivo|2");
    expect(tabs(null, "historico")).toContain("Ao vivo|2");
  });
});

describe("barra do quadro", () => {
  const bar = (over: object = {}) =>
    renderToStaticMarkup(createElement(OrderBar, { live: true, words: { one: "pedido", female: false }, accepting: true, resume: null, toggling: false, onToggle() {}, sound: true, blocked: false, onSound() {}, notify: "on", helping: false, testing: false, onNotify() {}, printer: { href: "/painel/impressora", label: "Impressora: imprime sozinha", bad: false }, offline: false, ...over } as Parameters<typeof OrderBar>[0]));
  const alerts = (html: string) => html.split("bg-amber-soft").length - 1;
  it("tudo certo: nenhum ícone chama atenção, e todos dizem o que são", () => {
    const html = bar();
    expect(alerts(html)).toBe(0);
    expect(names(html)).toEqual(["Situação e avisos", "Recebendo pedidos. Pausar", "Som ligado. Desligar", "Avisos ligados. Mandar um teste", "Impressora: imprime sozinha"]);
    expect(plain(html)).not.toMatch(/Atualiza sozinho|Conectar|Som ligado/);
  });
  it("loja fora do ar não diz que está recebendo; na confeitaria, são encomendas", () => {
    expect(names(bar({ live: false }))).toEqual(["Situação e avisos", "Som ligado. Desligar", "Avisos ligados. Mandar um teste", "Impressora: imprime sozinha"]);
    const sweets = { one: "encomenda", female: true };
    expect(names(bar({ words: sweets }))).toContain("Recebendo encomendas. Pausar");
    expect(names(bar({ words: sweets, accepting: false }))).toContain("Encomendas pausadas. Retomar");
  });
  it("só o que precisa de conserto ganha destaque", () => {
    expect(alerts(bar({ blocked: true }))).toBe(1);
    // desligado de propósito não é problema
    expect(alerts(bar({ sound: false, blocked: true }))).toBe(0);
    for (const notify of ["ask", "denied", "ios"]) expect(alerts(bar({ notify }))).toBe(1);
    expect(alerts(bar({ printer: { href: "/x", label: "Impressora com problema: ver", bad: true } }))).toBe(1);
    expect(names(bar({ notify: "hidden", printer: null }))).toHaveLength(3);
  });
  it("pausada diz até quando, e o toque retoma; sem conexão aparece", () => {
    const html = bar({ accepting: false, resume: "volta às 14:40", offline: true });
    expect(names(html)).toContain("Pedidos pausados, volta às 14:40. Retomar");
    expect(plain(html)).toContain("Pausado, volta às 14:40");
    expect(plain(html)).toContain("Sem conexão");
  });
});

describe("quadro", () => {
  it("vazio: uma frase só, sem abas nem colunas vazias", () => {
    const html = board([], serves);
    expect(plain(html)).toContain("Nenhum agendamento novo");
    expect(html).not.toContain('role="tablist"');
    expect(plain(html)).not.toMatch(/Confirmados|Atendendo|pronto|preparo/i);
  });
  it("sem nada novo, abre no que já foi aceito", () => {
    const html = board([order({ status: "ACCEPTED", preferredSlot: "2026-12-28|15:00", slotMinutes: 60 })], serves);
    expect(html).toMatch(/aria-selected="true"[^>]*>Confirmados/);
    expect(plain(html)).not.toContain("Atendendo");
  });
  it("impressora some para quem não usa papel e continua para quem usa", () => {
    expect(names(board([], serves))).not.toContain("Conectar impressora");
    expect(names(board([]))).toContain("Conectar impressora");
    // página da equipe, sem as palavras da loja
    expect(names(board([], { service: true, team: "x" }))).toContain("Conectar impressora");
  });
});

describe("cartão", () => {
  it("novo de agenda: quem, para quando e um botão; nada de tempo de preparo nem 'A combinar'", () => {
    const text = plain(board([order({ preferredSlot: "2026-12-28|AFTERNOON" })], serves));
    for (const t of ["Ana Souza", "Prefere hoje, à tarde", "Aceitar agendamento", "#0007"]) expect(text).toContain(t);
    expect(text).not.toMatch(/15 min|A combinar|Combinar|Marcado/);
  });
  it("loja: o tempo ao lado do botão e a conversa com o cliente a um toque", () => {
    const html = board([order()]);
    expect(plain(html)).toContain("Pronto em|15 min|30 min|45 min|60 min|");
    expect(html).toMatch(/href="https:\/\/wa\.me\/5518999990000[^"]*"[^>]*aria-label="WhatsApp de Ana"/);
  });
  it("marcado para outro dia: sem botão de concluir, só a conversa", () => {
    const text = plain(board([order({ status: "ACCEPTED", preferredSlot: "2026-12-30|10:00", slotMinutes: 60 })], serves));
    expect(text).toContain("Quarta, 30/12, às 10:00");
    expect(text).toContain("Falar com Ana");
    expect(text).not.toContain("Concluir");
  });
});

describe("pedido aberto", () => {
  const dialog = (o: BoardOrder, more: object = {}) =>
    renderToStaticMarkup(createElement(OrderDialog, { o, now: NOW, onClose() {}, onAdvance: async () => true, onCancel: async () => true, onPixPaid: async () => true, onFinish: async () => true, slug: "x", storeName: "X", storeCity: "Cidade", printHref: "/imprimir", ...more }));
  it("serviço: conclui direto, avisa que é a vez e não fala em pronto", () => {
    const text = plain(dialog(order({ status: "ACCEPTED", preferredSlot: "2026-12-28|11:30", slotMinutes: 60 }), { ...serves, paper: false }));
    for (const t of ["Confirmado", "Concluir", "Avisar que é a vez"]) expect(text).toContain(t);
    expect(text).not.toMatch(/pront|preparo|Imprimir/i);
    expect(plain(dialog(order({ status: "READY" }), serves))).toContain("Atendendo");
  });
  it("loja: quem já levou pula o 'pronto'; com entregador ou peso a conferir, não", () => {
    const skip = "O cliente já levou: concluir";
    expect(plain(dialog(order({ status: "ACCEPTED", mode: "PICKUP" })))).toContain(skip);
    const weighed = [{ productId: "b", name: "Bolo", qty: 1, unitPrice: 1, note: "", options: [], measure: { unit: "kg", asked: 2000, amount: 2000, rate: 100, weigh: true } }];
    for (const over of [{ status: "NEW" }, { status: "ACCEPTED", courierId: "c", courier: { name: "Rui" } }, { status: "ACCEPTED", items: weighed }]) expect(plain(dialog(order(over)))).not.toContain(skip);
  });
});
