import { afterEach, describe, expect, it, vi } from "vitest";
import { readDeliveries } from "@/components/equipe/delivery-live";
import { refreshWhenReachable } from "@/components/painel/poll-outcome";

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const offline = async () => {
  throw new TypeError("Failed to fetch");
};
afterEach(() => vi.unstubAllGlobals());

describe("entregas do entregador na rua", () => {
  const ask = (fetch: () => Promise<Response>) => {
    vi.stubGlobal("fetch", fetch);
    return readDeliveries("loja-a");
  };
  it("sem sinal, servidor fora ou rede que responde outra coisa: não há lista nova, a da tela fica", async () => {
    expect(await ask(offline)).toBeNull();
    expect(await ask(async () => json({}, 503))).toBeNull();
    expect(await ask(async () => json({ oi: 1 }))).toBeNull();
    // 404 da rede do hotel não tira ninguém da equipe
    expect(await ask(async () => json({}, 404))).toBeNull();
    expect(await ask(async () => ({ ok: true, status: 200, json: async () => JSON.parse("<html>") }) as Response)).toBeNull();
  });
  it("com sinal: a lista de agora; sessão encerrada ou fora da equipe: a página decide para onde ir", async () => {
    const lists = { open: [], done: [{ id: "a" }] };
    expect(await ask(async () => json(lists))).toEqual(lists);
    expect(await ask(async () => json({ error: "unauthorized" }, 401))).toBe("out");
    expect(await ask(async () => json({ error: "no_access" }, 404))).toBe("out");
  });
});

describe("atualizar a página só com rede (sem ela, o Next troca a página pela de sem conexão)", () => {
  const run = async (fetch: () => Promise<Response>) => {
    vi.stubGlobal("fetch", vi.fn(fetch));
    const refresh = vi.fn();
    const ok = await refreshWhenReachable(refresh);
    return [ok, refresh.mock.calls.length];
  };
  it("o servidor respondeu: atualiza uma vez", async () => expect(await run(async () => json({ ok: true }))).toEqual([true, 1]));
  it("sem rede, servidor fora ou outra página no lugar: não atualiza", async () => {
    expect(await run(offline)).toEqual([false, 0]);
    expect(await run(async () => json({ ok: false }, 503))).toEqual([false, 0]);
    expect(await run(async () => json({ portal: true }))).toEqual([false, 0]);
  });
});
