import { afterEach, describe, expect, it, vi } from "vitest";
import { requestGuide } from "@/lib/store-guide/client";
import type { GuidePlan } from "@/lib/store-guide/types";

const plan: GuidePlan = { heard: "Você faz bolos.", lead: "items", advice: "Comece pela fatia.", asks: [], items: [], works: [], steps: [], asService: null, source: "ai" };
const talk = { story: "Faço bolo de festa e vendo fatia", turns: [] };
const reply = (status: number, json: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(json), { status })));
const signal = () => new AbortController().signal;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("requestGuide", () => {
  it("manda a conversa e devolve o plano", async () => {
    reply(200, plan);
    expect(await requestGuide(talk, signal())).toEqual(plan);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect([url, init?.method, JSON.parse(String(init?.body))]).toEqual(["/api/assistente", "POST", talk]);
    reply(200, { nothing: true, message: "Nada" });
    expect(await requestGuide(talk, signal())).toEqual({ nothing: true, message: "Nada" });
  });

  it("erro do servidor, resposta estranha e internet fora viram texto em português", async () => {
    reply(429, { error: "Limite" });
    expect(await requestGuide(talk, signal())).toEqual({ error: "Limite" });
    for (const odd of [null, {}, [], "x", { nothing: true }, { ...plan, items: 3 }, { ...plan, lead: "x" }, { ...plan, heard: null }, { ...plan, source: "?" }]) {
      reply(200, odd);
      expect(await requestGuide(talk, signal())).toEqual({ error: expect.stringContaining("Tente de novo") });
    }
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 502 })));
    expect(await requestGuide(talk, signal())).toEqual({ error: expect.stringContaining("Tente de novo") });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await requestGuide(talk, signal())).toEqual({ error: expect.stringContaining("internet") });
  });

  it("cancelado não mostra mensagem; demora demais, sim", async () => {
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise((_ok, no) => {
      if (init.signal!.aborted) no(new Error("abort"));
      init.signal!.addEventListener("abort", () => no(new Error("abort")));
    }));
    vi.stubGlobal("fetch", hang);
    const ctrl = new AbortController();
    const wait = requestGuide(talk, ctrl.signal);
    ctrl.abort();
    expect(await wait).toEqual({ error: "" });
    // já cancelado: nem pede
    hang.mockClear();
    expect(await requestGuide(talk, ctrl.signal)).toEqual({ error: "" });
    expect(hang).not.toHaveBeenCalled();

    vi.useFakeTimers();
    const slow = requestGuide(talk, signal());
    // a rota espera a IA por 45 s: a tela não pode desistir antes
    await vi.advanceTimersByTimeAsync(50_000);
    expect(hang.mock.calls[0][1].signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await slow).toEqual({ error: expect.stringContaining("demorou") });
  });
});

describe("resposta a uma dúvida", () => {
  const reply = { answer: "Vá em Cupons e toque em “Novo cupom”.", topics: ["cupom"], support: false, source: "ai" };
  const got = async (body: unknown) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    return requestGuide({ story: "como faço um cupom?", turns: [] }, new AbortController().signal);
  };
  it("passa inteira, só com os campos do formato", async () => {
    expect(await got({ ...reply, extra: 1 })).toEqual(reply);
    expect(await got({ ...reply, answer: "", topics: [], support: true, source: "rules" })).toEqual({ answer: "", topics: [], support: true, source: "rules" });
  });
  it("fora do formato vira erro", async () => {
    for (const bad of [{ ...reply, answer: 5 }, { ...reply, topics: "cupom" }, { ...reply, topics: [5] }, { ...reply, support: "sim" }, { ...reply, source: "x" }]) expect(await got(bad)).toEqual({ error: expect.any(String) });
  });
});
