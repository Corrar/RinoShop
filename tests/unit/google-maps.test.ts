/** Carregar o mapa do Google: uma vez só, com o nonce da página, e desistir sem travar a tela. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Lib = typeof import("@/lib/google-maps");
type Script = { src: string; nonce: string; async: boolean; onerror?: () => void; onload?: () => void };
let scripts: Script[];
let win: Record<string, unknown>;
let answers: unknown[];
let asked: { url: string; body: unknown }[];
let ready: boolean;
let reloads: number;
let store: Record<string, string>;
let focused: { tagName: string } | null;
let lib: Lib;
let blocked: (e: { effectiveDirective: string; blockedURI: string }) => void;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  scripts = [];
  answers = [];
  asked = [];
  ready = true;
  reloads = 0;
  store = {};
  focused = null;
  win = { addEventListener: () => undefined };
  vi.doMock("@/lib/maps-policy", () => ({ mapsReady: () => ready }));
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    querySelector: () => ({ nonce: "n0" }),
    createElement: () => ({}) as Script,
    head: { append: (s: Script) => scripts.push(s) },
    addEventListener: (_: string, fn: typeof blocked) => (blocked = fn),
    get activeElement() {
      return focused;
    },
  });
  vi.stubGlobal("location", { reload: () => reloads++ });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void delete store[k] });
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    asked.push({ url, body: JSON.parse(init.body) });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    return { ok: a !== null, json: async () => a };
  });
  lib = await import("@/lib/google-maps");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.doUnmock("@/lib/maps-policy");
});
const settle = () => vi.advanceTimersByTimeAsync(0);
/** o script do Google chegou e chamou de volta */
const arrive = () => {
  win.google = { maps: { Map: class {} } };
  (win.vitraaMapa as () => void)();
};

it("carrega uma vez só, com o nonce, mesmo com duas telas pedindo", async () => {
  answers = [{ key: "chave-inventada" }];
  const [a, b] = [lib.googleMaps({ rider: true }), lib.googleMaps({ rider: true })];
  await settle();
  expect(asked).toEqual([{ url: "/api/mapa", body: { for: "rider", ready: true } }]);
  expect(scripts).toHaveLength(1);
  expect(scripts[0].nonce).toBe("n0");
  expect(scripts[0].src).toMatch(/^https:\/\/maps\.googleapis\.com\/maps\/api\/js\?key=chave-inventada&/);
  arrive();
  expect(await a).toBe((win.google as { maps: unknown }).maps);
  expect(await b).toBe(await a);
  await lib.googleMaps({ rider: true });
  expect(asked).toHaveLength(1);
});

it("tela do pedido manda o pedido e o token", async () => {
  answers = [{ key: null }];
  await lib.googleMaps({ orderId: "p1", token: "t1" });
  expect(asked[0].body).toEqual({ for: "order", orderId: "p1", token: "t1", ready: true });
});

it("sem chave, sem internet ou script bloqueado: null, e o script não entra à toa", async () => {
  answers = [{ key: null }];
  expect(await lib.googleMaps({ rider: true })).toBeNull();
  answers = [new Error("rede")];
  expect(await lib.googleMaps({ rider: true })).toBeNull();
  expect(scripts).toHaveLength(0);
  answers = [{ key: "k" }];
  const p = lib.googleMaps({ rider: true });
  await settle();
  scripts[0].onerror!();
  expect(await p).toBeNull();
});

it("script que não responde: desiste depois de um tempo", async () => {
  answers = [{ key: "k" }];
  const p = lib.googleMaps({ rider: true });
  await settle();
  await vi.advanceTimersByTimeAsync(lib.WAIT_MS);
  expect(await p).toBeNull();
});

it("chave recusada pelo Google: avisa as telas, e não tenta de novo nesta página", async () => {
  const seen = vi.fn();
  lib.onMapsDown(seen);
  answers = [{ key: "k" }];
  const p = lib.googleMaps({ rider: true });
  await settle();
  arrive();
  await p;
  (win.gm_authFailure as () => void)();
  expect(seen).toHaveBeenCalledTimes(1);
  expect(await lib.googleMaps({ rider: true })).toBeNull();
  expect(asked).toHaveLength(1);
});

it("política da página bloqueou algo do Google: volta ao mapa de sempre; outro bloqueio não conta", async () => {
  const seen = vi.fn();
  lib.onMapsDown(seen);
  answers = [{ key: "k" }];
  const p = lib.googleMaps({ rider: true });
  await settle();
  arrive();
  await p;
  blocked({ effectiveDirective: "img-src", blockedURI: "https://foto.exemplo.invalid/a.png" });
  expect(seen).not.toHaveBeenCalled();
  blocked({ effectiveDirective: "script-src", blockedURI: "eval" });
  expect(seen).toHaveBeenCalledTimes(1);
});

describe("página aberta com a política antiga", () => {
  it("recarrega uma vez, nunca em laço", async () => {
    ready = false;
    answers = [{ key: null, reload: true }];
    expect(await lib.googleMaps({ rider: true })).toBeNull();
    expect(asked[0].body).toEqual({ for: "rider", ready: false });
    expect(reloads).toBe(1);
    answers = [{ key: null, reload: true }];
    await lib.googleMaps({ rider: true });
    expect(reloads).toBe(1);
    // recarregou e deu certo: a próxima entrada por link pode recarregar também
    ready = true;
    answers = [{ key: null }];
    await lib.googleMaps({ rider: true });
    expect(store).toEqual({});
  });

  it("não recarrega com a pessoa digitando", async () => {
    ready = false;
    focused = { tagName: "INPUT" };
    answers = [{ key: null, reload: true }];
    await lib.googleMaps({ rider: true });
    expect(reloads).toBe(0);
  });
});
