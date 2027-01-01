/** "Não consegui entregar" na tela da loja (quadro e pedido aberto) e na do cliente. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, cancelMyOrder: null, unwatchMyOrder: null, watchMyOrder: null }));
const { OrderTracker } = await import("@/components/site/order-tracker");
const { OrderDialog, failCancelReasons, failWaits } = await import("@/components/painel/order-dialog");
const { OrderBoard, asksBeforeDone, failPatch, newFails } = await import("@/components/painel/order-board");
const { waitingToPrint } = await import("@/lib/printer/auto");
const { cancelReasons } = await import("@/lib/order-details");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
const plain = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const TZ = "America/Sao_Paulo";

describe("loja", () => {
  type Props = Parameters<typeof OrderDialog>[0];
  type O = Props["o"];
  const h = { waiting: true, asked: null, leftWith: null, via: null, by: null };
  const fail = (more: object = {}) => ({ reason: "NO_ANSWER", note: null, state: "WAITING", tries: 1, ...more });
  const order = (more: object = {}) =>
    ({
      id: "p1", number: 12, status: "READY", mode: "DELIVERY", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2, Centro", reference: null, items: [], createdAt: "2027-01-08T21:00:00.000Z", acceptedAt: "2027-01-08T21:01:00.000Z", readyAt: "2027-01-08T21:05:00.000Z", tz: TZ,
      preferredSlot: null, etaMinutes: null, subtotal: 3000, discount: 0, total: 3000, payment: "CASH", courierId: "a", courier: { name: "João" }, handoff: h, fail: fail(), ...more,
    }) as unknown as O;
  const back = (more: object = {}) => order({ status: "ACCEPTED", readyAt: null, courierId: null, courier: null, handoff: { ...h, waiting: false }, fail: fail({ state: "BACK" }), ...more });
  const noop = async () => true;
  const people = { couriers: [{ id: "b", name: "Rosa" }], onCourier: async () => undefined };
  const NOW = Date.parse("2027-01-08T22:10:00.000Z");
  const html = (o: O, more: Partial<Props> = {}) =>
    renderToStaticMarkup(createElement(OrderDialog, { o, now: NOW, storeCity: "Rinópolis", onClose: () => undefined, onAdvance: noop, onCancel: noop, onPixPaid: noop, onFail: async () => undefined, slug: "x", storeName: "X", printHref: "/x", ...people, ...more }));
  const text = (o: O, more: Partial<Props> = {}) => plain(html(o, more));
  const boardHtml = (orders: O[], couriers = people.couriers) =>
    renderToStaticMarkup(
      createElement(OrderBoard, { couriers, initial: orders, quotes: { newQuotes: 0, newestQuote: null, quotesVersion: "" } as never, enrollments: { newQuotes: 0, newestQuote: null, quotesVersion: "" } as never, acceptingOrders: true, tz: TZ, slug: "x", storeName: "X", storeOpen: true, pushKey: null, renderedAt: NOW }),
    );
  const board = (...orders: O[]) => plain(boardHtml(orders));

  it("esperando a resposta: o motivo e as duas respostas, no cartão e no pedido aberto", () => {
    const o = order({ fail: fail({ tries: 2, note: "portão fechado" }) });
    for (const t of [board(o), text(o)]) {
      expect(t).toContain("João não conseguiu entregar: o cliente não atende (2ª vez). “portão fechado”");
      expect(t).toContain("Tentar de novo");
      expect(t).toContain("Pedir para voltar");
      expect(t).toContain("Marcar como entregue");
    }
    // no pedido aberto, falar com o cliente e "já voltou" ficam à mão, junto da faixa
    const top = html(o).split("Cliente")[0];
    expect(top).toContain("tel:18900000001");
    expect(top).toContain("wa.me");
    expect(plain(top)).toContain("O pedido já voltou");
  });

  it("chama a loja só quando ela tem algo a decidir", () => {
    expect(failWaits(order())).toBe(true);
    expect(failWaits(back())).toBe(true);
    for (const o of [order({ fail: null }), order({ fail: undefined }), order({ fail: fail({ state: "RETRY" }) }), order({ fail: fail({ state: "RETURN" }) }), back({ courierId: "b", courier: { name: "Rosa" } }), order({ status: "COMPLETED" }), order({ status: "CANCELLED" })]) expect(failWaits(o)).toBe(false);
  });

  it("tentando de novo: uma linha discreta, e o resto como sempre", () => {
    const o = order({ fail: fail({ state: "RETRY" }) });
    for (const t of [board(o), text(o)]) {
      expect(t).toContain("Tentando de novo");
      expect(t).not.toContain("não conseguiu entregar");
      expect(t).not.toContain("Pedir para voltar");
      expect(t).toContain("Marcar como entregue");
    }
  });

  it("voltando: o botão principal é receber de volta, e dá para mudar de ideia", () => {
    const o = order({ fail: fail({ state: "RETURN" }) });
    for (const t of [board(o), text(o)]) {
      expect(t).toContain("Voltando para a loja");
      expect(t).toContain("Recebi de volta");
      expect(t).toContain("Tentar de novo");
      expect(t).not.toContain("Pedir para voltar");
    }
    expect(board(o)).not.toContain("Marcar como entregue");
    expect(html(o).split("<footer")[1]).toContain("Recebi de volta");
    expect(html(o).split("<footer")[1]).not.toContain("Marcar como entregue");
  });

  it("voltou: escolher quem leva ou cancelar; com outra pessoa escolhida, segue como sempre", () => {
    for (const t of [board(back()), text(back())]) {
      expect(t).toContain("O pedido voltou para a loja");
      expect(t).toContain("Escolher quem leva");
      expect(t).toContain("Cancelar pedido");
      expect(t).not.toContain("não conseguiu entregar");
    }
    const chosen = back({ courierId: "b", courier: { name: "Rosa" }, offer: { waiting: true, refusedBy: null } });
    expect(board(chosen)).not.toContain("O pedido voltou para a loja");
    expect(board(chosen)).toContain("Esperando Rosa aceitar");
    // a nova pessoa não pode: uma faixa só
    const refused = board(back({ offer: { waiting: false, refusedBy: "Rosa" } }));
    expect(refused).toContain("Rosa não pode levar este pedido");
    expect(refused).not.toContain("O pedido voltou para a loja");
    // loja sem ninguém para escolher
    const alone = plain(boardHtml([back()], []));
    expect(alone).not.toContain("Escolher quem leva");
    expect(alone).toContain("Cancelar pedido");
  });

  it("voltou: a previsão do primeiro aceite não vira atraso nem 'hora de preparar'", () => {
    const eta = { etaMinutes: 30 };
    expect(board(back({ ...eta, fail: null }))).toMatch(/passou das \d\d:\d\d/);
    expect(board(back(eta))).not.toMatch(/passou das|até \d/);
    expect(boardHtml([back({ ...eta, fail: null })])).toContain("font-semibold text-coral");
    expect(boardHtml([back(eta)])).not.toContain("font-semibold text-coral\"><svg");
    expect(board(back({ preferredSlot: "2027-01-08|19:00" }))).not.toMatch(/Hora de preparar|Passou da hora|45 min antes/);
  });

  it("quem não conseguiu entregar não aparece como 'está chegando'", () => {
    const track = { arrivingAt: "2027-01-08T21:09:00.000Z", spot: null };
    expect(board(order({ track, fail: null }))).toContain("João está chegando");
    for (const state of ["WAITING", "RETRY", "RETURN"]) expect(board(order({ track, fail: fail({ state }) }))).not.toContain("está chegando");
  });

  it("marcar como entregue pergunta antes, também em pedido sem código", () => {
    for (const state of ["WAITING", "RETURN"]) for (const handoff of [h, null]) expect(asksBeforeDone(order({ handoff, fail: fail({ state }) }))).toBe(true);
    expect(asksBeforeDone(order({ handoff: null, fail: fail({ state: "RETRY" }) }))).toBe(false);
    expect(asksBeforeDone(order({ fail: fail({ state: "RETRY" }) }))).toBe(true);
    expect(asksBeforeDone(back())).toBe(false);
  });

  it("a resposta muda a tela na hora", () => {
    const o = order({ track: { arrivingAt: null, spot: null } });
    expect(failPatch(o, "RETRY")).toEqual({ fail: fail({ state: "RETRY" }) });
    expect(failPatch(o, "RETURN")).toEqual({ fail: fail({ state: "RETURN" }), track: null });
    const b = { ...o, ...failPatch(o, "BACK") };
    expect(b).toMatchObject({ status: "ACCEPTED", readyAt: null, courierId: null, courier: null, track: null, offer: null, fail: { state: "BACK" } });
    expect(failWaits(b)).toBe(true);
  });

  it("toca uma vez por relato: o que já estava na tela e o motivo corrigido não tocam", () => {
    const rung = new Set<string>();
    expect(newFails([order()], rung)).toHaveLength(1);
    expect(newFails([order({ fail: fail({ note: "corrigido" }) })], rung)).toHaveLength(0);
    expect(newFails([order({ fail: fail({ state: "RETRY" }) }), back()], rung)).toHaveLength(0);
    expect(newFails([order({ fail: fail({ tries: 2 }) })], rung)).toHaveLength(1);
  });

  it("o que voltou não sai de novo na impressora", () => {
    const on = { on: true, since: "2027-01-08T20:00:00.000Z", awake: true };
    for (const when of ["new", "accepted"] as const) expect(waitingToPrint([back()], on, when, ["p1"], NOW)).toEqual([]);
  });

  it("motivo de cancelar: o que combina vem primeiro; sem relato, a lista de sempre", () => {
    for (const service of [false, true]) {
      expect(failCancelReasons(null, service)).toEqual(cancelReasons(service));
      const none = failCancelReasons("NO_ANSWER", service);
      expect(none[0]).toBe("Não conseguimos falar com o cliente");
      expect(none).toHaveLength(cancelReasons(service).length);
      for (const r of ["ADDRESS", "REFUSED", "OTHER"] as const) expect(failCancelReasons(r, service).slice(1)).toEqual(cancelReasons(service));
    }
  });
});

describe("cliente", () => {
  type Props = Parameters<typeof OrderTracker>[0];
  const at = "2026-12-17T20:03:00-03:00";
  const html = (snap: Partial<Props["initial"]>, store = {}) =>
    renderToStaticMarkup(
      createElement(OrderTracker, {
        token: "t", pushKey: null, renderedAt: Date.parse(at),
        initial: { status: "READY", etaMinutes: 30, tz: TZ, acceptedAt: at, readyAt: at, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, updatedAt: at, code: "042719", ...snap },
        order: {
          id: "p1", number: "#0007", createdAt: at, mode: "DELIVERY", items: [], subtotal: 1000, discount: 0, deliveryCharged: 0, total: 1000, couponCode: null, customerName: "Ana", address: "Rua B, 2", reference: "", payment: "CASH", changeFor: null,
          store: { href: null, name: "Loja", logoUrl: null, brandColor: "#123456", whatsapp: "18990000000", phone: "1835000000", address: "", openingHours: "", ...store },
        },
      } as Props),
    );
  const spot = { lat: -21.5, lng: -50.7, at };
  const waiting = (reason: "NO_ANSWER" | "ADDRESS" | null) => ({ fail: { state: "WAITING" as const, reason } });

  it("diz o que houve, antes do código e das etapas, com os botões de falar com a loja", () => {
    for (const [reason, says] of [["NO_ANSWER", "Quem entrega não conseguiu falar com você"], ["ADDRESS", "Quem entrega não achou o endereço"], [null, "A entrega não deu certo por enquanto"]] as const) {
      const page = html(waiting(reason));
      const top = page.split("Código de entrega")[0];
      expect(plain(top)).toContain(says);
      expect(top).toContain('role="status"');
      expect(top).toContain("wa.me");
      expect(top).toContain("tel:1835000000");
      // o código continua grande
      expect(plain(page)).toContain("|042|719|");
      expect(page).toContain("bg-ink p-4");
    }
    expect(plain(html(waiting(null)))).toContain("A loja vai resolver com você");
    expect(html({})).not.toMatch(/não deu certo|voltou|voltando/);
  });

  it("loja sem telefone nem WhatsApp: não manda ligar", () => {
    for (const f of [waiting("ADDRESS"), waiting("NO_ANSWER"), { fail: { state: "RETURN" as const, reason: null } }]) {
      const t = plain(html(f, { whatsapp: null, phone: null }));
      expect(t).toContain("A loja vai resolver com você");
      expect(t).not.toMatch(/[Ff]ale com a loja/);
    }
  });

  it("voltando: sem o código em destaque e sem mapa", () => {
    const page = html({ fail: { state: "RETURN", reason: null }, track: { arrivingAt: at, spot } });
    expect(plain(page)).toContain("O pedido está voltando para a loja");
    expect(plain(page)).toContain("Fale com a loja para combinar");
    expect(page).not.toContain("bg-ink p-4");
    expect(page).not.toMatch(/chegando|Ao vivo|Abrir no mapa/);
  });

  it("voltou: as etapas recuam sem a previsão antiga, e a hora de saída não aparece", () => {
    const t = plain(html({ status: "ACCEPTED", readyAt: null, fail: { state: "BACK", reason: null } }));
    expect(t).toContain("O pedido voltou para a loja");
    expect(t).not.toMatch(/Previsão|está preparando|Em preparo/);
    expect(t).toContain("|Saiu para entrega|Entregue|");
  });

  it("quem não conseguiu falar não está 'chegando'; terminado, o aviso some", () => {
    expect(html({ ...waiting("NO_ANSWER"), track: { arrivingAt: at, spot: null } })).not.toContain("está chegando");
    for (const end of [{ status: "COMPLETED", completedAt: at }, { status: "CANCELLED", cancelledAt: at }]) expect(html({ ...end, ...waiting("NO_ANSWER") })).not.toContain("não conseguiu falar");
  });
});
