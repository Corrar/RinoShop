import { orderPanelUrl } from "./order-details";

/**
 * "Para resolver", no início do painel: o que espera uma ação do lojista, do que faz perder venda
 * agora para o que pode esperar. Pedido novo não entra: ele fica no cartão do dia, logo acima.
 * Função pura: quem chama conta no banco.
 */
export type AttentionInput = {
  /** cliente tocou "Já paguei" e a loja ainda não conferiu o Pix */
  pixToCheck: number;
  /** o mais antigo deles */
  pixOrderId: string | null;
  unanswered: number;
  soldOut: number;
  noPhoto: number;
  pendingPayments: number;
  /** nenhum aparelho do dono recebe aviso de pedido */
  alertsOff: boolean;
  /** app da Play Store: nada de cobrança (ver painel-app-mode.ts) */
  inApp: boolean;
  /** a loja está no ar */
  live: boolean;
};

export type AttentionKey = "pix" | "avisos" | "avaliacoes" | "esgotados" | "pagamento" | "fotos";
export type AttentionItem = { key: AttentionKey; label: string; hint: string; href: string; urgent?: boolean };

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

export function attentionItems(c: AttentionInput): AttentionItem[] {
  const items: (AttentionItem | false)[] = [
    c.pixToCheck > 0 && {
      key: "pix",
      label: many(c.pixToCheck, "Pix para conferir", "Pix para conferir"),
      hint: "O cliente disse que pagou. Veja se caiu na sua conta.",
      href: c.pixOrderId ? orderPanelUrl(c.pixOrderId) : "/painel/pedidos",
      urgent: true,
    },
    c.live && c.alertsOff && {
      key: "avisos",
      label: "Avisos de pedido desligados",
      hint: "Ligue no celular para ser avisado mesmo com a tela apagada.",
      href: "/painel/pedidos",
    },
    c.unanswered > 0 && {
      key: "avaliacoes",
      label: many(c.unanswered, "avaliação sem resposta", "avaliações sem resposta"),
      hint: "Responder mostra que a loja cuida do cliente.",
      href: "/painel/avaliacoes",
    },
    c.soldOut > 0 && {
      key: "esgotados",
      label: many(c.soldOut, "item esgotado", "itens esgotados"),
      hint: "Já chegou? Abra o item e atualize o estoque.",
      href: "/painel/produtos?filtro=repor",
    },
    !c.inApp && c.pendingPayments > 0 && {
      key: "pagamento",
      label: many(c.pendingPayments, "destaque esperando pagamento", "destaques esperando pagamento"),
      hint: "Ele entra no ar depois do pagamento.",
      href: "/painel/destaques",
    },
    c.noPhoto > 0 && {
      key: "fotos",
      label: many(c.noPhoto, "item sem foto", "itens sem foto"),
      hint: "Com foto vende mais. O app abre um por um.",
      href: "/painel/produtos?filtro=semfoto",
    },
  ];
  return items.filter((i): i is AttentionItem => Boolean(i));
}
