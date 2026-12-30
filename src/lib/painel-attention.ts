import { enrollPanelUrl } from "./enrollment";
import { orderPanelUrl } from "./order-details";
import { quotePanelUrl } from "./quote";

/**
 * "Para resolver", no início do painel: o que espera uma ação do lojista, do que faz perder venda
 * agora para o que pode esperar. Pedido novo não entra: ele fica no cartão do dia, logo acima.
 * Avisos desligados também não: têm cartão próprio no topo (alerts-card.tsx).
 * Função pura: quem chama conta no banco.
 */
export type AttentionInput = {
  /** cliente tocou "Já paguei" e a loja ainda não conferiu o Pix */
  pixToCheck: number;
  /** o mais antigo deles */
  pixOrderId: string | null;
  /** pedidos de orçamento sem resposta */
  newQuotes: number;
  /** um deles: com um só, o toque já abre esse */
  quoteId: string | null;
  /** pedidos de matrícula e de aula experimental sem resposta, e um deles */
  newEnrollments?: number;
  enrollmentId?: string | null;
  /** loja no ar sem nenhum item: o que ela cadastra (ver missingItems em store-readiness.ts) */
  noItems?: "produtos" | "serviços" | null;
  unanswered: number;
  /** "Produtos sob consulta" ligado com o cardápio já pronto: quantos itens à venda (onRequestReady, em store-review/server.ts) */
  onRequest?: number;
  soldOut: number;
  /** loja de roupa: vender a última é o normal, e quem repõe é a aba Vendidas */
  fashion?: boolean;
  /** à venda, mas acabou tudo numa escolha obrigatória */
  stuck?: number;
  noPhoto: number;
  pendingPayments: number;
  /** app da Play Store: nada de cobrança (ver painel-app-mode.ts) */
  inApp: boolean;
};

export type AttentionKey = "pix" | "orcamento" | "matricula" | "vazia" | "avaliacoes" | "parados" | "consulta" | "esgotados" | "pagamento" | "fotos";
export type AttentionItem = { key: AttentionKey; label: string; hint: string; href: string; urgent?: boolean };

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

export function attentionItems(c: AttentionInput): AttentionItem[] {
  const items: (AttentionItem | false | null | undefined)[] = [
    c.pixToCheck > 0 && {
      key: "pix",
      label: many(c.pixToCheck, "Pix para conferir", "Pix para conferir"),
      hint: "O cliente disse que pagou. Veja se caiu na sua conta.",
      href: c.pixOrderId ? orderPanelUrl(c.pixOrderId) : "/painel/pedidos",
      urgent: true,
    },
    c.newQuotes > 0 && {
      key: "orcamento",
      label: `Responder ${many(c.newQuotes, "orçamento", "orçamentos")}`,
      hint: "O cliente espera seu preço e o prazo para decidir.",
      href: c.newQuotes === 1 && c.quoteId ? quotePanelUrl(c.quoteId) : "/painel/pedidos/orcamentos",
      urgent: true,
    },
    (c.newEnrollments ?? 0) > 0 && {
      key: "matricula",
      label: `Responder ${many(c.newEnrollments!, "pedido de aluno", "pedidos de alunos")}`,
      hint: "Quem quer estudar com você espera a confirmação.",
      href: c.newEnrollments === 1 && c.enrollmentId ? enrollPanelUrl(c.enrollmentId) : "/painel/pedidos/matriculas",
      urgent: true,
    },
    c.noItems && {
      key: "vazia",
      label: `Cadastre seus primeiros ${c.noItems}`,
      hint: `Sua loja ainda não tem nenhum ${c.noItems === "serviços" ? "serviço" : "produto"} para o cliente ver.`,
      href: "/painel/produtos",
      urgent: true,
    },
    c.unanswered > 0 && {
      key: "avaliacoes",
      label: many(c.unanswered, "avaliação sem resposta", "avaliações sem resposta"),
      hint: "Responder mostra que a loja cuida do cliente.",
      href: "/painel/avaliacoes",
    },
    (c.stuck ?? 0) > 0 && {
      key: "parados",
      label: many(c.stuck!, "item não pode ser pedido", "itens não podem ser pedidos"),
      hint: "Acabou tudo numa escolha obrigatória. Ligue uma opção para voltar a vender.",
      href: "/painel/produtos?filtro=parados",
      urgent: true,
    },
    (c.onRequest ?? 0) > 0 && {
      key: "consulta",
      label: `“Sob consulta” ligado com ${many(c.onRequest!, "item", "itens")}`,
      hint: "Já cadastrou tudo o que vende? Então dá para desligar.",
      href: "/painel/assistente",
    },
    !c.fashion && c.soldOut > 0 && {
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
