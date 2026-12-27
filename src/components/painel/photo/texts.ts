/** Produtos soltos que a foto mostra como adicional: `on` de `total` estão marcados para sair da loja */
export function looseText(total: number, on: number): { title: string; text: string } {
  if (!on)
    return total === 1
      ? { title: "Este produto virou adicional?", text: "Na foto ele é escolha dentro de um item. Marque se ele deve sair da loja. Sem marcar, continua à venda sozinho." }
      : { title: "Algum destes produtos virou adicional?", text: "Na foto eles são escolhas dentro de um item. Marque só os que devem sair da loja. Os outros continuam à venda sozinhos." };
  const title = on === 1 ? "Tirar da loja o produto que virou adicional" : `Tirar da loja os ${on} produtos que viraram adicionais`;
  if (on < total) return { title, text: "Os marcados saem da loja, e o cliente escolhe dentro do item. Os desmarcados continuam à venda sozinhos. Pedidos antigos não mudam." };
  return { title, text: `${total === 1 ? "Hoje ele aparece solto na loja." : "Hoje eles aparecem soltos na loja."} Agora o cliente escolhe dentro do item. Pedidos antigos não mudam.` };
}

/** Pergunta do servidor (code CONFIRM) sobre produto com estoque contado; null = as outras, com o título de sempre */
export const sureText = (text: string): { title: string; yes: string } | null => (/estoque contado/.test(text) ? { title: "Parar de contar o estoque?", yes: "Sim, virar adicional" } : null);
