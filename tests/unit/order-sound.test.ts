import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* O iPhone deixa o áudio da página "interrompido" depois de uma ligação ou da tela bloqueada */
let made: Fake[];
class Fake {
  resumed = 0;
  currentTime = 0;
  destination = {};
  constructor(public state = "suspended") {
    made.push(this);
  }
  resume = async () => {
    this.resumed++;
    this.state = "running";
  };
  createOscillator = () => ({ frequency: {}, connect: (x: unknown) => x, start: () => {}, stop: () => {} });
  createGain = () => ({ gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: (x: unknown) => x });
}
const load = () => import("@/components/painel/order-sound");
beforeEach(() => {
  made = [];
  vi.resetModules();
  vi.stubGlobal("window", { AudioContext: Fake, localStorage: { getItem: () => null, setItem: () => {} } });
});
afterEach(() => vi.unstubAllGlobals());

describe("som do pedido novo", () => {
  it("o toque libera o som suspenso ou interrompido", async () => {
    const s = await load();
    expect(s.soundBlocked()).toBe(true);
    for (const state of ["suspended", "interrupted"]) {
      made[0].state = state;
      made[0].resumed = 0;
      s.unlockSound();
      expect(made[0].resumed, state).toBe(1);
      expect(s.soundBlocked()).toBe(false);
    }
    s.unlockSound();
    expect(made[0].resumed).toBe(1);
  });
  it("o alarme também tenta acordar o som interrompido", async () => {
    const s = await load();
    s.soundBlocked();
    made[0].state = "interrupted";
    s.playChime();
    expect(made[0].resumed).toBe(1);
  });
  it("som encerrado pelo navegador: começa outro, em vez de ficar mudo até recarregar", async () => {
    const s = await load();
    s.unlockSound();
    made[0].state = "closed";
    s.unlockSound();
    expect(made).toHaveLength(2);
    expect(made[0].resumed).toBe(1);
    expect(s.soundBlocked()).toBe(false);
  });
});
