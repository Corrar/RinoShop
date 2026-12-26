import type { OrderStatus } from "@/lib/constants";

/** O que mostrar quando o servidor confirma o pedido */
export type PlacedOutcome = {
  title: string;
  /** linha grande, embaixo do número do pedido */
  lead: string;
  notice: string | null;
  /** o pedido está com a loja; false = cancelado ou concluído: nada foi enviado agora */
  live: boolean;
  /** a loja ainda vai aceitar */
  waiting: boolean;
  /** a sacola na tela não é o pedido que a loja tem (ou ele acabou): fica como está */
  keepBag: boolean;
  /** a mensagem do WhatsApp é montada com a sacola da tela: só vale se for o pedido que acabou de entrar */
  openWhatsApp: boolean;
  /** a mesma resposta num aviso, com a sacola já fechada */
  toast: string;
};

const FIRST_TRY = "já tinha chegado na loja no primeiro envio, antes da internet cair";
const NOT_SENT = "Nada foi enviado agora: sua sacola continua aqui.";

/**
 * No reenvio (a primeira resposta se perdeu) o servidor devolve o pedido que já existia, com `status` se a loja
 * já mexeu nele e `changed` se a sacola mudou depois do primeiro envio.
 */
export function placedOutcome({ status = "NEW", changed = false, storeName, number }: { status?: OrderStatus; changed?: boolean; storeName: string; number: string }): PlacedOutcome {
  if (status === "CANCELLED")
    return {
      title: "Pedido cancelado",
      lead: "O pedido anterior foi cancelado",
      notice: `Ele ${FIRST_TRY}. ${NOT_SENT} Para pedir, volte para a sacola e envie de novo.`,
      live: false,
      waiting: false,
      keepBag: true,
      openWhatsApp: false,
      toast: `${storeName} tinha recebido o pedido ${number}, mas ele foi cancelado. ${NOT_SENT}`,
    };
  if (status === "COMPLETED")
    return {
      title: "Pedido concluído",
      lead: "O pedido anterior já foi concluído",
      notice: `Ele ${FIRST_TRY}. ${NOT_SENT} Para pedir outra vez, volte para a sacola e envie de novo.`,
      live: false,
      waiting: false,
      keepBag: true,
      openWhatsApp: false,
      toast: `${storeName} já tinha recebido o pedido ${number}, e ele foi concluído. ${NOT_SENT}`,
    };

  const waiting = status === "NEW";
  const later = `${storeName} já tinha recebido o pedido ${number}. Confira como ele ficou.`;
  const state = {
    title: waiting ? "Pedido enviado!" : "Pedido aceito",
    lead: `${storeName} ${waiting ? "já recebeu" : "já aceitou"}`,
    live: true,
    waiting,
  };
  if (changed)
    return {
      ...state,
      notice: `Este pedido ${FIRST_TRY}, sem as mudanças que você fez depois. Confira em “Acompanhar pedido”. Sua sacola continua aqui: para mudar o pedido, ${waiting ? "cancele esse e envie de novo" : "fale com a loja"}.`,
      keepBag: true,
      openWhatsApp: false,
      toast: later,
    };
  return {
    ...state,
    notice: waiting ? null : `Este pedido ${FIRST_TRY}. Não precisa enviar de novo.`,
    keepBag: false,
    openWhatsApp: waiting,
    toast: waiting ? `Pedido ${number} enviado! ${storeName} já recebeu.` : later,
  };
}
