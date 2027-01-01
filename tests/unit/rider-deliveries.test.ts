/** Tela de entregas do app do motoboy: ordem, resumo, vazio certo para cada caso e o pedido aberto pelo aviso. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RiderBoard } from "@/lib/courier/app-deliveries";

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {} }) }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), createPortal: (node: unknown) => node }));
vi.mock("@/app/equipe/actions", () => ({ advanceDeliveryAction: null, askStoreAction: null }));
vi.mock("@/app/painel/pedidos/actions", () => ({ savePushSubscription: null }));
vi.mock("@/app/motoboy/offer-actions", () => ({ acceptDeliveryAction: null, refuseDeliveryAction: null }));
vi.mock("@/app/(site)/motoboys/actions", () => ({ availableAction: null }));
vi.mock("@/components/motoboy-app/rider-map", () => ({ RiderMap: () => null }));
vi.mock("@/components/motoboy-app/shell/install", () => ({ InstallRider: () => null }));
vi.mock("@/components/motoboy-app/track-controls", () => ({ TrackControls: () => null }));
vi.mock("@/components/motoboy/day-card", () => ({ DayCard: ({ day }: { day: { id: string } }) => createElement("p", null, `dia ${day.id}`) }));
const { RiderDeliveries } = await import("@/components/motoboy-app/deliveries/rider-deliveries");
const { emptyOf, flatten, focusOf, offersOf, payText, pinsOf, summary } = await import("@/components/motoboy-app/deliveries/board");
const { readBoard } = await import("@/components/motoboy-app/deliveries/live");

beforeAll(() => void vi.stubGlobal("document", { body: {} }));
afterAll(() => vi.unstubAllGlobals());

type Shop = RiderBoard["stores"][number];
const A = { lat: -21.72, lng: -50.72 }, B = { lat: -21.73, lng: -50.71 };
const ask = (more: object = {}) => ({ accepted: false, cents: 700, from: false, store: A, door: B, km: 2.31, ...more });
const delivery = (id: string, n: number, status: "ACCEPTED" | "READY") =>
  ({
    id, number: n, status, customerName: "Ana Lima", customerPhone: "18900000001", address: `Rua ${id}, 2`, neighborhood: "Centro", reference: "", payment: "CASH", changeFor: null, total: 3000, paid: false, openPrice: false,
    preferredSlot: null, slotMinutes: null, tz: "America/Sao_Paulo", itemCount: 1, items: [{ qty: 1, name: "Pizza" }], handoff: { triesLeft: 5, asked: null }, track: status === "READY" ? { arriving: false, sharing: false } : null,
  }) as unknown as Shop["open"][number];
const shop = (slug: string, open: Shop["open"] = [], done: Shop["done"] = []): Shop => ({ store: { slug, name: `Loja ${slug}`, logoUrl: null, brandColor: "#123456", city: "Rinópolis", state: "SP", phone: "18990000000", address: "Rua das Flores, 10", neighborhood: "Centro", point: slug === "a" ? A : null }, open, done });
const day = (stage: string, slug: string | null = null) => ({ id: `d-${stage}`, stage, slug, tz: "America/Sao_Paulo", uf: "SP", dealId: "x", storeName: "Loja a", address: "", city: "Rinópolis", phone: null, point: A }) as unknown as RiderBoard["days"][number];
const board = (stores: Shop[], days: RiderBoard["days"] = []): RiderBoard => ({ stores, days, now: "2026-12-17T20:00:00.000Z", center: B, earnedCents: 9730, cashCents: 0, available: null, pause: null, trouble: null, bike: null });
const html = (b: RiderBoard, openId: string | null = null) => renderToStaticMarkup(createElement(RiderDeliveries, { board: b, ways: true, pushKey: null, openId }));
const two = board([shop("a", [delivery("a1", 1, "ACCEPTED"), delivery("a2", 2, "READY")]), shop("b", [delivery("b1", 3, "READY")])]);
const doneRow = (id: string, n: number, h: number) => ({ id, number: n, neighborhood: `Bairro ${id}`, completedAt: `2026-12-17T${h}:00:00.000Z`, tz: "America/Sao_Paulo" }) as unknown as Shop["done"][number];

describe("lista", () => {
  it("a caminho primeiro, de todas as lojas; depois as que estão no preparo", () => {
    expect(flatten(two).map((x) => x.d.id)).toEqual(["a2", "b1", "a1"]);
    const out = html(two);
    expect(out.indexOf("Rua a2")).toBeLessThan(out.indexOf("Rua b1"));
    expect(out.indexOf("Rua b1")).toBeLessThan(out.indexOf("Rua a1"));
  });
  it("resumo curto, sem contar o que é zero", () => {
    expect(summary(two)).toBe("2 a caminho, 1 na loja");
    expect(summary(board([shop("a", [delivery("a1", 1, "ACCEPTED")])]))).toBe("1 na loja");
    expect(summary(board([shop("a")]))).toBeNull();
    expect(html(two)).toContain("2 a caminho, 1 na loja");
  });
  it("cada cartão diz de qual loja é", () => {
    const cards = (html(two).match(/<article[\s\S]*?<\/article>/g) ?? []).map((c) => c.match(/Loja [ab]/)?.[0] ?? null);
    expect(cards).toEqual(["Loja a", "Loja b", "Loja a"]);
  });
  it("feitas nas últimas 24 horas: juntas, da mais nova, recolhidas", () => {
    const out = html(board([shop("a", [], [doneRow("x", 1, 15)]), shop("b", [], [doneRow("y", 2, 18)])]));
    expect(out).toMatch(/<details(?![^>]* open)[^>]*>[\s\S]*2 entregas feitas nas últimas 24 horas/);
    expect(out.indexOf("Bairro y")).toBeLessThan(out.indexOf("Bairro x"));
    expect(out).toContain("15:00");
  });
});

describe("sem entrega", () => {
  it("diz por quê: nada agora, falta a porta, ou nenhuma loja hoje", () => {
    expect(emptyOf(board([shop("a")]))).toBe("none");
    expect(emptyOf(board([], [day("ARRIVED")]))).toBe("door");
    expect(emptyOf(board([], [day("BOOKED")]))).toBe("door");
    expect(emptyOf(board([], [day("SETTLE")]))).toBe("away");
    expect(emptyOf(board([]))).toBe("away");
    expect(emptyOf(two)).toBeNull();
    const idle = html(board([shop("a")]));
    expect(idle).toContain("Quando a loja te passar um pedido, ele aparece aqui");
    expect(idle).not.toMatch(/procurando/i);
    expect(html(board([]))).toContain("Você não entrega para nenhuma loja hoje");
    expect(html(board([], [day("SETTLE")]))).not.toContain("nenhuma loja hoje");
    expect(html(board([], [day("ARRIVED")]))).toContain("Seu acesso às entregas começa depois que a loja confere você na porta");
    const away = html(board([]));
    expect(away).toContain("Você não entrega para nenhuma loja hoje");
    expect(away).toContain('href="/motoboy/trabalhos"');
  });
  it("o lembrete da moto só aparece sem pedido na mão", () => {
    const bike = "Troca de óleo: faltam 80 km";
    expect(html({ ...board([shop("a")]), bike })).toContain(bike);
    expect(html(board([shop("a")]))).not.toContain('href="/motoboy/moto"');
    expect(html({ ...two, bike })).not.toContain(bike);
  });
  it("o dia fica no topo quando pede uma ação de agora ou quando não há pedido; trabalhando com pedido, desce para depois das entregas", () => {
    const before = (b: RiderBoard, x: string, y: string) => {
      const out = html(b);
      expect(out).toContain(x);
      expect(out).toContain(y);
      return out.indexOf(x) < out.indexOf(y);
    };
    expect(before(board(two.stores, [day("WORKING", "a")]), "Rua a1", "dia d-WORKING")).toBe(true);
    expect(before(board(two.stores, [day("SETTLE")]), "Rua a1", "dia d-SETTLE")).toBe(true);
    for (const stage of ["BOOKED", "ARRIVED"]) expect(before(board(two.stores, [day(stage)]), `dia d-${stage}`, "Rua a2"), stage).toBe(true);
    expect(before(board([shop("a")], [day("WORKING", "a")]), "dia d-WORKING", "Nenhuma entrega agora")).toBe(true);
    // dois dias ao mesmo tempo: cada um no seu lugar
    const both = board(two.stores, [day("WORKING", "a"), day("ARRIVED")]);
    expect(before(both, "dia d-ARRIVED", "Rua a2")).toBe(true);
    expect(before(both, "Rua a1", "dia d-WORKING")).toBe(true);
  });
});

describe("pedido aberto pelo aviso", () => {
  it("destaca só ele, e avisa quando não está mais na lista", () => {
    const out = html(two, "b1");
    const marked = (out.match(/<article[^>]*>/g) ?? []).filter((t) => t.includes("ring-ink"));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toContain('id="entrega-b1"');
    expect(out).not.toContain("não está mais com você");
    expect(html(two, "zz")).toContain("Esta entrega não está mais com você.");
    expect(html(board([shop("a", [], [doneRow("ok", 9, 18)])]), "ok")).toContain("Esta entrega já foi concluída.");
  });
});

describe("pedido novo", () => {
  const fresh = (id: string, n: number, more: object = {}) => ({ ...delivery(id, n, "ACCEPTED"), ask: ask(more) }) as Shop["open"][number];
  const b = board([shop("a", [delivery("a2", 2, "READY"), fresh("n1", 5)])]);
  const plain = (out: string) => out.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("vem antes de tudo, com valor, distância, loja e endereço, e não entra no resumo", () => {
    expect(offersOf(b).map((x) => x.d.id)).toEqual(["n1"]);
    expect(flatten(b).map((x) => x.d.id)).toEqual(["a2"]);
    expect(summary(b)).toBe("1 a caminho");
    const out = html(b);
    expect(out.indexOf("Rua n1")).toBeLessThan(out.indexOf("Rua a2"));
    const card = plain(out.match(/<article[^>]*id="entrega-n1"[\s\S]*?<\/article>/)![0]);
    expect(card).toMatch(/R\$\s7,00 por esta entrega/);
    expect(card).toContain("Cerca de 2,3 km em linha reta");
    expect(card.indexOf("Rua das Flores, 10")).toBeGreaterThan(-1);
    expect(card.indexOf("Rua das Flores, 10")).toBeLessThan(card.indexOf("Rua n1, 2"));
    expect(card).toContain("Aceitar pedido");
    expect(card).toContain("Não posso");
    // sem pressa nem castigo
    expect(card).not.toMatch(/segundo|minuto|\bmin\b|expira|restam|taxa|pontua/i);
  });
  it("aceito, ou sem pergunta, é entrega comum", () => {
    const old = board([shop("a", [fresh("n1", 5, { accepted: true }), { ...delivery("n2", 6, "ACCEPTED"), ask: null } as Shop["open"][number]])]);
    expect(offersOf(old)).toEqual([]);
    expect(summary(old)).toBe("2 na loja");
    expect(html(old)).not.toContain("Aceitar pedido");
  });
  it("o valor é o do combinado: a partir de, diária, ou nada para o fixo", () => {
    expect(payText(ask(), true)).toEqual({ lead: null, cents: 700, text: "por esta entrega" });
    expect(payText(ask({ from: true }), true)).toEqual({ lead: "A partir de", cents: 700, text: "por esta entrega" });
    expect(payText(ask({ cents: null }), true)).toEqual({ lead: null, cents: null, text: "Na sua diária" });
    expect(payText(ask({ cents: null }), false)).toBeNull();
    const hired = html(board([shop("a", [fresh("n1", 5, { cents: null, km: null })])], [day("WORKING", "a")]));
    expect(hired).toContain("Na sua diária");
    expect(hired).not.toContain("linha reta");
    expect(html(board([shop("a", [fresh("n1", 5, { cents: null })])]))).not.toContain("Na sua diária");
  });
  it("aceitar e recusar ficam presos acima das abas; as medidas das paradas crescem com a letra", () => {
    const page = html(b);
    const foot = page.slice(page.indexOf("data-resposta"));
    expect(page.match(/data-resposta/g)).toHaveLength(1);
    expect(foot.slice(0, foot.indexOf(">"))).toMatch(/sticky/);
    expect(foot).toMatch(/Não posso[\s\S]*Aceitar pedido/);
    // círculo de 2,5 rem: a coluna do texto e a linha também em rem
    expect(page).not.toMatch(/pl-\[52px\]|left-\[19px\]/);
  });
  it("o mapa segue o primeiro pedido novo; sem ele, as entregas; sem nada, a loja do dia", () => {
    expect(pinsOf(b)).toEqual([{ id: "loja-a", kind: "store", label: "Loja a", ...A }, { id: "n1", kind: "door", label: "Entrega", ...B }]);
    const open = board([shop("a", [fresh("n1", 5, { accepted: true }), fresh("n2", 6, { accepted: true, door: null })])]);
    expect(pinsOf(open)).toEqual([{ id: "loja-a", kind: "store", label: "Loja a", ...A }, { id: "n1", kind: "door", label: "#0005", n: 1, ...B }]);
    expect(pinsOf(board([shop("a"), shop("b")]))).toEqual([{ id: "loja-a", kind: "store", label: "Loja a", ...A }]);
    expect(pinsOf(board([], [day("ARRIVED")]))).toEqual([{ id: "loja-d-ARRIVED", kind: "store", label: "Loja a", ...A }]);
    expect(pinsOf(board([]))).toEqual([]);
  });
});

describe("qual pedido está no mapa", () => {
  const fresh = (id: string, n: number, more: object = {}) => ({ ...delivery(id, n, "ACCEPTED"), ask: ask(more) }) as Shop["open"][number];
  const b = board([shop("a", [delivery("a2", 2, "READY"), fresh("n1", 5), fresh("n2", 6)])]);
  it("o do alto da lista; tocar em outro troca, até ele sair da lista", () => {
    expect(focusOf(b, null)?.d.id).toBe("n1");
    expect(focusOf(b, "a2")?.d.id).toBe("a2");
    expect(focusOf(b, "ja-foi")?.d.id).toBe("n1");
    expect(focusOf(two, null)?.d.id).toBe("a2");
    expect(focusOf(board([shop("a")]), null)).toBeNull();
  });
  it("com um escolhido, o mapa mostra só ele", () => {
    expect(pinsOf(b, "n2").map((p) => p.id)).toEqual(["loja-a", "n2"]);
    expect(pinsOf(b, "ja-foi").map((p) => p.id)).toEqual(["loja-a", "n1"]);
  });
  it("com mais de um pedido, os outros têm Ver no mapa", () => {
    expect(html(b).match(/Ver no mapa/g)).toHaveLength(2);
    expect(html(board([shop("a", [fresh("n1", 5)])]))).not.toContain("Ver no mapa");
  });
});

describe("uma parada aberta por vez", () => {
  const rows = (b: RiderBoard, openId: string | null = null) => [...html(b, openId).matchAll(/aria-label="Abrir a parada (\d+), entrega #0*(\d+): [^"]*\. ([^".]+)"/g)].map((m) => [m[1], m[2], m[3]]);
  it("as outras ficam numa linha com a situação; o aviso abre a dele", () => {
    expect(rows(two)).toEqual([["2", "3", "A caminho"], ["3", "1", "Buscar na loja"]]);
    expect(rows(two, "a1").map((r) => r[1])).toEqual(["2", "3"]);
    expect(rows(board([shop("a", [delivery("a1", 1, "READY")])]))).toEqual([]);
  });
  it("recolhida ainda conta o que pede atenção", () => {
    const back = { ...delivery("z", 9, "READY"), fail: { state: "RETURN", reason: "OTHER", note: null } } as unknown as Shop["open"][number];
    const packed = { ...delivery("p", 8, "ACCEPTED"), ask: ask({ accepted: true, packed: true }) } as Shop["open"][number];
    const notes = rows(board([shop("a", [delivery("a", 1, "READY"), back, packed])])).map((r) => r[2]);
    expect(notes).toEqual(expect.arrayContaining(["Voltar para a loja", "Pronto para buscar"]));
  });
});

describe("ordem e navegação, na lista", () => {
  it("com mais de uma entrega, cada uma tem o número da parada e como mudar de lugar; todas têm Navegar", () => {
    const out = html(two);
    expect(out.match(/Parada \d/g)).toEqual(["Parada 1", "Parada 2", "Parada 3"]);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Levar #?0*2 antes"/);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Levar #?0*1 depois"/);
    expect(out.match(/aria-label="Navegar até /g)).toHaveLength(3);
    const one = html(board([shop("a", [delivery("a1", 1, "ACCEPTED")])]));
    expect(one).not.toMatch(/Parada \d|Levar /);
    expect(one).toContain('aria-label="Navegar até Loja a"');
  });
  it("a tela abre na lista, com o botão da etapa no cartão", () => {
    expect(html(two)).not.toContain("data-navegando");
    expect(html(two)).toContain("Saí para entregar");
  });
});

describe("por cima do mapa", () => {
  it("Disponível só para quem pode ligar; o ganho leva para Ganhos; o valor espera o aparelho dizer se é para esconder", () => {
    expect(html(board([shop("a")]))).not.toContain('role="switch"');
    expect(html({ ...board([shop("a")]), available: true })).toMatch(/role="switch"[^>]*aria-checked="true"/);
    expect(html({ ...board([shop("a")]), available: false })).toContain("Indisponível");
    const out = html(board([shop("a")]));
    expect(out).toContain('href="/motoboy/ganhos?p=dia"');
    expect(out).not.toContain("97,30");
    expect(out).toContain('aria-label="Avisos');
    expect(out).toContain('aria-label="Botão de posição: desligado"');
  });
});

describe("leitura de tempos em tempos", () => {
  const reply = (status: number, body: unknown) => vi.stubGlobal("fetch", async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  it("sem rede ou resposta estranha fica com a última lista; só a recusa da nossa rota manda entrar", async () => {
    reply(200, two);
    expect(await readBoard()).toEqual(two);
    reply(401, { error: "unauthorized" });
    expect(await readBoard()).toBe("out");
    reply(401, "<html>rede do hotel</html>");
    expect(await readBoard()).toBeNull();
    reply(200, { ola: 1 });
    expect(await readBoard()).toBeNull();
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("sem rede")));
    expect(await readBoard()).toBeNull();
  });
});
