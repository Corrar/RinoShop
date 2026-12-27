/** Textos do quadro de pedidos que dependem do pedido e da página */

import { orderNumber } from "@/lib/constants";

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
