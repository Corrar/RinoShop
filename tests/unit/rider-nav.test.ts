/** Navegação no mapa de quem entrega: a próxima manobra, o rumo da seta, a voz e as cores do mapa. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRouter, type Trip } from "@/components/motoboy-app/deliveries/route";
import { guideOf, stepText } from "@/components/motoboy-app/nav/guide";
import { bearing, moveNav, NAV_START, turnBy, type Fix } from "@/components/motoboy-app/nav/ride";
import { COLORS, mapStyle } from "@/components/motoboy-app/nav/style";
import { createSpeaker, pickVoice } from "@/components/motoboy-app/nav/voice";
import { encodePath, type RouteStep } from "@/lib/route-text";

const M = 1 / 111_195;
const O = { lat: -21.7, lng: -50.7 };
const K = Math.cos((O.lat * Math.PI) / 180);
/** metros para leste e para norte */
const at = (x: number, y: number) => ({ lat: O.lat + y * M, lng: O.lng + (x * M) / K });
/** 400 m para o norte, depois 300 m para o leste */
const PATH = encodePath([at(0, 0), at(0, 400), at(300, 400)]);
const STEPS: RouteStep[] = [
  { at: 0, turn: "start", street: "Rua Aurora" },
  { at: 200, turn: "straight", street: "Rua do Poente" },
  { at: 400, turn: "right", street: "Rua das Flores" },
  { at: 700, turn: "arrive", street: null },
];
const guide = (m: number, o: Partial<Parameters<typeof guideOf>[0]> = {}) => guideOf({ steps: STEPS, at: m, target: "door", exact: true, ...o });

describe("a próxima manobra", () => {
  it("mostra a curva que vem, com os metros e a rua; seguir em frente não é manobra", () => {
    expect(guide(50)).toMatchObject({ turn: "right", meters: 350, text: "Rua das Flores", street: "Rua Aurora" });
    expect(guide(250)).toMatchObject({ turn: "right", meters: 150, street: "Rua do Poente" });
  });
  it("depois da última curva, o destino", () => {
    expect(guide(450)).toMatchObject({ turn: "arrive", meters: 250, text: "Casa do cliente à frente", street: "Rua das Flores" });
    expect(guide(450, { target: "store" })?.text).toBe("Loja à frente");
  });
  it("só a rua foi achada: não promete a casa", () => expect(guide(450, { exact: false })?.text).toBe("Rua do cliente à frente"));
  it("curva sem nome de rua diz o que fazer; rotatória diz a saída", () => {
    expect(guide(50, { steps: [{ at: 400, turn: "left", street: null }] })?.text).toBe("Vire à esquerda");
    expect(guide(50, { steps: [{ at: 400, turn: "roundabout", street: null, exit: 2 }] })?.text).toBe("Rotatória, 2ª saída");
  });
  it("sem instrução boa, some", () => {
    expect(guide(50, { steps: [] })).toBeNull();
    expect(guide(450, { steps: STEPS.slice(0, 3) })?.turn).toBeNull();
  });
  it("manobra desconhecida no meio: não pula para a curva seguinte; depois dela, volta", () => {
    const hole = (at: number): RouteStep => ({ at, turn: "unknown", street: null });
    const known = { steps: [STEPS[0], hole(200), ...STEPS.slice(2)] };
    expect(guide(50, known)).toMatchObject({ turn: null, street: "Rua Aurora" });
    expect(guide(250, known)).toMatchObject({ turn: "right", meters: 150, street: null });
    // sem saber onde: o buraco vai do passo anterior ao seguinte
    const lost = { steps: [STEPS[0], STEPS[2], hole(400), hole(700), STEPS[3]] };
    expect(guide(50, lost)).toMatchObject({ turn: "right", meters: 350 });
    expect(guide(450, lost)).toBeNull();
    expect(guide(700, { steps: [hole(700), STEPS[3]] })?.turn ?? null).toBeNull();
  });
  it("curva sem nome de rua: a etiqueta não fica com a rua de antes", () => expect(guide(450, { steps: [STEPS[0], { at: 400, turn: "right", street: null }, STEPS[3]] })?.street).toBeNull());
  it("metros fáceis de ler", () => {
    expect([4, 32, 148, 372, 990, 1240].map(stepText)).toEqual(["Agora", "30 m", "150 m", "350 m", "1 km", "1,2 km"]);
  });
});

describe("o rumo da seta", () => {
  const fix = (x: number, y: number, t: number, o: Partial<Fix> = {}): Fix => ({ ...at(x, y), accuracy: 8, heading: null, speed: 8, at: t, ...o });
  const run = (fixes: Fix[], path = "") => fixes.reduce((s, f) => moveNav(s, path, f, true), NAV_START);
  it("conta o rumo pelo norte, no sentido do relógio", () => {
    expect(bearing(O, at(0, 10))).toBeCloseTo(0, 1);
    expect(bearing(O, at(10, 0))).toBeCloseTo(90, 1);
    expect(bearing(O, at(-10, 0))).toBeCloseTo(270, 1);
  });
  it("gira pelo lado mais curto", () => {
    expect(turnBy(350, 10)).toBe(20);
    expect(turnBy(10, 350)).toBe(-20);
  });
  it("em cima da linha segue a rua, não o tremor do GPS", () => {
    expect(run([fix(3, 100, 0), fix(-4, 110, 1000, { heading: 340 })], PATH).deg).toBeCloseTo(0, 0);
    expect(run([fix(0, 390, 0), fix(60, 402, 6000, { heading: 95 })], PATH).deg).toBeCloseTo(90, 0);
  });
  it("na contramão da linha, vale o rumo de verdade", () => expect(run([fix(0, 110, 0), fix(0, 100, 1000, { heading: 180 })], PATH).deg).toBe(180));
  it("sem rumo do aparelho, usa o movimento", () => expect(run([fix(0, 0, 0), fix(20, 0, 2000)]).deg).toBeCloseTo(90, 0));
  it("parado, devagar ou impreciso: não gira", () => {
    const going = run([fix(0, 0, 0), fix(0, 20, 2000, { heading: 5 })]);
    expect(going.deg).toBe(5);
    expect(moveNav(going, "", fix(1, 20, 3000, { heading: 200, speed: 0.5 }), true)).toMatchObject({ deg: 5, moving: false });
    expect(moveNav(going, "", fix(1, 28, 3000, { heading: 200, accuracy: 60 }), true).deg).toBe(5);
    // sem velocidade do aparelho: 2 m em 2 s é devagar
    expect(moveNav(going, "", fix(2, 20, 4000, { heading: 200, speed: null }), true).deg).toBe(5);
  });
  it("parado no começo do trajeto, aponta para onde a linha vai", () => expect(run([fix(0, 2, 0, { speed: 0 })], PATH).deg).toBeCloseTo(0, 0));
  it("sem nada para saber o rumo, não inventa", () => expect(run([fix(0, 0, 0, { speed: 0 })]).deg).toBeNull());
  it("a mesma leitura não conta duas vezes", () => {
    const f = fix(0, 10, 0);
    const s = run([f], PATH);
    expect(moveNav(s, PATH, f, true)).toBe(s);
  });
  it("tempo andando soma, e parar zera", () => {
    const s = run([0, 1, 2, 3].map((i) => fix(0, i * 8, i * 1000)), PATH);
    expect(s.goingMs).toBe(3000);
    expect(moveNav(s, PATH, fix(0, 24, 4000, { speed: 0 }), true).goingMs).toBe(0);
  });
});

describe("a voz", () => {
  const say = (metres: number[]) => {
    const said: string[] = [];
    const speaker = createSpeaker((t) => said.push(t));
    for (const m of metres) speaker.tell(PATH, guide(m));
    return said;
  };
  it("avisa a manobra antes e na hora, uma vez cada, e a chegada; mais nada", () => {
    expect(say([0, 100, 190, 200, 300, 365, 372, 450, 600, 660, 690])).toEqual(["Em 200 metros, vire à direita na Rua das Flores.", "Vire à direita na Rua das Flores.", "Casa do cliente à frente."]);
  });
  it("sem instrução, calada", () => {
    const said: string[] = [];
    createSpeaker((t) => said.push(t)).tell(PATH, null);
    expect(said).toEqual([]);
  });
  it("trajeto refeito pode falar de novo", () => {
    const said: string[] = [];
    const s = createSpeaker((t) => said.push(t));
    s.tell("a", guide(370));
    s.tell("b", guide(370));
    expect(said).toHaveLength(2);
  });
  it("só voz em português do Brasil do próprio aparelho: a de internet mandaria o nome da rua para fora", () => {
    const v = (lang: string, localService: boolean) => ({ lang, localService }) as SpeechSynthesisVoice;
    expect(pickVoice([v("pt-BR", false), v("en-US", true), v("pt-PT", true)])).toBeNull();
    expect(pickVoice([v("pt-BR", false), v("pt_BR", true)])).toMatchObject({ localService: true });
  });
});

describe("as cores do mapa", () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  it.each(["light", "dark"] as const)("%s: no sol, rua, trajeto e nome se separam do fundo", (theme) => {
    const c = COLORS[theme];
    if (theme === "light") for (const road of [c.road, c.main]) expect(ratio(c.edge, road)).toBeGreaterThanOrEqual(3);
    else expect(ratio(c.road, c.ground)).toBeGreaterThanOrEqual(2);
    for (const road of [c.road, c.main]) {
      expect(ratio(c.route, road), "trajeto e rua").toBeGreaterThanOrEqual(theme === "light" ? 3 : 2.4);
      expect(ratio(c.before, road), "caminho até a loja e rua").toBeGreaterThanOrEqual(3);
    }
    expect(ratio(c.route, c.routeEdge), "contorno do trajeto").toBeGreaterThanOrEqual(3);
    expect(ratio(c.name, c.halo)).toBeGreaterThanOrEqual(7);
  });
  it("só chama os blocos do OpenFreeMap: sem letras, ícones ou estilo de fora", () => {
    const s = JSON.stringify(mapStyle({ dark: false, route: null, before: null, done: 0 }));
    expect(s.match(/https?:\/\/[^/"]+/g)).toEqual(["https://tiles.openfreemap.org"]);
    expect(s).not.toMatch(/"(glyphs|sprite)"/);
    expect(s).not.toMatch(/"poi"|housenumber/);
  });
});

describe("pedido novo com a posição ligada: os dois trechos", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => void vi.useRealTimers());
  const ME = at(0, 0);
  const way = (meters: number) => ({ route: { path: PATH, meters, to: O, exact: true } });
  const offer: Trip = { orderId: "a", leg: "door", from: null };
  const before: Trip = { orderId: "a", leg: "store", from: ME };
  const make = () => {
    const asked: Trip[] = [];
    const router = createRouter({ now: () => Date.now(), visible: () => true, ask: async (t) => (asked.push(t), way(t.leg === "store" ? 900 : 2100)) });
    return { asked, router };
  };
  it("pede o da entrega e, 5 segundos depois, o de até a loja; cada um uma vez, mesmo com a moto andando", async () => {
    const { asked, router } = make();
    router.want(offer, before);
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toEqual([offer]);
    expect(router.before("a")).toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(asked).toEqual([offer, before]);
    expect([router.meters("a"), router.metersBefore("a")]).toEqual([2100, 900]);
    router.want(offer, { ...before, from: at(50, 0) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(2);
  });
  it("aceitou: o trecho até a loja já está pronto e não gasta outra rota", async () => {
    const { asked, router } = make();
    router.want(offer, before);
    await vi.advanceTimersByTimeAsync(6_000);
    router.want(before);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asked).toHaveLength(2);
    expect(router.route("a")?.meters).toBe(900);
    expect(router.before("a")).toBeNull();
  });
  it("sem posição não há trecho até a loja", async () => {
    const { asked, router } = make();
    router.want(offer, null);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asked).toEqual([offer]);
    expect(router.metersBefore("a")).toBeNull();
  });
});
