"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BellRing } from "lucide-react";
import { deviceState, switchPush, type PushActions } from "@/components/site/push-toggle";

/* Avisos do pedido ligados no mesmo toque de "Enviar pedido". O pedido nunca espera por eles: a pergunta do
   navegador corre ao lado do envio. Quem não ligou ali passa pela tela dos avisos (alerts-step), já com o pedido na
   loja; só a abertura do WhatsApp dela, que cobriria a pergunta, aguarda. */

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

/** O aviso de exemplo da tela que pede para ativar */
export function alertsSample({ mode, service = false, booked = false }: { mode: string | null; service?: boolean; booked?: boolean }): string {
  if (booked) return "Lembrete do seu horário";
  if (service) return "Pedido confirmado";
  if (mode === "DELIVERY") return "Seu pedido saiu para entrega";
  return mode === "PICKUP" ? "Pedido pronto para retirar" : "Seu pedido está pronto";
}

/** Em cima do botão de enviar: a pergunta do navegador não pega a pessoa de surpresa */
export function AlertsHint({ steps }: { steps: string }) {
  return (
    <p className="mb-2 flex items-center gap-2.5 px-1 py-1 leading-snug">
      <BellRing className="size-[18px] shrink-0 text-mint sm:size-5" strokeWidth={2.2} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-ink sm:text-[14px]">Ao enviar, toque em Permitir</span>
        <span className="block text-[12px] text-fg-2 sm:text-[12.5px]">Avisamos no celular: {steps.charAt(0).toLowerCase() + steps.slice(1)}</span>
      </span>
    </p>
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

/** até quando, contado do toque em Enviar, a tela espera a resposta: depois de 5 s do toque o navegador já não abre o WhatsApp da loja sozinho */
export const OPEN_WA_MS = 4500;

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<null>((r) => (timer = setTimeout(() => r(null), ms)))]).finally(() => clearTimeout(timer));
};

export type OrderAlerts = {
  /** ligou, não ligou ou demorou demais (null): a tela segue */
  settled: Promise<boolean | null>;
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

/** wait = ainda ligando: o WhatsApp da loja aguarda; late = passou do prazo sem resposta, que ainda pode vir */
export type AlertsNow = "wait" | "late" | "on" | "off";

/** Passa pela tela que pede para ativar? Quem já permitiu e só espera a internet, não: os avisos terminam de ligar por trás */
export const shouldAsk = (now: AlertsNow, permission: NotificationPermission | undefined) => now === "off" || (now === "late" && permission !== "granted");

export function useOrderAlerts(alerts: OrderAlerts | null | undefined): AlertsNow {
  const [state, setState] = useState<AlertsNow>(alerts ? "wait" : "off");
  useEffect(() => {
    if (!alerts) return;
    let alive = true;
    void alerts.on.then((ok) => alive && ok && setState("on"));
    void alerts.settled.then((ok) => alive && setState((s) => (s === "wait" ? (ok === null ? "late" : "off") : s)));
    return () => {
      alive = false;
    };
  }, [alerts]);
  return state;
}
