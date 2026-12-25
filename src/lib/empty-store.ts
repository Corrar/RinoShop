import { catalogWord, type StoreKind } from "./verticals";

/**
 * Loja no ar sem nenhum produto: o que dizer no lugar do cardápio, conforme o tipo de loja e o
 * contato que ela tem. Sem contato nenhum, só avisa (não manda chamar por onde não dá).
 */
export function emptyStoreCopy(o: { kind: StoreKind; storeName: string; channel: "whatsapp" | "phone" | null; health: boolean }): { title: string; text: string } {
  const service = o.kind === "service";
  const word = service ? "a lista de serviços" : `o ${catalogWord(o.kind)}`;
  const soon = `${o.storeName} ainda não colocou ${word} no Vitraa.`;
  if (!o.channel) return { title: service ? "Serviços em breve" : o.kind === "food" ? "Cardápio em breve" : "Catálogo em breve", text: `${soon} Volte em breve para conferir.` };
  if (service)
    return o.health
      ? { title: "Marque seu atendimento", text: `${soon} Pergunte os horários e os valores direto com a equipe.` }
      : { title: "Peça um orçamento", text: `${soon} Conte o que você precisa e pergunte preço e horário.` };
  if (o.kind === "food") return { title: "Pergunte o que tem hoje", text: `${soon} Pergunte os preços e faça seu pedido direto com a loja.` };
  return { title: "Pergunte o que tem na loja", text: `${soon} Diga o que você procura: a loja responde se tem e quanto custa.` };
}
