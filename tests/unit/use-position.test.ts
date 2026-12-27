import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEND_EVERY_MS, STALE_FIX_MS, createSharer, nextSend, replyOf, type Fix, type SharerEnv } from "@/components/motoboy-app/use-position";

/* Quando a posição sai do celular do entregador e quando para. Tudo com GPS, rede e relógio de mentira. */

const base = { visible: true, fixAt: 1_000, sentFixAt: null, sentAt: null, busy: false, now: 1_000, urgent: false };

describe("nextSend: quando enviar", () => {
  it("o primeiro ponto vai na hora", () => expect(nextSend(base)).toBe(0));
  it("sem ponto, com a tela escondida ou com um envio no ar, não envia", () => {
    expect(nextSend({ ...base, fixAt: null })).toBeNull();
    expect(nextSend({ ...base, visible: false })).toBeNull();
    expect(nextSend({ ...base, busy: true })).toBeNull();
  });
  it("depois de um envio, espera completar 15 segundos", () => {
    const s = { ...base, sentAt: 1_000, sentFixAt: 1_000, fixAt: 5_000, now: 5_000 };
    expect(nextSend(s)).toBe(SEND_EVERY_MS - 4_000);
    expect(nextSend({ ...s, now: 1_000 + SEND_EVERY_MS })).toBe(0);
  });
  it("não reenvia o mesmo ponto como se fosse novo", () => expect(nextSend({ ...base, sentAt: 1_000, sentFixAt: 1_000, now: 90_000 })).toBeNull());
  it("ponto velho demais não vai com a hora de agora", () => expect(nextSend({ ...base, now: 1_000 + STALE_FIX_MS + 1 })).toBeNull());
  it("ao voltar para a tela, não espera os 15 segundos", () => expect(nextSend({ ...base, sentAt: 1_000, sentFixAt: 1_000, fixAt: 3_000, now: 3_000, urgent: true })).toBe(0));
});

describe("replyOf: o que fazer com a resposta", () => {
  it("só a recusa da nossa rota para tudo", () => {
    expect(replyOf(200, { ok: true })).toBe("ok");
    expect(replyOf(401, { error: "unauthorized" })).toBe("stop");
    expect(replyOf(409, { error: "stopped" })).toBe("stop");
  });
  it("rede de hotel, excesso e servidor fora são passageiros", () => {
    expect(replyOf(200, null)).toBe("retry");
    expect(replyOf(401, null)).toBe("retry");
    expect(replyOf(429, { error: "x" })).toBe("retry");
    expect(replyOf(500, null)).toBe("retry");
  });
});

/** celular de mentira */
function phone(over: Partial<SharerEnv> = {}) {
  const watchers = new Map<number, { ok: (f: Fix) => void; fail: (code: number) => void }>();
  const calls: string[] = [];
  let seq = 0;
  let visible = true;
  let wake: () => void = () => {};
  const env: SharerEnv = {
    supported: () => true,
    permission: async () => "granted",
    visible: () => visible,
    now: () => Date.now(),
    watch: (ok, fail) => {
      watchers.set(++seq, { ok, fail });
      calls.push("watch");
      return seq;
    },
    unwatch: (id) => void watchers.delete(id),
    listen: (fn) => {
      wake = fn;
    },
    start: async (id) => (calls.push(`start ${id}`), { ok: true, message: "" }),
    stop: async (id) => (calls.push(`stop ${id}`), { ok: true, message: "" }),
    send: async (id, f) => (calls.push(`send ${id} ${f.lat}`), "ok"),
    ...over,
  };
  const s = createSharer(env);
  return {
    s,
    calls,
    watchers,
    sends: () => calls.filter((c) => c.startsWith("send")),
    async fix(lat = 1, accuracy = 10) {
      for (const w of [...watchers.values()]) w.ok({ lat, lng: 2, accuracy });
      await vi.advanceTimersByTimeAsync(0);
    },
    async fail(code: number) {
      for (const w of [...watchers.values()]) w.fail(code);
      await vi.advanceTimersByTimeAsync(0);
    },
    async show(v: boolean) {
      visible = v;
      wake();
      await vi.advanceTimersByTimeAsync(0);
    },
    async online() {
      wake();
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

describe("o compartilhamento", () => {
  beforeEach(() => void vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => void vi.useRealTimers());

  it("só avisa o servidor depois do primeiro ponto, e aí envia", async () => {
    const p = phone();
    expect(p.watchers.size).toBe(0);
    p.s.turnOn("a");
    expect(p.calls).toEqual(["watch"]);
    await p.fix(1);
    expect(p.calls).toEqual(["watch", "start a", "send a 1"]);
    expect(p.s.get()).toMatchObject({ orderId: "a", live: true, issue: null, sentAt: 1_000_000 });
  });

  it("envia no máximo a cada 15 s, sempre o ponto mais novo", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    for (let i = 2; i <= 5; i++) {
      await vi.advanceTimersByTimeAsync(3_000);
      await p.fix(i);
    }
    expect(p.sends()).toEqual(["send a 1"]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(p.sends()).toEqual(["send a 1", "send a 5"]);
  });

  it("escondida, solta o GPS; ao voltar, pega ponto novo e envia na hora", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await p.fix(2);
    await p.show(false);
    expect(p.watchers.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(p.sends()).toEqual(["send a 1"]);
    await p.show(true);
    expect(p.watchers.size).toBe(1);
    expect(p.sends()).toEqual(["send a 1"]); // o ponto velho não vai com hora nova
    await p.fix(3);
    expect(p.sends()).toEqual(["send a 1", "send a 3"]);
  });

  it("parado no lugar, pede um ponto novo em vez de repetir o velho", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await vi.advanceTimersByTimeAsync(STALE_FIX_MS + SEND_EVERY_MS);
    expect(p.watchers.size).toBe(1);
    expect(p.calls.filter((c) => c === "watch").length).toBeGreaterThan(1);
    expect(p.sends()).toHaveLength(1);
  });

  it("ligar num pedido desliga o outro, com um observador só", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    p.s.turnOn("b");
    await p.fix(2);
    expect(p.watchers.size).toBe(1);
    expect(p.s.get().orderId).toBe("b");
    await vi.advanceTimersByTimeAsync(20_000);
    await p.fix(3);
    expect(p.sends()).toEqual(["send a 1", "send b 2", "send b 3"]);
  });

  it("desligar para na hora e avisa o servidor", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await p.s.turnOff("a");
    expect(p.watchers.size).toBe(0);
    expect(p.calls.at(-1)).toBe("stop a");
    expect(p.s.get().orderId).toBeNull();
    // a lista ainda não recarregou e diz que está ligado: não religa sozinho
    await p.s.resume("a");
    expect(p.watchers.size).toBe(0);
  });

  it("desligar antes do primeiro ponto chegar não liga depois", async () => {
    let free: (r: { ok: boolean; message: string }) => void = () => {};
    const p = phone({ start: () => new Promise((r) => (free = r)) });
    p.s.turnOn("a");
    await p.fix(1);
    const off = p.s.turnOff("a");
    free({ ok: true, message: "" });
    await off;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(p.sends()).toEqual([]);
    // o "ligar" que estava no ar chega antes do "desligar"
    expect(p.calls.at(-1)).toBe("stop a");
  });

  it("sem internet para desligar: conta a verdade e tenta de novo quando ela volta", async () => {
    let net = false;
    const stop = vi.fn(async () => (net ? { ok: true, message: "" } : null));
    const p = phone({ stop });
    p.s.turnOn("a");
    await p.fix(1);
    await p.s.turnOff("a");
    expect(p.watchers.size).toBe(0);
    expect(p.s.get().unsaved).toBe("a");
    net = true;
    await p.online();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(p.s.get().unsaved).toBeNull();
  });

  it("ao sair da tela solta o GPS sem desligar no servidor; ao voltar, continua", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    p.s.leave("b"); // outro cartão saiu: nada muda
    expect(p.watchers.size).toBe(1);
    p.s.leave("a");
    expect(p.watchers.size).toBe(0);
    expect(p.calls).not.toContain("stop a");
    await p.s.resume("a");
    await p.fix(2);
    expect(p.calls.filter((c) => c === "start a")).toHaveLength(1);
    expect(p.sends()).toEqual(["send a 1", "send a 2"]);
  });

  it("ao reabrir o app, não pede a permissão sem o toque", async () => {
    const p = phone({ permission: async () => "prompt" });
    await p.s.resume("a");
    expect(p.watchers.size).toBe(0);
    expect(p.s.get()).toMatchObject({ orderId: null, issue: null, waiting: "a" });
    p.s.turnOn("a", true);
    expect(p.watchers.size).toBe(1);
    expect(p.s.get().waiting).toBeNull();
  });

  it("sair da tela enquanto confere a permissão não deixa o GPS ligado", async () => {
    const p = phone();
    const r = p.s.resume("a");
    p.s.leave("a");
    await r;
    expect(p.watchers.size).toBe(0);
  });

  it("servidor recusou: para e guarda de qual pedido foi", async () => {
    const p = phone({ send: async () => "stop" });
    p.s.turnOn("a");
    await p.fix(1);
    expect(p.watchers.size).toBe(0);
    expect(p.s.get()).toMatchObject({ orderId: null, issue: { orderId: "a", kind: "refused" } });
    await p.s.resume("a");
    expect(p.watchers.size).toBe(0);
  });

  it("o servidor não deixou ligar: mostra o motivo dele", async () => {
    const p = phone({ start: async () => ({ ok: false, message: "Este pedido já foi entregue." }) });
    p.s.turnOn("a");
    await p.fix(1);
    expect(p.watchers.size).toBe(0);
    expect(p.sends()).toEqual([]);
    expect(p.s.get().issue).toEqual({ orderId: "a", kind: "refused", text: "Este pedido já foi entregue." });
  });

  it("permissão negada: para, sem ligar no servidor", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fail(1);
    expect(p.watchers.size).toBe(0);
    expect(p.calls).toEqual(["watch"]);
    expect(p.s.get()).toMatchObject({ orderId: null, issue: { orderId: "a", kind: "denied" } });
  });

  it("continuar depois de reabrir e negar a permissão apaga o que ficou no servidor", async () => {
    const p = phone();
    p.s.turnOn("a", true);
    await p.fail(1);
    expect(p.calls).toEqual(["watch", "stop a"]);
  });

  it("permissão tirada no meio: apaga também no servidor", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await p.fail(1);
    expect(p.calls.at(-1)).toBe("stop a");
    expect(p.s.get().issue?.kind).toBe("denied");
  });

  it("sem sinal de GPS ou ponto muito impreciso: avisa, não envia e segue tentando", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fail(2);
    expect(p.s.get()).toMatchObject({ orderId: "a", issue: { kind: "no_gps" } });
    await p.fix(1, 5_000);
    expect(p.s.get().issue?.kind).toBe("rough");
    expect(p.sends()).toEqual([]);
    await p.fix(2);
    expect(p.s.get().issue).toBeNull();
    expect(p.sends()).toEqual(["send a 2"]);
  });

  it("aparelho sem localização", () => {
    const p = phone({ supported: () => false });
    p.s.turnOn("a");
    expect(p.watchers.size).toBe(0);
    expect(p.s.get().issue?.kind).toBe("unsupported");
  });

  it("sem internet: um aviso só, tenta a cada 15 s e logo que ela volta", async () => {
    let net = false;
    const send = vi.fn(async () => (net ? ("ok" as const) : ("retry" as const)));
    const p = phone({ send });
    p.s.turnOn("a");
    await p.fix(1);
    expect(p.s.get().issue?.kind).toBe("offline");
    const seen = vi.fn();
    p.s.subscribe(seen);
    await vi.advanceTimersByTimeAsync(5_000);
    await p.fix(2);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(seen).not.toHaveBeenCalled();
    net = true;
    await p.fix(3);
    await p.online();
    expect(send).toHaveBeenCalledTimes(3);
    expect(p.s.get()).toMatchObject({ issue: null, live: true });
  });
});
