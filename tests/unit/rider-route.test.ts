/** Rota pelas ruas na tela do motoboy: qual trecho, quando pedir, quando parar de pedir e a posição no próprio mapa. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocator, usable, type LocatorEnv } from "@/components/motoboy-app/deliveries/locator";
import { AGAIN_MS, ERROR_MS, createRouter, readAnswer, tripFor, wayText, type RouterEnv, type Trip } from "@/components/motoboy-app/deliveries/route";
import type { RouteAnswer } from "@/lib/route-text";

const ME = { lat: -21.72, lng: -50.72 };
const PATH = { path: "abc", meters: 2310, to: { lat: -21.73, lng: -50.71 }, exact: true };
beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("tripFor: qual trecho", () => {
  const on = { status: "on" as const, fix: ME, issue: null };
  const off = { status: "off" as const, fix: null, issue: null };
  it("pedido novo é da loja ao cliente, mesmo com a posição ligada", () => {
    expect(tripFor({ id: "a", status: "ACCEPTED" }, true, on)).toEqual({ orderId: "a", leg: "door", from: null });
  });
  it("aceito vai da moto até a loja; a caminho, da moto até o cliente", () => {
    expect(tripFor({ id: "a", status: "ACCEPTED" }, false, on)).toEqual({ orderId: "a", leg: "store", from: ME });
    expect(tripFor({ id: "a", status: "READY" }, false, on)).toEqual({ orderId: "a", leg: "door", from: ME });
  });
  it("sem posição é da loja ao cliente; procurando a posição, espera para não gastar uma rota à toa", () => {
    for (const status of ["ACCEPTED", "READY"]) expect(tripFor({ id: "a", status }, false, off)).toEqual({ orderId: "a", leg: "door", from: null });
    for (const status of ["checking", "finding"] as const) expect(tripFor({ id: "a", status: "READY" }, false, { status, fix: null, issue: null })).toBeNull();
    // o celular não achou: segue sem ela
    expect(tripFor({ id: "a", status: "READY" }, false, { status: "finding", fix: null, issue: "no_gps" })).toEqual({ orderId: "a", leg: "door", from: null });
  });
});

function server(...answers: RouteAnswer[]) {
  const asked: Trip[] = [];
  const env: RouterEnv = {
    ask: async (t) => {
      asked.push(t);
      return answers.length > 1 ? answers.shift()! : answers[0];
    },
    now: () => Date.now(),
    visible: () => true,
  };
  const router = createRouter(env);
  router.engine(true);
  return { asked, router, env };
}
const shop = (orderId: string): Trip => ({ orderId, leg: "door", from: null });
const mine = (orderId: string, leg: Trip["leg"] = "door", from = ME): Trip => ({ orderId, leg, from });

describe("createRouter: quando pedir", () => {
  it("só depois que o mapa do Google está na tela; se ele cair, a rota some", async () => {
    const { asked, env } = server({ route: PATH });
    const router = createRouter(env);
    router.want(shop("a"));
    await settle();
    expect(asked).toEqual([]);
    router.engine(true);
    await settle();
    expect(asked).toHaveLength(1);
    expect(router.route("a")).toEqual(PATH);
    router.engine(false);
    expect(router.route("a")).toBeNull();
  });
  it("a moto anda e a lista se lê de novo: não pede outra vez", async () => {
    const { asked, router } = server({ route: PATH });
    router.want(mine("a"));
    await settle();
    router.want(mine("a", "door", { lat: -21.725, lng: -50.72 }));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked).toHaveLength(1);
  });
  it("trocar de cartão e voltar usa a resposta que já está na tela", async () => {
    const { asked, router } = server({ route: PATH });
    router.want(shop("a"));
    await settle();
    router.want(shop("b"));
    await settle();
    router.want(shop("a"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked.map((t) => t.orderId)).toEqual(["a", "b"]);
    expect(router.route("a")).toEqual(PATH);
  });
  it("outro trecho do mesmo pedido espera 20 segundos, e a linha do trecho velho não fica", async () => {
    const { asked, router } = server({ route: PATH });
    router.want(mine("a", "store"));
    await settle();
    router.want(mine("a", "door"));
    expect(router.route("a")).toBeNull();
    await vi.advanceTimersByTimeAsync(AGAIN_MS - 1);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked.map((t) => t.leg)).toEqual(["store", "door"]);
  });
  it("saiu do trajeto: pede outro da posição de agora, respeitando os 20 segundos; a linha antiga fica até chegar", async () => {
    const { asked, router } = server({ route: PATH }, { route: { ...PATH, meters: 900 } });
    router.want(mine("a"));
    await settle();
    const now = { lat: -21.728, lng: -50.715 };
    router.want(mine("a", "door", now));
    router.lost();
    expect(router.route("a")?.meters).toBe(2310);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(asked[1].from).toEqual(now);
    expect(router.route("a")?.meters).toBe(900);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked).toHaveLength(2);
  });
  it("saiu do trajeto e não há outro: tira a linha que não vale mais", async () => {
    const { router } = server({ route: PATH }, { route: null, why: "limit" });
    router.want(mine("a"));
    await settle();
    router.lost();
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(router.route("a")).toBeNull();
  });
  it("com a tela escondida não pede; ao voltar, pede", async () => {
    let visible = false;
    const { asked, env } = server({ route: PATH });
    const router = createRouter({ ...env, visible: () => visible });
    router.engine(true);
    router.want(shop("a"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([]);
    visible = true;
    router.wake();
    await settle();
    expect(asked).toHaveLength(1);
  });
  it("trocou de cartão com um pedido no ar: a resposta fica no cartão certo", async () => {
    const answers: ((a: RouteAnswer) => void)[] = [];
    const router = createRouter({ ask: () => new Promise((r) => void answers.push(r)), now: () => Date.now(), visible: () => true });
    router.engine(true);
    router.want(shop("a"));
    router.want(shop("b"));
    answers[0]({ route: PATH });
    await settle();
    expect(router.route("b")).toBeNull();
    router.want(shop("a"));
    expect(router.route("a")).toEqual(PATH);
  });
});

describe("createRouter: quando desistir", () => {
  it("desligado no servidor: não pergunta mais nada nesta abertura", async () => {
    const { asked, router } = server({ route: null, why: "off" });
    router.want(shop("a"));
    await settle();
    router.want(shop("b"));
    router.wake();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(asked).toHaveLength(1);
  });
  it("endereço não achado ou limite: não repete aquele trecho, nem ao voltar para a tela", async () => {
    for (const why of ["unfound", "limit"] as const) {
      const { asked, router } = server({ route: null, why });
      router.want(shop("a"));
      await settle();
      router.wake();
      await vi.advanceTimersByTimeAsync(300_000);
      expect(asked, why).toHaveLength(1);
    }
  });
  it("cedo demais: tenta depois de 20 segundos", async () => {
    const { asked, router } = server({ route: null, why: "wait" }, { route: PATH });
    router.want(shop("a"));
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(asked).toHaveLength(2);
    expect(router.route("a")).toEqual(PATH);
  });
  it("falha ou sem rede: mais uma tentativa um minuto depois, e outra só quando a tela ou a internet volta", async () => {
    const { asked, router } = server({ route: null, why: "error" });
    router.want(shop("a"));
    await vi.advanceTimersByTimeAsync(ERROR_MS - 1);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toHaveLength(2);
    router.wake();
    await settle();
    expect(asked).toHaveLength(3);
  });
  it("resposta que não é da nossa rota conta como falha", () => {
    expect(readAnswer(200, { route: PATH })).toEqual({ route: PATH });
    expect(readAnswer(200, { route: null, why: "limit" })).toEqual({ route: null, why: "limit" });
    // o pedido saiu desta pessoa: não repete
    expect(readAnswer(404, { error: "not_found" })).toEqual({ route: null, why: "unfound" });
    for (const [status, body] of [[200, null], [200, "<html>"], [200, { route: { path: 1 } }], [200, { route: null, why: "xyz" }], [500, { route: PATH }]] as const)
      expect(readAnswer(status, body)).toEqual({ route: null, why: "error" });
  });
});

describe("wayText", () => {
  it("pela rua quando há rota; senão, linha reta; sem distância, nada", () => {
    expect(wayText(2310, 1.8)).toBe("2,3 km pela rua");
    expect(wayText(null, 1.8)).toBe("Cerca de 1,8 km em linha reta");
    expect(wayText(null, null)).toBeNull();
  });
});

describe("createLocator: a posição no próprio mapa", () => {
  function phone(over: Partial<LocatorEnv> = {}) {
    const p = { visible: true, watching: 0, ok: (() => {}) as (f: { lat: number; lng: number; accuracy: number }) => void, fail: (() => {}) as (c: number) => void, wake: () => {}, saved: false };
    const env: LocatorEnv = {
      supported: () => true, permission: async () => "granted", visible: () => p.visible,
      watch: (ok, fail) => ((p.ok = ok), (p.fail = fail), p.watching++, 7),
      unwatch: () => void p.watching--,
      listen: (wake) => ((p.wake = wake), () => {}),
      wanted: () => p.saved, remember: (v) => void (p.saved = v),
      ...over,
    };
    return { p, loc: createLocator(env) };
  }
  it("não toca no GPS sem o toque, mesmo com a permissão já dada para outra coisa: quem não leu o aviso não manda nada", async () => {
    const { p, loc } = phone();
    loc.open();
    await settle();
    expect(p.watching).toBe(0);
    expect(loc.get().status).toBe("off");
    loc.turnOn();
    expect(p.watching).toBe(1);
    p.ok({ ...ME, accuracy: 12 });
    expect(loc.get()).toMatchObject({ status: "on", fix: ME });
  });
  it("quem já ligou aqui e deu a permissão: liga sozinho; se o celular for perguntar de novo, espera o toque", async () => {
    const yes = phone();
    yes.p.saved = true;
    yes.loc.open();
    await settle();
    expect(yes.p.watching).toBe(1);
    const ask = phone({ permission: async () => "prompt" });
    ask.p.saved = true;
    ask.loc.open();
    await settle();
    expect(ask.p.watching).toBe(0);
    expect(ask.loc.get().status).toBe("off");
  });
  it("tela escondida solta o GPS; ao voltar, liga de novo. Desligar vale para a próxima vez", () => {
    const { p, loc } = phone();
    loc.open();
    loc.turnOn();
    p.visible = false;
    p.wake();
    expect(p.watching).toBe(0);
    p.visible = true;
    p.wake();
    expect(p.watching).toBe(1);
    loc.turnOff();
    expect(p.watching).toBe(0);
    expect(loc.get()).toMatchObject({ status: "off", fix: null });
    expect(p.saved).toBe(false);
  });
  it("ponto impreciso não vira moto no mapa nem rota; recusa explica e solta o GPS", () => {
    const { p, loc } = phone();
    loc.open();
    loc.turnOn();
    p.ok({ ...ME, accuracy: 1800 });
    expect(loc.get()).toMatchObject({ status: "finding", fix: null, issue: "rough" });
    p.fail(1);
    expect(loc.get()).toMatchObject({ status: "off", issue: "denied" });
    expect(p.watching).toBe(0);
  });
  it("sair da tela solta o GPS", () => {
    const { p, loc } = phone();
    const close = loc.open();
    loc.turnOn();
    close();
    expect(p.watching).toBe(0);
  });
});

describe("aviso antes de a posição ir ao Google", () => {
  const on = { status: "on" as const, fix: ME, issue: null };
  const d = { id: "a", status: "READY" };
  it("sem aceitar o aviso, nenhuma posição vai: a rota é da loja ao cliente, mesmo com o GPS já ligado", () => {
    // null = ainda não se sabe se o mapa do Google vai abrir
    for (const engine of ["google", null] as const) {
      expect(usable(on, engine, false)).toEqual({ status: "off", fix: null, issue: null });
      expect(tripFor(d, false, usable(on, engine, false))).toEqual({ orderId: "a", leg: "door", from: null });
    }
  });
  it("aceito uma vez, vale nas próximas", () => expect(tripFor(d, false, usable(on, "google", true))).toEqual({ orderId: "a", leg: "door", from: ME }));
  it("com o Google desligado, a moto aparece sem esse aviso, porque nada sai do aparelho", () => expect(usable(on, "osm", false)).toEqual(on));
});
