/** Textos do quadro de pedidos que dependem do pedido e da página */

import { orderNumber } from "@/lib/constants";
import { orderLate, slotInstant } from "@/lib/scheduled-order";
import type { StoreZone } from "@/lib/store-zone";

/** `base` é o título que a página escreve (metadata); `mine` é o do quadro, com a contagem de novos */
export function boardTitle(newCount: number, storeName: string, team = false): { base: string; mine: string } {
  const base = `Pedidos · ${team ? "Equipe" : "Painel"} Vitraa`;
  return { base, mine: newCount ? `(${newCount}) Novo pedido! · ${storeName}` : base };
}

/** A atualização da página regrava o título dela: devolve o que o quadro deve pôr de volta (null = nada a fazer; título de outra tela fica) */
export const keepTitle = (current: string, mine: string, base: string): string | null => (current === base && mine !== base ? mine : null);

/** Mensagem pronta para a loja mandar quando o app não tem por onde avisar que o pedido ficou pronto. `total`: "total R$ 218,50" */
export const readyMessage = (o: { customerName: string; number: number | null }, storeName: string, total: string) =>
  `Olá, ${o.customerName.split(" ")[0]}! Aqui é ${storeName}. O seu pedido ${orderNumber(o.number)} está pronto: ${total}.`;

/** O que a loja informa ao aceitar, acima dos botões de tempo */
export function etaPrompt({ lead, mode, service }: { lead: boolean; mode: string | null; service: boolean }): string {
  if (lead) return "Prazo para ficar pronto";
  if (service) return "Previsão de atendimento (opcional)";
  return mode === "DELIVERY" ? "Previsão de entrega (opcional)" : "Fica pronto em (opcional)";
}

type Booked = { status: string; createdAt: string; acceptedAt: string | null; preferredSlot: string | null; slotMinutes: number | null; tz?: StoreZone };
const bookedAt = (o: Booked) => (o.status === "ACCEPTED" && o.slotMinutes ? slotInstant(o.preferredSlot, o.tz) : null);

/** Atendimento marcado e aceito: a situação dele, no lugar do "há 3 dias", que pareceria pedido esquecido. null = pedido comum */
export function bookedNote(o: Booked, now: Date): { text: string; late: boolean } | null {
  const at = bookedAt(o);
  if (!at) return null;
  if (orderLate({ ...o, etaMinutes: null }, now)) return { text: "Falta concluir", late: true };
  if (now >= at) return { text: "Atendendo agora", late: false };
  // nasceu aceito: ninguém tocou em "Aceitar"
  const alone = o.acceptedAt !== null && new Date(o.acceptedAt).getTime() - new Date(o.createdAt).getTime() < 5000;
  return { text: alone ? "Confirmado sozinho" : "Confirmado", late: false };
}

/** Ordem na coluna: atendimento marcado pela hora dele, o resto pela chegada (quem espera há mais tempo no topo) */
export const boardOrder = (o: Booked): number => bookedAt(o)?.getTime() ?? new Date(o.createdAt).getTime();
