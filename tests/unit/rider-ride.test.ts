/** Navegando: ordem das paradas, o botão da etapa e o cartão de baixo. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RiderBoard } from "@/lib/courier/app-deliveries";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("@/app/motoboy/offer-actions", () => ({ acceptDeliveryAction: null, refuseDeliveryAction: null }));
vi.mock("@/app/motoboy/pay-actions", () => ({ changeDoorPaymentAction: null }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
vi.mock("@/components/motoboy-app/track-controls", () => ({ TrackControls: () => null }));
vi.mock("@/app/equipe/actions", () => ({ advanceDeliveryAction: null, askStoreAction: null }));
const { flatten, moveStop, nearOrder, numbersOf, pinsOf, placeOf, stepOf, stopsOf } = await import("@/components/motoboy-app/deliveries/board");
const { RideFoot, RideHead } = await import("@/components/motoboy-app/deliveries/ride-card");
const { aimed } = await import("@/components/motoboy-app/deliveries/board");
const { legsText } = await import("@/components/motoboy-app/deliveries/route-words");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());

const A = { lat: -21.72, lng: -50.72 }, B = { lat: -21.73, lng: -50.71 };
type Shop = RiderBoard["stores"][number];
type Row = Shop["open"][number];
const d = (id: string, status: "ACCEPTED" | "READY", more: object = {}) => ({ id, number: id.length, status, address: `Rua ${id}, 2, Centro`, handoff: { triesLeft: 5, asked: null }, ask: { accepted: true, cents: null, from: false, store: A, door: B, km: 2 }, ...more }) as unknown as Row;
const board = (...open: Row[]) => ({ stores: [{ store: { slug: "a", name: "Loja a", address: "Rua das Flores, 10", point: A }, open, done: [] }], days: [], center: B }) as unknown as RiderBoard;
const three = board(d("x", "ACCEPTED"), d("yy", "READY"), d("zzz", "READY"));
const ids = (b: RiderBoard, order: string[] = []) => flatten(b, order).map((x) => x.d.id);

describe("ordem das paradas", () => {
  it("sem escolha, a caminho primeiro; a escolha da pessoa vale por cima, e o que ela não ordenou vem depois", () => {
    expect(ids(three)).toEqual(["yy", "zzz", "x"]);
    expect(ids(three, ["x", "zzz", "yy"])).toEqual(["x", "zzz", "yy"]);
    expect(ids(three, ["zzz", "sumiu"])).toEqual(["zzz", "yy", "x"]);
  });
  it("mover troca com a vizinha; na ponta, fica igual", () => {
    expect(moveStop(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveStop(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveStop(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveStop(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
  it("o número é a posição na lista; com uma entrega só, não há número", () => {
    expect([...numbersOf(three, [])]).toEqual([["yy", 1], ["zzz", 2], ["x", 3]]);
    expect(numbersOf(board(d("x", "READY")), []).size).toBe(0);
  });
  it("por proximidade: a caminho primeiro, cada parada a mais perto da anterior; sem o ponto de algum endereço, não sugere", () => {
    const at = (id: string, lat: number, status: "ACCEPTED" | "READY" = "READY") => d(id, status, { ask: { accepted: true, cents: null, from: false, store: A, door: { lat, lng: A.lng }, km: 1 } });
    const b = board(at("longe", -21.76), at("buscar", -21.721, "ACCEPTED"), at("perto", -21.73), at("meio", -21.74));
    expect(nearOrder(b, [], A)).toEqual(["perto", "meio", "longe", "buscar"]);
    // do outro lado, a ordem é outra
    expect(nearOrder(b, [], { lat: -21.77, lng: A.lng })).toEqual(["longe", "meio", "perto", "buscar"]);
    // já está assim, ou há uma entrega só
    expect(nearOrder(b, ["perto", "meio", "longe", "buscar"], A)).toBeNull();
    expect(nearOrder(board(at("x", -21.73)), [], A)).toBeNull();
    expect(nearOrder(board(at("x", -21.73), d("y", "READY", { ask: null })), [], A)).toBeNull();
  });
  it("no mapa, navegando: o destino de agora marcado e as outras casas com o mesmo número da lista", () => {
    const [yy] = flatten(three);
    const stops = stopsOf(three, [], { ...yy, offer: false });
    expect(stops.filter((s) => s.current).map((s) => [s.id, s.kind, s.n])).toEqual([["yy", "door", 1]]);
    expect(stops.filter((s) => !s.current).map((s) => [s.id, s.n])).toEqual([["zzz", 2], ["x", 3]]);
    const x = flatten(three)[2];
    // ainda vai buscar: o destino é a loja
    expect(stopsOf(three, [], { ...x, offer: false }).filter((s) => s.current)).toMatchObject([{ kind: "store", label: "Loja a" }]);
  });
});

describe("pontos do mapa na lista", () => {
  it("a loja com o nome dela; as casas com o número da lista", () => {
    const pins = pinsOf(three, "zzz", ["x", "zzz", "yy"]);
    expect(pins.map((p) => [p.kind, p.label, p.n])).toEqual([["store", "Loja a", undefined], ["door", "Entrega", 2]]);
    expect(pinsOf(three, null, ["x"]).filter((p) => p.kind === "door").map((p) => [p.id, p.n])).toEqual([["x", 1], ["yy", 2], ["zzz", 3]]);
  });
});

describe("a ponta da rota", () => {
  const C = { lat: -21.74, lng: -50.7 };
  const x = flatten(three)[2];
  const stops = stopsOf(three, [], { ...x, offer: false });
  it("o destino vai para a ponta da linha só quando a linha é a dele", () => {
    expect(aimed(stops, C, "store:me").find((s) => s.current)).toMatchObject({ kind: "store", ...C });
    // sem posição, a linha é da loja até a casa: a loja não pode aparecer na casa do cliente
    const still = aimed(stops, C, "door:shop");
    expect(still.find((s) => s.current)).toMatchObject({ kind: "store", ...A });
    expect(still.find((s) => s.id === "x")).toMatchObject({ kind: "door", ...C });
    expect(aimed(stops, null, "door:shop")).toEqual(stops);
  });
});

describe("os dois trechos do pedido novo", () => {
  it("com a posição ligada, os km de cada um; sem ela, só o da entrega", () => {
    expect(legsText(1100, 2300)).toEqual([["1,1 km", "até a loja"], ["2,3 km", "da loja até o cliente"]]);
    expect(legsText(null, 2300)).toBeNull();
    expect(legsText(1100, null)).toBeNull();
  });
});

describe("botão da etapa", () => {
  it("chegar é só na tela; sair, digitar o código e concluir são as etapas de sempre", () => {
    expect(stepOf(d("x", "ACCEPTED"), false)).toEqual({ does: "arrive", label: "Cheguei na loja" });
    expect(stepOf(d("x", "ACCEPTED"), true)).toEqual({ does: "advance", label: "Saí para entregar" });
    expect(stepOf(d("x", "READY"), false)).toEqual({ does: "code", label: "Digitar o código" });
    expect(stepOf(d("x", "READY", { handoff: null }), false)).toEqual({ does: "advance", label: "Marcar como entregue" });
  });
  it("acabaram as tentativas: leva para o pedido de confirmação, sem falar em digitar", () => {
    expect(stepOf(d("x", "READY", { handoff: { triesLeft: 0, asked: null } }), false)).toEqual({ does: "code", label: "Pedir para a loja confirmar" });
    expect(stepOf(d("x", "READY", { handoff: { triesLeft: 0, asked: "NO_CODE" } }), false)).toEqual({ does: "code", label: "Esperando a loja confirmar" });
  });
});

describe("cartão de baixo", () => {
  const row = flatten(three)[0];
  const head = (more: object = {}) => renderToStaticMarkup(createElement(RideHead, { place: placeOf(row), meters: 1240, n: 1, of: 3, open: false, controls: "detalhes", onToggle() {}, onList() {}, ...more }));
  const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  it("distância que falta e para onde vai; abre com um botão que diz se está aberto", () => {
    expect(text(head())).toContain("1,2 km");
    expect(text(head())).toContain("Rua yy, 2");
    expect(text(head())).toContain("Parada 1 de 3");
    expect(head()).toMatch(/aria-expanded="false"[^>]*aria-controls="detalhes"|aria-controls="detalhes"[^>]*aria-expanded="false"/);
    expect(head({ open: true })).toContain('aria-expanded="true"');
    expect(head()).toContain('aria-label="Voltar para a lista"');
  });
  it("sem posição ou sem rota: só o destino, nunca um zero", () => {
    const out = text(head({ meters: null, n: undefined, of: 1 }));
    expect(out).toContain("Rua yy, 2");
    expect(out).not.toMatch(/\d+ ?k?m\b|Parada/);
  });
  it("buscando, o destino é a loja", () => expect(placeOf(flatten(three)[2])).toEqual({ kind: "store", title: "Loja a" }));
  it("nada de tempo, prazo ou velocidade", () => expect(text(head()) + text(renderToStaticMarkup(createElement(RideFoot, { step: stepOf(row.d, false), busy: false, onStep() {} })))).not.toMatch(/\bmin\b|minuto|chegada prevista|prazo|km\/h/i));
});

describe("cartão da entrega dentro da navegação", () => {
  it("sem o botão da etapa, que já está fixo embaixo; endereço, contato, código e pagamento continuam", async () => {
    const { DeliveryCard } = await import("@/components/equipe/delivery-list");
    const full = { customerName: "Ana Lima", customerPhone: "18900000001", neighborhood: "Centro", reference: "", payment: "CASH", changeFor: null, total: 3000, paid: false, openPrice: false, pays: ["PIX", "CASH"], items: [], itemCount: 0, track: null };
    const card = (status: "ACCEPTED" | "READY", bare: boolean) => renderToStaticMarkup(createElement(DeliveryCard, { d: d("casa", status, full), storeCity: "Rinópolis - SP", bare, onChanged: async () => undefined }));
    expect(card("ACCEPTED", false)).toContain("Saí para entregar");
    expect(card("ACCEPTED", true)).not.toContain("Saí para entregar");
    const going = card("READY", true);
    for (const t of ["Código do cliente", "Marcar como entregue", "Cliente sem o código?", "Cliente vai pagar de outro jeito", "Abrir rota no Maps", "tel:18900000001", "https://waze.com/ul?q="]) expect(going, t).toContain(t);
  });
});
