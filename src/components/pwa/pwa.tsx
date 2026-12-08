"use client";

import { useEffect, useSyncExternalStore } from "react";

/* ==========================================================================
   App instalável (PWA): registra o service worker e guarda o convite de
   instalação do Chrome/Android ("beforeinstallprompt") para usar depois.
   ========================================================================== */

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallState = {
  /** já está aberto como app (tela inicial) */
  standalone: boolean;
  /** Chrome/Edge/Android: dá para abrir o diálogo nativo de instalação */
  canPrompt: boolean;
  /** Safari no iPhone/iPad: só dá para instalar pelo "Compartilhar" */
  ios: boolean;
  /** acabou de instalar nesta visita */
  installed: boolean;
  /** aparelho, para mostrar o passo a passo certo ("unknown" no servidor) */
  device: "android" | "ios" | "desktop" | "unknown";
};

const SERVER: InstallState = { standalone: false, canPrompt: false, ios: false, installed: false, device: "unknown" };

let deferred: InstallPromptEvent | null = null;
let state: InstallState = SERVER;
let started = false;
const listeners = new Set<() => void>();

function set(patch: Partial<InstallState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function detect(): InstallState {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  const ua = navigator.userAgent;
  const iosDevice = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  // no iOS só o Safari instala (Chrome/Firefox de iPhone não oferecem)
  const ios = iosDevice && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
  const device = iosDevice ? "ios" : /android/i.test(ua) ? "android" : "desktop";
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
