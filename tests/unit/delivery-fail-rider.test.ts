/** "Não consegui entregar" na tela de quem entrega: o botão, a janela, os três estados e o aviso da resposta. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RiderBoard } from "@/lib/courier/app-deliveries";
import type { Delivery } from "@/lib/staff";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/equipe/actions", () => ({ advanceDeliveryAction: null, askStoreAction: null }));
vi.mock("@/app/motoboy/offer-actions", () => ({ acceptDeliveryAction: null, refuseDeliveryAction: null }));
vi.mock("@/app/motoboy/pay-actions", () => ({ changeDoorPaymentAction: null }));
vi.mock("@/app/motoboy/fail-actions", () => ({ reportFailAction: null }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
vi.mock("@/components/motoboy-app/track-controls", () => ({ TrackControls: () => createElement("p", null, "posição") }));
const { DeliveryCard, DeliveryList } = await import("@/components/equipe/delivery-list");
const { FailWindow } = await import("@/components/equipe/fail-window");
const { draftFor, failNews, noteProblem } = await import("@/components/equipe/fail-state");
const { focusOf, flatten, numbersOf, pinsOf, placeOf, stepOf, stopsOf, summary } = await import("@/components/motoboy-app/deliveries/board");
const { RideFoot, RideHead } = await import("@/components/motoboy-app/deliveries/ride-card");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const A = { lat: -21.72, lng: -50.72 }, B = { lat: -21.73, lng: -50.71 };
const store = { name: "Loja Azul", logoUrl: null, brandColor: null, address: "Rua A, 10", neighborhood: "Centro" };
const d = (more: object = {}) =>
  ({
    id: "p1", number: 12, status: "READY", customerName: "Ana Lima", customerPhone: "18900000001", address: "Rua B, 2", neighborhood: "Centro", reference: "", payment: "CASH", changeFor: null, total: 3000, paid: false, openPrice: false, pays: ["PIX", "CASH"],
    preferredSlot: null, slotMinutes: null, tz: "America/Sao_Paulo", itemCount: 1, items: [{ qty: 1, name: "Pizza" }], handoff: { triesLeft: 5, asked: null }, track: { arriving: false, sharing: false }, fail: null, ask: { accepted: true, cents: null, from: false, store: A, door: B, km: 2 }, ...more,
  }) as unknown as Delivery;
const fail = (state: string, reason = "NO_ANSWER") => ({ fail: { state, reason }, ...(state === "RETURN" ? { track: null } : {}) });
const card = (more: object = {}, props: object = {}) => renderToStaticMarkup(createElement(DeliveryCard, { d: d(more), storeCity: "Rinópolis - SP", store, storePhone: "18990000000", onChanged: async () => undefined, ...props }));
const BTN = "Não consegui entregar";

describe("o botão no cartão", () => {
  it("só a caminho, depois do código, e também sem código e dentro da navegação", () => {
    const html = card();
    expect(html.indexOf(BTN)).toBeGreaterThan(html.indexOf("Cliente sem o código?"));
    expect(card({ status: "ACCEPTED", track: null })).not.toContain(BTN);
    expect(card({ handoff: null }).indexOf(BTN)).toBeGreaterThan(card({ handoff: null }).indexOf("Marcar como entregue"));
    expect(card({}, { bare: true })).toContain(BTN);
    expect(card({ handoff: null }, { bare: true })).toContain(BTN);
  });
});

describe("esperando a loja", () => {
  it("diz o motivo, como falar com a loja e como mudar; o código e o pagamento continuam", () => {
    const html = card(fail("WAITING", "ADDRESS"));
    const t = text(html);
    for (const s of ["Esperando a loja responder", "Não achei o endereço", "Mudar o motivo", "Se o cliente aparecer, digite o código", "Código do cliente", "Marcar como entregue", "posição"]) expect(t, s).toContain(s);
    expect(html).toContain("tel:18990000000");
    expect(html).toContain("wa.me/5518990000000");
    expect(t).not.toContain(BTN);
  });
  it("sem código, ou sem tentativas, não manda digitar", () => {
    expect(text(card({ ...fail("WAITING"), handoff: null }))).not.toContain("digite o código");
    expect(text(card({ ...fail("WAITING"), handoff: { triesLeft: 0, asked: null } }))).not.toContain("digite o código");
  });
});

describe("a loja respondeu", () => {
  it("tentar de novo: faixa curta, entrega normal, e o botão volta", () => {
    const t = text(card(fail("RETRY")));
    for (const s of ["A loja pediu para tentar de novo", BTN, "Código do cliente", "Entregar em"]) expect(t, s).toContain(s);
    expect(t).not.toContain("Esperando a loja");
  });
  it("voltar: o destino é a loja; some o que é da entrega; quem encerra é a loja", () => {
    for (const handoff of [{ triesLeft: 5, asked: null }, null]) {
      const html = card({ ...fail("RETURN"), handoff });
      const t = text(html);
      for (const s of ["Volte com o pedido para a loja", "A loja marca quando receber o pedido", "Loja Azul", "Rota até a loja"]) expect(t, s).toContain(s);
      for (const s of ["Código do cliente", "Marcar como entregue", "Saí para entregar", "pagar de outro jeito", "Cobrar", BTN, "Entregar em", "Entregue", "posição"]) expect(t, s).not.toContain(s);
      expect(html).toMatch(/destination=Rua%20A%2C%2010/);
      expect(html).not.toMatch(/destination=Rua%20B/);
      expect(text(html.match(/<li[^>]*aria-current="step"[\s\S]*?<\/li>/)![0])).toContain("Voltar à loja");
    }
  });
  it("na tela da equipe também", () => {
    const html = renderToStaticMarkup(createElement(DeliveryList, { slug: "x", open: [d(fail("RETURN"))], done: [], storeCity: "Rinópolis - SP", storePhone: "18990000000", pushKey: null, store }));
    expect(text(html)).toContain("Volte com o pedido para a loja");
  });
});

describe("a janela", () => {
  const win = (draft: object | null, change = false) => renderToStaticMarkup(createElement(FailWindow, { d: d(), change, draft: { reason: null, note: "", sent: false, ...draft }, onDraft() {}, onSent: async () => undefined, onClose() {} }));
  it("os quatro motivos, e nada para mandar antes de escolher", () => {
    const html = win(null);
    for (const s of ["O cliente não atende", "Não achei o endereço", "O cliente não quis receber", "Outro motivo"]) expect(text(html)).toContain(s);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(html).not.toContain("tel:");
  });
  it("não atende: lembra de ligar e do WhatsApp, sem travar o envio", () => {
    const html = win({ reason: "NO_ANSWER" });
    expect(html).toContain("tel:18900000001");
    expect(html).toContain("wa.me/5518900000001");
    expect(html).not.toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(win({ reason: "ADDRESS" })).toContain("tel:18900000001");
    expect(win({ reason: "REFUSED" })).not.toContain("tel:");
  });
  it("o recado tem limite e diz que só a loja lê; o que foi escrito volta", () => {
    const html = win({ reason: "OTHER", note: "Rua fechada" });
    expect(html).toMatch(/maxLength="140"/i);
    expect(html).toContain("Rua fechada");
    expect(text(html)).toContain("Só a loja lê");
    expect(text(win({ reason: "REFUSED" }))).toContain("opcional");
    expect(text(html)).not.toContain("opcional");
  });
  it("outro motivo pede um recado, com a mesma regra do servidor", () => {
    expect(noteProblem("OTHER", " a ")).toBe("Conte o que aconteceu.");
    expect(noteProblem("OTHER", "Rua fechada")).toBeNull();
    expect(noteProblem("REFUSED", "")).toBeNull();
  });
});

describe("o que a janela já traz ao abrir", () => {
  const typed = { reason: "OTHER", note: "Rua fechada", sent: false } as const;
  it("o que não foi enviado volta; depois da resposta, começa do zero", () => {
    expect(draftFor(null, null)).toEqual({ reason: null, note: "", sent: false });
    expect(draftFor(typed, null)).toEqual(typed);
    expect(draftFor({ ...typed, sent: true }, { reason: "OTHER", note: null, state: "RETRY" })).toEqual({ reason: null, note: "", sent: false });
  });
  it("mudando o motivo, vem o de agora", () => {
    expect(draftFor(null, { reason: "ADDRESS", note: "portão azul", state: "WAITING" })).toMatchObject({ reason: "ADDRESS", note: "portão azul" });
    expect(draftFor({ ...typed, sent: true }, { reason: "OTHER", note: null, state: "WAITING" })).toMatchObject({ reason: "OTHER", note: "Rua fechada" });
  });
});

describe("a resposta chega sozinha", () => {
  const was = (f: object | null) => new Map([["p1", { state: (f as { state: "WAITING" } | null)?.state ?? null, number: 12 }]]);
  it("avisa só na mudança", () => {
    expect(failNews(null, [d(fail("RETURN"))], [])).toEqual([]);
    expect(failNews(was(fail("WAITING").fail), [d(fail("WAITING"))], [])).toEqual([]);
    expect(failNews(was(fail("RETRY").fail), [d(fail("RETRY"))], [])).toEqual([]);
    expect(failNews(was(fail("WAITING").fail), [d(fail("RETRY"))], [])).toEqual(["Pedido #0012: a loja pediu para tentar de novo."]);
    expect(failNews(was(fail("RETRY").fail), [d(fail("RETURN"))], [])).toEqual(["Pedido #0012: volte com ele para a loja."]);
    // o próprio relato não vira aviso
    expect(failNews(was(null), [d(fail("WAITING"))], [])).toEqual([]);
  });
  it("saiu da lista: a loja ficou com ele; entregue, não diz nada", () => {
    expect(failNews(was(fail("RETURN").fail), [], [])).toEqual(["Pedido #0012: agora é com a loja. Ele saiu da sua lista."]);
    expect(failNews(was(fail("WAITING").fail), [], ["p1"])).toEqual([]);
    expect(failNews(was(null), [], [])).toEqual([]);
  });
});

describe("lista, navegação e mapa", () => {
  const board = (...open: Delivery[]) => ({ stores: [{ store: { slug: "a", name: "Loja a", address: "Rua das Flores, 10", point: A }, open, done: [] }], days: [], center: B }) as unknown as RiderBoard;
  const back = d({ id: "volta", ...fail("RETURN") });
  const go = d({ id: "vai", number: 13 });
  const b = board(back, go);
  it("voltando: o destino é a loja e não há etapa para tocar", () => {
    expect(placeOf(flatten(b)[0])).toEqual({ kind: "store", title: "Loja a" });
    for (const handoff of [null, { triesLeft: 5, asked: null }]) expect(stepOf(d({ ...fail("RETURN"), handoff }), true)).toBeNull();
    expect(stepOf(d(fail("WAITING")), false)).toMatchObject({ does: "code" });
    expect(stepOf(d({ ...fail("RETRY"), handoff: null }), false)).toMatchObject({ does: "advance" });
  });
  it("o resumo separa quem volta", () => {
    expect(summary(b)).toBe("1 a caminho, 1 voltando");
    expect(summary(board(back))).toBe("1 voltando");
  });
  it("continua sendo uma parada, no lugar em que estava", () => {
    expect([...numbersOf(b, [])]).toEqual([["volta", 1], ["vai", 2]]);
    expect(focusOf(b, "volta", [], true)?.d.id).toBe("volta");
  });
  it("no mapa, a loja no lugar da casa do cliente", () => {
    const stops = stopsOf(b, [], { ...flatten(b)[0], offer: false });
    expect(stops.filter((s) => s.current)).toMatchObject([{ kind: "store", ...A }]);
    expect(stops.map((s) => s.id)).toEqual(["loja-a", "vai"]);
    expect(stopsOf(b, [], { ...flatten(b)[1], offer: false }).map((s) => s.id)).toEqual(["vai"]);
    expect(pinsOf(b, "volta").map((p) => p.kind)).toEqual(["store"]);
    expect(pinsOf(b).map((p) => p.id)).toEqual(["loja-a", "vai"]);
  });
  it("o cartão de baixo conta o que está acontecendo", () => {
    const head = (x: Delivery) => text(renderToStaticMarkup(createElement(RideHead, { d: x, place: placeOf({ d: x, store: b.stores[0].store }), meters: 900, n: 1, of: 2, open: false, controls: "x", onToggle() {}, onList() {} })));
    expect(head(back)).toMatch(/900 m.*Loja a.*Voltar com o pedido/);
    expect(head(d(fail("WAITING")))).toContain("Esperando a loja responder");
    expect(head(go)).toContain("Parada 1 de 2");
    const foot = renderToStaticMarkup(createElement(RideFoot, { step: null, busy: false, onStep() {} }));
    expect(foot).not.toContain("<button");
    expect(text(foot)).toContain("A loja marca quando receber o pedido");
  });
});
