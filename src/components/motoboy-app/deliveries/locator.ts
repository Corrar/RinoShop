import type { Point } from "@/lib/distance";
import { choiceStore, toldStore } from "../accept-store";
import { gps } from "../gps";
import type { Fix } from "../nav/ride";

/* A posição da pessoa no próprio mapa. É separada do "Mostrar onde estou ao cliente": daqui nada vai para a loja nem
   para o cliente. O ponto vive na memória; no aparelho ficam só as escolhas. */

/** erro em metros a partir do qual o ponto atrapalha: a moto pularia de rua e a rota seria pedida à toa */
export const ROUGH_M = 100;
const OLD_MS = 120_000;
const DENIED = 1;

export type LocatorState = {
  status: "checking" | "off" | "finding" | "on";
  fix: Fix | null;
  issue: "denied" | "unsupported" | "no_gps" | "rough" | null;
};
export const CHECKING: LocatorState = { status: "checking", fix: null, issue: null };
const OFF: LocatorState = { status: "off", fix: null, issue: null };

/** Com a rota ligada (`ways`), a posição sai do aparelho. Sem o aviso aceito, ela não chega ao mapa nem à rota. "checking" passa: não tem ponto, e ao abrir a tela o aceite ainda não foi lido */
export const usable = (me: LocatorState, ways: boolean, told: boolean): LocatorState => (told || !ways || !(me.fix || me.status === "finding") ? me : OFF);

/** o que o aparelho disser: rumo e velocidade faltam em muitos, e parado */
type Reading = Point & { accuracy: number; heading?: number | null; speed?: number | null; at?: number };

export type LocatorEnv = {
  supported: () => boolean;
  permission: () => Promise<"granted" | "prompt" | "denied">;
  visible: () => boolean;
  watch: (ok: (f: Reading) => void, fail: (code: number) => void) => number;
  unwatch: (id: number) => void;
  /** a tela apareceu ou sumiu; devolve como parar */
  listen: (wake: () => void) => () => void;
  /** a pessoa já ligou aqui antes */
  wanted: () => boolean;
  remember: (on: boolean) => void;
};

export function createLocator(env: LocatorEnv) {
  let state = CHECKING;
  let on = false;
  let watchId: number | null = null;
  let fixAt = 0;
  let opening = 0;
  let screens = 0;
  const listeners = new Set<() => void>();

  function set(patch: Partial<LocatorState>) {
    if ((Object.keys(patch) as (keyof LocatorState)[]).every((k) => state[k] === patch[k])) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }
  function unwatch() {
    if (watchId !== null) env.unwatch(watchId);
    watchId = null;
  }
  function watch() {
    if (watchId === null && env.visible()) watchId = env.watch(onFix, onFail);
  }
  function onFix({ lat, lng, accuracy, heading, speed, at }: Reading) {
    if (!on) return;
    if (!(accuracy <= ROUGH_M)) return state.fix ? undefined : set({ issue: "rough" });
    fixAt = Date.now();
    // parou: quem navega precisa saber, mesmo no mesmo ponto
    if (state.fix?.lat === lat && state.fix.lng === lng && (state.fix.speed ?? 0) === (speed ?? 0)) return set({ issue: null });
    set({ status: "on", fix: { lat, lng, accuracy, heading: heading ?? null, speed: speed ?? null, at: at ?? fixAt }, issue: null });
  }
  function onFail(code: number) {
    if (!on) return;
    if (code === DENIED) {
      on = false;
      unwatch();
      return set({ status: "off", fix: null, issue: "denied" });
    }
    if (!state.fix || Date.now() - fixAt > OLD_MS) set({ status: "finding", fix: null, issue: "no_gps" });
  }
  function begin() {
    on = true;
    set({ status: "finding", fix: null, issue: null });
    watch();
  }

  return {
    get: () => state,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** a tela abriu. Só liga sozinho para quem já ligou aqui, e sem o navegador perguntar de novo */
    open() {
      const mine = ++opening;
      let closed = false;
      screens++;
      const stop = env.listen(() => (env.visible() ? on && watch() : unwatch()));
      if (on) return close;
      if (!env.wanted() || !env.supported()) set({ status: "off" });
      else
        void env.permission().catch(() => "prompt" as const).then((p) => {
          if (mine !== opening || on) return;
          if (p === "granted") begin();
          else set({ status: "off" });
        });
      return close;
      function close() {
        if (closed) return;
        closed = true;
        stop();
        // outra tela ainda usa a posição
        if (--screens) return;
        opening++;
        on = false;
        unwatch();
        set(CHECKING);
      }
    },
    /** o toque: é aqui que o navegador pede a permissão */
    turnOn() {
      if (!env.supported()) return set({ status: "off", issue: "unsupported" });
      env.remember(true);
      if (!on) begin();
    },
    turnOff() {
      on = false;
      env.remember(false);
      unwatch();
      set({ status: "off", fix: null, issue: null });
    },
  };
}
export type Locator = ReturnType<typeof createLocator>;

export { toldStore };

/** `keep`: onde a escolha fica; a página de teste do mapa não guarda nada */
export const browserLocator = (keep: Pick<LocatorEnv, "wanted" | "remember"> = { wanted: choiceStore.get, remember: choiceStore.set }) =>
  createLocator({
    supported: () => "geolocation" in navigator,
    permission: gps.permission,
    visible: () => document.visibilityState === "visible",
    watch: gps.watch,
    unwatch: gps.unwatch,
    listen: (wake) => {
      document.addEventListener("visibilitychange", wake);
      return () => document.removeEventListener("visibilitychange", wake);
    },
    ...keep,
  });

/** Um por página: o aceite do "Navegar" liga a posição no próprio toque */
export const riderLocator = browserLocator();
