/** Textos do quadro de pedidos que dependem do pedido e da página */

/** `base` é o título que a página escreve (metadata); `mine` é o do quadro, com a contagem de novos */
export function boardTitle(newCount: number, storeName: string, team = false): { base: string; mine: string } {
  const base = `Pedidos · ${team ? "Equipe" : "Painel"} Vitraa`;
  return { base, mine: newCount ? `(${newCount}) Novo pedido! · ${storeName}` : base };
}

/** A atualização da página regrava o título dela: devolve o que o quadro deve pôr de volta (null = nada a fazer; título de outra tela fica) */
export const keepTitle = (current: string, mine: string, base: string): string | null => (current === base && mine !== base ? mine : null);

/** O que a loja informa ao aceitar, acima dos botões de tempo */
export function etaPrompt({ lead, mode, service }: { lead: boolean; mode: string | null; service: boolean }): string {
  if (lead) return "Prazo para chegar do fornecedor";
  if (service) return "Previsão de atendimento (opcional)";
  return mode === "DELIVERY" ? "Previsão de entrega (opcional)" : "Fica pronto em (opcional)";
}
