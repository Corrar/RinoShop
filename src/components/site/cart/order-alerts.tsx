"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellRing } from "lucide-react";
import { alertsStore, deviceState, switchPush, type PushActions } from "@/components/site/push-toggle";
import { cn } from "@/lib/utils";

/* Avisos do pedido ligados no mesmo toque de "Enviar pedido". O pedido nunca espera por eles: a pergunta do
   navegador corre ao lado do envio, e só a abertura do WhatsApp da loja (que cobre a tela) aguarda um instante. */

export { alertsStore };

/** ask = ainda não respondeu; on = este aparelho já permitiu; null = bloqueado, sem avisos ou iPhone fora do app */
export type AlertsLine = "ask" | "on" | null;
export const alertsLine = (): AlertsLine => (deviceState() !== "off" ? null : Notification.permission === "granted" ? "on" : "ask");

const never = () => () => {};
/** A linha da sacola agora. A resposta pode mudar com a sacola aberta: é lida a cada desenho da tela */
export const useAlertsLine = (): AlertsLine => useSyncExternalStore(never, alertsLine, () => null);

/** O que a pessoa vai receber, com as palavras da tela do pedido */
export function alertsSteps({ mode, service = false, booked = false }: { mode: string | null; service?: boolean; booked?: boolean }): string {
  if (booked) return "Confirmação, lembrete e mudanças do horário";
  if (service) return mode === "DELIVERY" ? "Confirmado e profissional a caminho" : "Confirmado e na hora de atender você";
  if (mode === "DELIVERY") return "Aceito, saiu para entrega e entregue";
  return mode === "PICKUP" ? "Aceito e pronto para retirar" : "Aceito e pronto";
}

/** A linha com o interruptor, em cima do botão de enviar. A linha toda é o alvo do toque */
export function AlertsRow({ line, on, onChange, steps, disabled }: { line: "ask" | "on"; on: boolean; onChange: (on: boolean) => void; steps: string; disabled?: boolean }) {
  const Icon = on ? BellRing : Bell;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="mb-2 flex min-h-11 w-full items-center gap-2.5 rounded-[14px] px-1 py-1 text-left"
    >
      <Icon className={cn("size-[18px] shrink-0 sm:size-5", on ? "text-mint" : "text-fg-3")} strokeWidth={2.2} aria-hidden />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-[13.5px] font-semibold text-ink sm:text-[14px]">Avisar quando o pedido andar</span>
        <span className="block text-[12px] text-fg-2 sm:text-[12.5px]">{!on ? "Desligado. Acompanhe pela tela do pedido." : line === "on" ? "Chega neste aparelho. Toque para desligar." : steps}</span>
      </span>
      <span aria-hidden className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors motion-reduce:transition-none", on ? "bg-mint" : "bg-fg-3/50")}>
        <span className={cn("absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring motion-reduce:transition-none", on && "translate-x-4")} />
      </span>
    </button>
  );
}

let asked: { key: string; answer: Promise<boolean> } | null = null;

async function request(): Promise<boolean> {
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/** `tappedAt`: a hora do toque em Enviar */
export type AlertsAnswer = { allowed: Promise<boolean>; tappedAt: number };

/** Pergunta se pode avisar. Chamar no toque, antes de qualquer espera. `key`: o envio; reenviar o mesmo pedido não pergunta de novo */
export function askAlerts(key: string): AlertsAnswer {
  const tappedAt = Date.now();
  if (Notification.permission !== "default") return { allowed: Promise.resolve(Notification.permission === "granted"), tappedAt };
  if (asked?.key !== key) asked = { key, answer: request() };
  return { allowed: asked.answer, tappedAt };
}

/** até quando, contado do toque em Enviar, o WhatsApp da loja espera os avisos: depois de 5 s do toque o navegador já não o abre sozinho */
export const OPEN_WA_MS = 4500;

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)))]).finally(() => clearTimeout(timer));
};

export type OrderAlerts = {
  /** ligou, não ligou ou demorou demais: a tela segue */
  settled: Promise<unknown>;
  /** ligou? Pode vir depois de `settled`: a resposta atrasada ainda vale */
  on: Promise<boolean>;
};

/** Com o pedido criado, liga os avisos dele neste aparelho. Nunca lança */
export function connectAlerts({ answer: { allowed, tappedAt }, order, pushKey, actions }: { answer: AlertsAnswer; order: { id: string; token: string }; pushKey: () => Promise<string | null>; actions: PushActions }): OrderAlerts {
  const on = allowed
    .then(async (ok) => ok && (await switchPush({ on: false, id: order.id, token: order.token, pushKey, actions })).state === "on")
    .catch(() => false);
  return { on, settled: within(on, Math.max(0, tappedAt + OPEN_WA_MS - Date.now())) };
}

/** wait = ainda ligando: o WhatsApp da loja aguarda */
export function useOrderAlerts(alerts: OrderAlerts | null | undefined): "wait" | "on" | "off" {
  const [state, setState] = useState<"wait" | "on" | "off">(alerts ? "wait" : "off");
  useEffect(() => {
    if (!alerts) return;
    let alive = true;
    void alerts.on.then((ok) => alive && ok && setState("on"));
    void alerts.settled.then(() => alive && setState((s) => (s === "wait" ? "off" : s)));
    return () => {
      alive = false;
    };
  }, [alerts]);
  return state;
}
