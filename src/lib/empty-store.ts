import { catalogWord, type StoreKind } from "./verticals";

/**
 * Loja no ar sem nenhum produto: o que dizer no lugar do cardápio, conforme o tipo de loja e o
 * contato que ela tem. Sem contato nenhum, só avisa (não manda chamar por onde não dá).
 * `quote`: a loja recebe pedido de orçamento pelo app (a resposta vem por aqui, com ou sem contato).
 */
export function emptyStoreCopy(o: { kind: StoreKind; storeName: string; channel: "whatsapp" | "phone" | null; health: boolean; quote?: boolean }): { title: string; text: string } {
  const service = o.kind === "service";
  const word = service ? "a lista de serviços" : `o ${catalogWord(o.kind)}`;
  const none = `${o.storeName} ainda não colocou ${word} no Vitraa.`;
  if (o.quote) {
    if (service) return { title: "Peça um orçamento", text: `${none} Conte o que você precisa e receba a resposta com o preço por aqui.` };
    if (o.kind === "food") return { title: "Diga o que você quer pedir", text: `${none} Escreva o que você quer e receba a resposta com o preço por aqui.` };
    return { title: "Diga o que você procura", text: `${none} Escreva o que você precisa e receba a resposta com o preço por aqui.` };
  }
  if (!o.channel) return { title: service ? "Ainda sem serviços" : o.kind === "food" ? "Ainda sem cardápio" : "Ainda sem catálogo", text: none };
  if (service)
    return o.health
      ? { title: "Marque seu atendimento", text: `${none} Pergunte os horários e os valores direto com a equipe.` }
      : { title: "Peça um orçamento", text: `${none} Conte o que você precisa e pergunte preço e horário.` };
  if (o.kind === "food") return { title: "Pergunte o que tem hoje", text: `${none} Pergunte os preços e faça seu pedido direto com a loja.` };
  return { title: "Pergunte o que tem na loja", text: `${none} Diga o que você procura: a loja responde se tem e quanto custa.` };
}
