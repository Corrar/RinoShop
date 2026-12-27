"use client";

import { useEffect, useSyncExternalStore } from "react";
import { inAppBrowser } from "@/lib/in-app-browser";

/* ==========================================================================
   App instalável (PWA): registra o service worker e guarda o convite de
   instalação do Chrome/Android ("beforeinstallprompt") para usar depois.
   ========================================================================== */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type IosBrowser = "safari" | "chrome";

export type InstallState = {
  /** já está aberto como app (tela inicial) */
  standalone: boolean;
  /** Chrome/Edge/Android: dá para abrir o diálogo nativo de instalação */
  canPrompt: boolean;
  /** navegador do iPhone/iPad que instala pelo "Compartilhar" (null = outro navegador ou aparelho) */
  ios: IosBrowser | null;
  /** acabou de instalar nesta visita */
  installed: boolean;
  /** aparelho, para mostrar o passo a passo certo ("unknown" no servidor) */
  device: "android" | "ios" | "desktop" | "unknown";
};

const SERVER: InstallState = { standalone: false, canPrompt: false, ios: null, installed: false, device: "unknown" };

let deferred: InstallPromptEvent | null = null;
let state: InstallState = SERVER;
let started = false;
const listeners = new Set<() => void>();

function set(patch: Partial<InstallState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const isIos = (ua: string, touchPoints: number) => /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1);

/** No iPhone e no iPad, quem instala é o Safari e, do iOS 16.4 em diante, também o Chrome */
export function iosBrowser(ua: string, touchPoints: number): IosBrowser | null {
  if (!isIos(ua, touchPoints) || inAppBrowser(ua) || !/safari/i.test(ua) || /fxios|edgios|opios/i.test(ua)) return null;
  if (!/crios/i.test(ua)) return "safari";
  // o iPad que se diz Mac não conta a versão: mostra, e os passos dizem o que fazer se a opção não aparecer
  const os = / OS (\d+)_(\d+)/.exec(ua);
  return !os || Number(os[1]) > 16 || (Number(os[1]) === 16 && Number(os[2]) >= 4) ? "chrome" : null;
}

function detect(): InstallState {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  const ua = navigator.userAgent;
  const ios = iosBrowser(ua, navigator.maxTouchPoints);
  const device = isIos(ua, navigator.maxTouchPoints) ? "ios" : /android/i.test(ua) ? "android" : "desktop";
  return { standalone, canPrompt: Boolean(deferred), ios, installed: false, device };
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  state = detect();
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // nós mostramos o convite no momento certo
    deferred = e as InstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    set({ canPrompt: false, installed: true });
  });
  window.matchMedia("(display-mode: standalone)").addEventListener("change", (e) => set({ standalone: e.matches }));
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot() {
  start();
  return state;
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
}

/** Abre o diálogo nativo de instalação. Devolve true se a pessoa aceitou. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  set({ canPrompt: false });
  await e.prompt();
  const choice = await e.userChoice.catch(() => ({ outcome: "dismissed" as const }));
  return choice.outcome === "accepted";
}

/** Montado uma vez no layout raiz: registra o service worker (só em produção). */
export function PwaRegister() {
  useEffect(() => {
    start();
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        /* sem service worker o site funciona igual, só sem a tela offline */
      });
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
