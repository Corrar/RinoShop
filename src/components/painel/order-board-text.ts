/** Textos do quadro de pedidos que dependem do pedido e da página */

import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { etaText } from "@/lib/made-to-order";
import type { OrderReach } from "@/lib/order-reach";
import type { BoardOrder } from "@/lib/orders";
import { PERIOD_HOURS, isTimedSlot, orderSlotDateText, parseSlot } from "@/lib/preferred-slot";
import { orderTotalText } from "@/lib/price-type";
import { orderLate, slotInstant } from "@/lib/scheduled-order";
import type { StoreZone } from "@/lib/store-zone";
import { whatsappLink } from "@/lib/utils";
import { totalLabel } from "@/lib/weigh-view";

/** `base` é o título que a página escreve (metadata); `mine` é o do quadro, com a contagem de novos */
export function boardTitle(newCount: number, storeName: string, team = false): { base: string; mine: string } {
  const base = `Pedidos · ${team ? "Equipe" : "Painel"} Vitraa`;
  return { base, mine: newCount ? `(${newCount}) Novo pedido! · ${storeName}` : base };
}

/** A atualização da página regrava o título dela: devolve o que o quadro deve pôr de volta (null = nada a fazer; título de outra tela fica) */
export const keepTitle = (current: string, mine: string, base: string): string | null => (current === base && mine !== base ? mine : null);

/** Endereço público do app, para os links que saem dele */
export const SITE = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || "https://vitraa.com.br";

/** Se o cliente recebe sozinho cada mudança do pedido, no cartão e no pedido aberto */
export const reachText = (reach: OrderReach) => (reach === null ? "Cliente sem avisos" : reach === "email" ? "Cliente avisado por e-mail" : "Cliente recebe os avisos");

/** Confirmação para a loja depois de aceitar, marcar pronto ou cancelar. `told`: por onde o aviso saiu. `later`: no aceite não sai e-mail, mas o próximo passo vai por ele */
export function toldText(o: Pick<BoardOrder, "status" | "number" | "mode">, told: OrderReach, { service = false, later = false }: { service?: boolean; later?: boolean } = {}): string {
  const order = `Pedido ${orderNumber(o.number)}`;
  const step = o.status === "ACCEPTED" ? `${order} aceito.` : o.status === "CANCELLED" ? `${order} cancelado.` : `${order}: ${orderStatusLabel(o.status, o.mode, service).toLowerCase()}.`;
  if (told) return `${step} O cliente foi avisado${told === "email" ? " por e-mail" : ""}.`;
  if (!later) return `${step} O cliente não foi avisado.`;
  const delivery = o.mode === "DELIVERY";
  return `${step} O cliente recebe um e-mail quando ${service ? (delivery ? "o profissional estiver a caminho" : "for a vez dele") : delivery ? "sair para entrega" : "ficar pronto"}.`;
}

type Tell = Pick<BoardOrder, "status" | "number" | "mode" | "customerName" | "leadTimeDays" | "etaMinutes" | "acceptedAt" | "preferredSlot" | "cancelReason" | "tz" | "trackPath"> &
  Partial<Pick<BoardOrder, "items" | "total" | "deliveryCharged">>;

const hello = (o: Pick<Tell, "customerName">, storeName: string) => {
  const name = o.customerName.trim().split(" ")[0];
  return `Olá${name ? `, ${name}` : ""}! Aqui é ${storeName}.`;
};
/** quem abre o link do pedido pode ligar os avisos lá: da próxima vez a loja não precisa mandar nada */
const link = (o: Pick<Tell, "status" | "trackPath">) => (o.trackPath ? `\n\n${o.status === "CANCELLED" ? "Veja o pedido" : "Acompanhe e ligue os avisos"}: ${SITE}${o.trackPath}` : "");

/** Mensagem de Pronto (ou Saiu para entrega) para a loja mandar quando o app não tem por onde avisar. `total`: "total R$ 218,50", do que foi pesado */
export function readyMessage(o: Omit<Tell, "status">, storeName: string, { total, service = false }: { total?: string; service?: boolean } = {}): string {
  const delivery = o.mode === "DELIVERY";
  const lead = Boolean(o.leadTimeDays);
  const sum = total ? `: ${total}` : "";
  const text =
    service && !lead
      ? `${delivery ? "O profissional está a caminho" : "Já podemos atender você"}. Pedido ${orderNumber(o.number)}${sum}.`
      : `${lead ? "Sua encomenda" : "Seu pedido"} ${orderNumber(o.number)} ${delivery ? "saiu para entrega" : lead ? "está pronta" : "está pronto"}${sum}.${o.mode === "PICKUP" ? " Já pode retirar." : ""}`;
  return `${hello(o, storeName)} ${text}${link({ ...o, status: "READY" })}`;
}

/** Mensagem pronta do passo em que o pedido está, com as palavras do aviso automático (orderStatusPush) */
export function tellMessage(o: Tell, storeName: string, { service = false }: { service?: boolean } = {}): string {
  if (o.status === "READY") {
    const weighed = o.items?.some((i) => i.measure?.weigh && i.measure.done);
    const total = weighed ? `${totalLabel({ mode: o.mode, deliveryCharged: o.deliveryCharged ?? null, items: o.items! }).replace(" final", "").toLowerCase()} ${orderTotalText({ total: o.total ?? 0, items: o.items! })}` : undefined;
    return readyMessage(o, storeName, { total, service });
  }
  const lead = Boolean(o.leadTimeDays);
  const order = `${lead ? "Sua encomenda" : "Seu pedido"} ${orderNumber(o.number)}`;
  let text: string;
  if (o.status === "CANCELLED") {
    text = `${order} foi ${lead ? "cancelada" : "cancelado"}.${o.cancelReason ? ` Motivo: ${o.cancelReason.replace(/\.+$/, "")}.` : ""}`;
  } else if (!lead && isTimedSlot(o.preferredSlot)) {
    text = `${order} está confirmado para ${orderSlotDateText({ preferredSlot: o.preferredSlot, tz: o.tz })}.`;
  } else {
    const eta = etaText(o.acceptedAt, o.etaMinutes, o.tz);
    text = `${order} foi ${lead ? "confirmada" : service ? "confirmado" : "aceito e já está sendo preparado"}.${eta ? ` Previsão: ${eta}.` : ""}`;
  }
  return `${hello(o, storeName)} ${text}${link(o)}`;
}

/** A conversa do cliente com a mensagem pronta (null = pedido sem telefone) */
export const tellHref = (o: Tell & Pick<BoardOrder, "customerPhone">, storeName: string, opts?: { service?: boolean }) => whatsappLink(o.customerPhone, tellMessage(o, storeName, opts));

const FEMALE = new Set(["encomenda", "consulta", "aula"]);
/** Começo de conversa aberto pelo cartão. `word`: como a loja chama o pedido */
export function contactText(o: Pick<BoardOrder, "customerName" | "number" | "preferredSlot" | "tz">, storeName: string, word: string): string {
  const when = orderSlotDateText({ preferredSlot: o.preferredSlot, tz: o.tz });
  return `${hello(o, storeName).replace(/\.$/, "")}, sobre ${FEMALE.has(word) ? "a sua" : "o seu"} ${word} ${when ? `de ${when}` : orderNumber(o.number)}.`;
}

/** O que a loja informa ao aceitar, ao lado dos botões de tempo */
export function etaPrompt({ lead, mode, service }: { lead: boolean; mode: string | null; service: boolean }): string {
  if (lead) return "Pronta em";
  if (service) return "Atender em";
  return mode === "DELIVERY" ? "Entrega em" : "Pronto em";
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

/** O período escolhido, no começo dele: "hoje à tarde" vem depois de "hoje de manhã" */
function periodAt(o: Booked): number | null {
  const s = o.status === "ACCEPTED" ? parseSlot(o.preferredSlot) : null;
  if (!s) return null;
  return slotInstant(`${s.day}|${s.time ?? `${String(PERIOD_HOURS[s.period][0]).padStart(2, "0")}:00`}`, o.tz)?.getTime() ?? null;
}

/** Ordem na coluna: o aceito com dia marcado pela vez dele, o resto pela chegada (quem espera há mais tempo no topo) */
export const boardOrder = (o: Booked): number => periodAt(o) ?? new Date(o.createdAt).getTime();
