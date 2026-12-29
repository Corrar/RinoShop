import { orderNumber } from "@/lib/constants";
import type { Delivery } from "@/lib/staff";

/* Mensagens prontas para o cliente. Abrem no WhatsApp da pessoa, que confere e envia. Sem promessa de tempo */

export type ReadyMessage = { key: string; label: string; text: string };

export function readyMessages(d: Pick<Delivery, "customerName" | "number" | "status" | "handoff">, store: string | null): ReadyMessage[] {
  const hi = `Olá, ${d.customerName.trim().split(" ")[0]}!`;
  const order = `seu pedido ${orderNumber(d.number)}`;
  if (d.status !== "READY")
    return [
      { key: "pickup", label: "Vou buscar o pedido", text: `${hi} Vou fazer a entrega do ${order}${store ? ` da loja ${store}` : ""}. Estou indo buscar na loja.` },
      { key: "address", label: "Confirmar o endereço", text: `${hi} Vou fazer a entrega do ${order}. Pode me confirmar o endereço com o número e uma referência?` },
    ];
  return [
    { key: "left", label: "Saí para entregar", text: `${hi} Saí para entregar ${order}.` },
    { key: "here", label: "Cheguei", text: `${hi} Cheguei com ${order}. Estou na frente.` },
    { key: "lost", label: "Não achei o endereço", text: `${hi} Estou com ${order}, mas não achei o endereço. Pode me mandar a localização ou uma referência?` },
    { key: "nobody", label: "Ninguém atendeu", text: `${hi} Estou na frente com ${order} e ninguém atendeu. Pode vir receber?` },
    ...(d.handoff ? [{ key: "code", label: "Separar o código", text: `${hi} Deixe à mão o código de 6 números do ${order}, que está na tela do pedido no Vitraa. Não mande por mensagem: diga só quando eu entregar.` }] : []),
  ];
}
