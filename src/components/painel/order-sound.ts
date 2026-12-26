"use client";

import { createLocalStore } from "@/components/site/cart/local-store";

/* Som e notificação de pedido novo (sem arquivo de áudio: tons gerados no navegador) */

export const soundStore = createLocalStore<boolean>("rinoshop:order-sound", true, (v) => (typeof v === "boolean" ? v : null));

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx || ctx.state === "closed") ctx = new AC();
  return ctx;
}

/** Parado por qualquer motivo: no iPhone, uma ligação ou a tela bloqueada deixam "interrupted", e não "suspended" */
function wake(a: AudioContext) {
  if (a.state !== "running") void a.resume().catch(() => {});
}

/** Navegadores só liberam som depois de um toque na página: chame num clique */
export function unlockSound() {
  const a = audio();
  if (a) wake(a);
}

export const soundBlocked = () => {
  const a = audio();
  return !a || a.state !== "running";
};

/** "Plim-plim" curto e claro (duas notas, repetido duas vezes) */
export function playChime() {
  if (!soundStore.get()) return;
  const a = audio();
  if (!a) return;
  wake(a);
  const t0 = a.currentTime + 0.02;
  const notes = [
    [880, 0],
    [1318.5, 0.16],
    [880, 0.55],
    [1318.5, 0.71],
  ] as const;
  for (const [freq, at] of notes) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(0.35, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.42);
    osc.connect(gain).connect(a.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 0.45);
  }
}

export const notificationsSupported = () => typeof window !== "undefined" && "Notification" in window;

/** Notificação do sistema (útil com a aba em segundo plano). A mesma `tag` substitui o aviso anterior */
export async function notify(title: string, body: string, url = "/painel/pedidos", tag = "rinoshop-order") {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  const opts: NotificationOptions = { body, tag, icon: "/icons/icon-192.png", data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, opts);
      return;
    }
  } catch {
    /* cai no construtor abaixo */
  }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* Android sem service worker: só o som */
  }
}

/* ------------------------- push (avisos com a tela bloqueada) ------------------------- */

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && notificationsSupported();

/** iPhone/iPad fora do app instalado não recebem push: precisa "Adicionar à Tela de Início" */
export const iosNeedsInstall = () => {
  if (typeof window === "undefined") return false;
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
  return ios && !standalone;
};

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function swRegistration(): Promise<ServiceWorkerRegistration | null> {
  try {
    if (!(await navigator.serviceWorker.getRegistration())) {
      await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    }
    // a inscrição só funciona com o service worker ativo (na 1ª visita ele ainda está instalando)
    const timeout = new Promise<null>((r) => window.setTimeout(() => r(null), 10_000));
    return await Promise.race([navigator.serviceWorker.ready, timeout]);
  } catch {
    return null;
  }
}

/** Inscreve este aparelho (reaproveita a inscrição se a chave for a mesma) */
export async function subscribePush(publicKey: string): Promise<PushSubscriptionJSON | null> {
  if (!pushSupported() || Notification.permission !== "granted") return null;
  const reg = await swRegistration();
  if (!reg) return null;
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const current = sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    const same = current && current.length === key.length && current.every((b, i) => b === key[i]);
    if (!same) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return sub.toJSON();
}

/** Endpoint da inscrição de push que este aparelho já tem (sem pedir permissão) */
export async function currentPushEndpoint(): Promise<string | null> {
  if (!pushSupported() || Notification.permission !== "granted") return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return (await reg?.pushManager.getSubscription())?.endpoint ?? null;
  } catch {
    return null;
  }
}
