import { createLocalStore } from "@/components/site/cart/local-store";
import type { Point } from "@/lib/distance";

/* A posição da pessoa no próprio mapa. É separada do "Mostrar onde estou ao cliente": daqui nada vai para a loja nem
   para o cliente. O ponto vive na memória; no aparelho ficam só as escolhas. */

/** erro em metros a partir do qual o ponto atrapalha: a moto pularia de rua e a rota seria pedida à toa */
export const ROUGH_M = 100;
const OLD_MS = 120_000;
const DENIED = 1;

export type LocatorState = {
  status: "checking" | "off" | "finding" | "on";
  fix: Point | null;
  issue: "denied" | "unsupported" | "no_gps" | "rough" | null;
};
export const CHECKING: LocatorState = { status: "checking", fix: null, issue: null };
const OFF: LocatorState = { status: "off", fix: null, issue: null };

/** mapa na tela; null = ainda não se sabe */
export type Engine = "google" | "osm" | null;
/** Os termos do Google exigem avisar antes do primeiro envio. Sem o aviso aceito, a posição não chega ao mapa dele nem à rota */
export const usable = (me: LocatorState, engine: Engine, told: boolean): LocatorState => (told || engine === "osm" || !(me.fix || me.status === "finding" || me.status === "checking") ? me : OFF);

export type LocatorEnv = {
  supported: () => boolean;
  permission: () => Promise<"granted" | "prompt" | "denied">;
  visible: () => boolean;
  watch: (ok: (f: Point & { accuracy: number }) => void, fail: (code: number) => void) => number;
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
  function onFix({ lat, lng, accuracy }: Point & { accuracy: number }) {
    if (!on) return;
    if (!(accuracy <= ROUGH_M)) return state.fix ? undefined : set({ issue: "rough" });
    fixAt = Date.now();
    if (state.fix?.lat === lat && state.fix.lng === lng) return set({ issue: null });
    set({ status: "on", fix: { lat, lng }, issue: null });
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
      const stop = env.listen(() => (env.visible() ? on && watch() : unwatch()));
      if (!env.wanted() || !env.supported()) set({ status: "off" });
      else
        void env.permission().catch(() => "prompt" as const).then((p) => {
          if (mine !== opening || on) return;
          if (p === "granted") begin();
          else set({ status: "off" });
        });
      return () => {
        opening++;
        on = false;
        stop();
        unwatch();
        set(CHECKING);
      };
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

const flag = (key: string) => createLocalStore<boolean>(key, false, (v) => (typeof v === "boolean" ? v : null));
const choice = flag("vt-entrega-minha-posicao");
/** leu e aceitou que a posição vai ao Google para traçar a rota */
export const toldStore = flag("vt-entrega-aviso-google");

export const browserLocator = () =>
  createLocator({
    supported: () => "geolocation" in navigator,
    permission: async () => (navigator.permissions?.query ? (await navigator.permissions.query({ name: "geolocation" })).state : "prompt"),
    visible: () => document.visibilityState === "visible",
    watch: (ok, fail) =>
      navigator.geolocation.watchPosition(
        ({ coords: c }) => ok({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }),
        (e) => fail(e.code),
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 5_000 },
      ),
    unwatch: (id) => navigator.geolocation.clearWatch(id),
    listen: (wake) => {
      document.addEventListener("visibilitychange", wake);
      return () => document.removeEventListener("visibilitychange", wake);
    },
    wanted: choice.get,
    remember: choice.set,
  });
