import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOVING_EVERY_MS, QUIET_MS, SEND_EVERY_MS, STALE_FIX_MS, createSharer, nextSend, replyOf, type Fix, type SharerEnv } from "@/components/motoboy-app/use-position";

/* Quando a posição sai do celular do entregador e quando para. Tudo com GPS, rede e relógio de mentira. */

const base = { visible: true, fixAt: 1_000, sentFixAt: null, sentAt: null, busy: false, now: 1_000, urgent: false, moved: false };

describe("nextSend: quando enviar", () => {
  it("o primeiro ponto vai na hora", () => expect(nextSend(base)).toBe(0));
  it("sem ponto, com a tela escondida ou com um envio no ar, não envia", () => {
    expect(nextSend({ ...base, fixAt: null })).toBeNull();
    expect(nextSend({ ...base, visible: false })).toBeNull();
    expect(nextSend({ ...base, busy: true })).toBeNull();
  });
  it("parado: espera completar 15 segundos", () => {
    const s = { ...base, sentAt: 1_000, sentFixAt: 1_000, fixAt: 5_000, now: 5_000 };
    expect(nextSend(s)).toBe(SEND_EVERY_MS - 4_000);
    expect(nextSend({ ...s, now: 1_000 + SEND_EVERY_MS })).toBe(0);
  });
  it("andou 25 m: espera só 5 segundos", () => {
    const s = { ...base, sentAt: 1_000, sentFixAt: 1_000, fixAt: 3_000, now: 3_000, moved: true };
    expect(nextSend(s)).toBe(MOVING_EVERY_MS - 2_000);
    expect(nextSend({ ...s, now: 1_000 + MOVING_EVERY_MS })).toBe(0);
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
  /** o que o GPS quieto responde quando alguém pede uma leitura */
  let answer: (() => void) | null = null;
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
    fresh: () => {
      calls.push("fresh");
      answer?.();
    },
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
    onAsk: (fn: () => void) => void (answer = fn),
    async fix(lat = 1, accuracy = 10, at = Date.now()) {
      for (const w of [...watchers.values()]) w.ok({ lat, lng: 2, accuracy, at });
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

  it("parado, envia a cada 15 s, sempre o ponto mais novo", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    for (let i = 1; i <= 4; i++) {
      await vi.advanceTimersByTimeAsync(3_000);
      await p.fix(1 + i * 0.00001); // cerca de 1 m
    }
    expect(p.sends()).toEqual(["send a 1"]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(p.sends()).toEqual(["send a 1", "send a 1.00004"]);
  });

  /** um ponto por segundo, `step` metros entre um e outro */
  const drive = async (p: ReturnType<typeof phone>, seconds: number, step: number, accuracy = 10, from = 1) => {
    for (let i = 1; i <= seconds; i++) {
      await vi.advanceTimersByTimeAsync(1_000);
      await p.fix(from + (i * step) / 111_195, accuracy);
    }
  };
  it("de moto (10 m por segundo): um envio a cada 5 segundos", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await drive(p, 30, 10);
    expect(p.sends()).toHaveLength(7);
  });
  it("devagar (3 m por segundo): espera os 25 metros", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await drive(p, 8, 3);
    expect(p.sends()).toHaveLength(1);
    await drive(p, 1, 3, 10, 1 + 24 / 111_195);
    expect(p.sends()).toHaveLength(2);
  });
  it("ponto que pula dentro do próprio erro não conta como andar", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1, 80);
    await drive(p, 10, 6, 80);
    expect(p.sends()).toHaveLength(1);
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

  it("voltou do Maps no mesmo lugar, 6 s depois: envia na hora mesmo sem ter andado", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await p.show(false);
    await vi.advanceTimersByTimeAsync(6_000);
    await p.show(true);
    await p.fix(1);
    expect(p.sends()).toEqual(["send a 1", "send a 1"]);
  });

  it("parado no lugar, pede um ponto novo em vez de repetir o velho", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1);
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(p.calls.filter((c) => c === "watch" || c === "fresh")).toEqual(["watch", "fresh"]);
    expect(p.sends()).toHaveLength(1);
    await p.fix(1);
    await vi.advanceTimersByTimeAsync(SEND_EVERY_MS - QUIET_MS);
    expect(p.sends()).toHaveLength(2);
  });

  it("GPS quieto por 60 segundos no semáforo: quatro envios, cada um com leitura nova", async () => {
    const ages: number[] = [];
    const p = phone({ send: async (_id, f) => (ages.push(Date.now() - f.at), "ok") });
    p.onAsk(() => void setTimeout(() => void p.fix(1), 800));
    p.s.turnOn("a");
    await p.fix(1);
    ages.length = 0;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ages).toHaveLength(4);
    // continua no compasso: a leitura não vai ficando mais velha a cada envio
    await vi.advanceTimersByTimeAsync(120_000);
    expect(ages).toHaveLength(12);
    expect(Math.max(...ages)).toBeLessThan(4_000);
  });

  it("quem pede e não recebe, ou recebe a leitura de antes, não reenvia o ponto velho", async () => {
    const p = phone();
    p.s.turnOn("a");
    const t = Date.now();
    await p.fix(1);
    await vi.advanceTimersByTimeAsync(60_000);
    p.onAsk(() => void p.fix(1, 10, t));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(p.sends()).toHaveLength(1);
    expect(p.calls.filter((c) => c === "fresh").length).toBeGreaterThan(6);
  });

  it("ao ligar, a leitura guardada já velha não vai: pede outra na hora, uma vez", async () => {
    const p = phone();
    p.s.turnOn("a");
    await p.fix(1, 10, Date.now() - 25_000);
    await p.fix(1, 10, Date.now() - 25_000);
    expect(p.calls).toEqual(["watch", "fresh"]);
    await p.fix(2);
    expect(p.sends()).toEqual(["send a 2"]);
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

  describe("ligar sozinho para quem já aceitou", () => {
    it("com a permissão dada, liga; no servidor também", async () => {
      const p = phone();
      await p.s.auto("a", false);
      await p.fix(1);
      expect(p.calls).toEqual(["watch", "start a", "send a 1"]);
    });
    it("se o celular vai perguntar de novo, espera o toque; negada, não insiste", async () => {
      const ask = phone({ permission: async () => "prompt" });
      await ask.s.auto("a", false);
      expect(ask.s.get()).toMatchObject({ orderId: null, waiting: "a" });
      const no = phone({ permission: async () => "denied" });
      await no.s.auto("a", false);
      expect(no.s.get()).toMatchObject({ orderId: null, waiting: null, issue: null });
      expect([...ask.calls, ...no.calls]).toEqual([]);
    });
    it("entregou enquanto esperava o toque: a espera some", async () => {
      const p = phone({ permission: async () => "prompt" });
      await p.s.auto("a", false);
      p.s.leave("a");
      expect(p.s.get().waiting).toBeNull();
    });
    it("desligou neste pedido: não religa sozinho", async () => {
      const p = phone();
      p.s.turnOn("a");
      await p.fix(1);
      await p.s.turnOff("a");
      await p.s.auto("a", true);
      expect(p.watchers.size).toBe(0);
    });
    it("passou a navegar até outro cliente: troca; o mesmo pedido não recomeça", async () => {
      const p = phone();
      p.s.turnOn("a");
      await p.fix(1);
      await p.s.auto("a", true);
      expect(p.calls.filter((c) => c === "watch")).toHaveLength(1);
      await p.s.auto("b", false);
      await p.fix(2);
      expect(p.s.get().orderId).toBe("b");
      expect(p.calls).toContain("start b");
    });
    it("a lista que ainda dizia ligado no outro não passa na frente", async () => {
      const p = phone();
      await Promise.all([p.s.auto("b", false), p.s.resume("a")]);
      expect(p.s.get().orderId).toBe("b");
    });
    it("saiu da navegação enquanto conferia a permissão: não liga", async () => {
      const p = phone();
      const r = p.s.auto("a", false);
      p.s.calm("a");
      await r;
      expect(p.watchers.size).toBe(0);
    });
  });
});
