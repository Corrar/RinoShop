import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: { data: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: { id: number; ms: number }[] = [];
  constructor() {
    workers.push(this);
  }
  postMessage(m: { id: number; ms: number }) {
    this.sent.push(m);
  }
}
const load = async () => (await import("@/lib/steady")).steadyTimeout;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  workers = [];
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("espera que não atrasa com a janela escondida", () => {
  it("toca quando o worker avisa, uma vez só, sem esperar o relógio da página", async () => {
    const f = vi.fn();
    (await load())(f, 8000);
    const [w] = workers;
    expect(w.sent[0].ms).toBe(8000);
    w.onmessage!({ data: w.sent[0].id });
    expect(f).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    w.onmessage!({ data: w.sent[0].id });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("cancelada não toca, e um worker serve para todas", async () => {
    const steady = await load();
    const [a, b] = [vi.fn(), vi.fn()];
    steady(a, 100)();
    steady(b, 100);
    workers[0].sent.forEach(({ id }) => workers[0].onmessage!({ data: id }));
    vi.advanceTimersByTime(200);
    expect([a.mock.calls.length, b.mock.calls.length, workers.length]).toEqual([0, 1, 1]);
  });
  it("sem worker, o relógio da página dá conta", async () => {
    vi.stubGlobal("Worker", class { constructor() { throw new Error("bloqueado"); } });
    const f = vi.fn();
    (await load())(f, 100);
    vi.advanceTimersByTime(100);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
