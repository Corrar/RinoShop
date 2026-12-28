/** Moto parada: o observador do GPS pode não avisar nada, então ligar o compartilhamento pede também uma leitura na hora. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserEnv } from "@/components/motoboy-app/use-position";

afterEach(() => vi.unstubAllGlobals());
const at = (latitude: number) => ({ coords: { latitude, longitude: -50.72, accuracy: 10 } });

function gps(state: string) {
  const g = { watch: (() => {}) as (p: unknown) => void, now: (() => {}) as (p: unknown) => void };
  const geolocation = {
    watchPosition: vi.fn((ok: (p: unknown) => void) => ((g.watch = ok), 7)),
    getCurrentPosition: vi.fn((ok: (p: unknown) => void) => void (g.now = ok)),
    clearWatch: vi.fn(),
  };
  vi.stubGlobal("navigator", { geolocation, permissions: { query: async () => ({ state }) } });
  const none = async () => ({ ok: true, message: "" });
  return { g, geolocation, env: browserEnv({ start: none, stop: none }) };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("leitura na hora", () => {
  it("não lê nada antes de ligar; ao ligar, aceita uma leitura de até 30 segundos", async () => {
    const { g, geolocation, env } = gps("granted");
    await settle();
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    const ok = vi.fn();
    env.watch(ok, vi.fn());
    await settle();
    expect(geolocation.getCurrentPosition.mock.calls[0]).toMatchObject([expect.any(Function), expect.any(Function), { maximumAge: 30_000 }]);
    g.now(at(-21.7));
    expect(ok).toHaveBeenCalledWith({ lat: -21.7, lng: -50.72, accuracy: 10, at: expect.any(Number) });
  });
  it("desligou antes de a leitura chegar: ela é jogada fora", async () => {
    const { g, env } = gps("granted");
    const ok = vi.fn();
    const id = env.watch(ok, vi.fn());
    await settle();
    env.unwatch(id);
    g.now(at(-21.7));
    expect(ok).not.toHaveBeenCalled();
  });
  it("o observador já avisou: a leitura guardada, mais velha, não passa por cima", async () => {
    const { g, env } = gps("granted");
    const ok = vi.fn();
    env.watch(ok, vi.fn());
    await settle();
    g.watch(at(-21.8));
    g.now(at(-21.7));
    expect(ok).toHaveBeenCalledTimes(1);
  });
  it("sem permissão ainda: só o observador pergunta, para o celular não perguntar duas vezes", async () => {
    const { geolocation, env } = gps("prompt");
    env.watch(vi.fn(), vi.fn());
    await settle();
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});
