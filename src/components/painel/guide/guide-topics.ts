import type { ChargeTrade } from "@/lib/charge-mode";
import { plain } from "@/lib/item-check/suggest";
import type { StepsContext } from "@/lib/store-guide/steps";
import { topicById, topicsFor, type GuideTopic } from "@/lib/store-guide/topics";

/* Que dúvidas aparecem para cada loja, em que ordem, e a busca. Os assuntos ficam em lib/store-guide/topics.ts */

type Place = Pick<StepsContext, "service" | "vehicles">;

/** Os assuntos que servem para esta loja */
export const topicsOf = (trade: ChargeTrade, { service, vehicles }: Place): GuideTopic[] => topicsFor({ service, vehicles, food: trade === "food" || trade === "sweets", fashion: trade === "fashion" });

/** O que mais trava cada ramo, o mais comum primeiro */
const GOODS: Partial<Record<ChargeTrade, readonly string[]>> = {
  food: ["meio-a-meio", "adicionais", "foto-nao-vai", "entrega", "pausar"],
  sweets: ["encomenda", "por-quantidade", "sabores", "foto-nao-vai", "entrega"],
  fashion: ["roupa-rapido", "vendi-na-loja", "tamanho-e-cor", "roupa-dobrada", "foto-nao-vai"],
  retail: ["cardapio-inteiro", "estoque", "foto-nao-vai", "entrega", "pix"],
  health: ["agenda", "folga", "sob-orcamento", "foto-nao-vai", "horario"],
  other: ["curso", "trabalhos", "sob-orcamento", "agenda", "foto-nao-vai"],
};
/** Loja de carros: não tem cardápio nem entrega por bairro */
const GARAGE: readonly string[] = ["foto-nao-vai", "foto-ajustar", "horario", "divulgar"];
const SERVICE: readonly string[] = ["trabalhos", "sob-orcamento", "agenda", "folga", "foto-nao-vai"];

/** De 4 a 6 dúvidas para o começo da tela */
export function commonTopics(trade: ChargeTrade, place: Place): GuideTopic[] {
  const fits = new Set(topicsOf(trade, place).map((t) => t.id));
  const wanted = [...(place.vehicles ? ["veiculos"] : []), ...(place.vehicles && trade === "retail" ? GARAGE : (GOODS[trade] ?? SERVICE))];
  return wanted.flatMap((id) => (fits.has(id) ? [topicById(id)!] : [])).slice(0, 6);
}

const GROUPS: readonly { title: string; ids: readonly string[] }[] = [
  { title: "Roupas", ids: ["roupa-rapido", "roupa-dobrada", "vendi-na-loja", "acabou-tamanho", "tamanho-e-cor", "peca-unica", "conjunto", "so-novidades"] },
  { title: "Itens e fotos", ids: ["cadastrar-item", "mudar-item", "apagar-item", "conferir", "foto-nao-vai", "foto-ajustar", "esgotado", "estoque", "encomenda", "dias-do-item", "secoes", "cardapio-inteiro"] },
  { title: "Preço e opções", ids: ["a-partir-de", "sob-orcamento", "por-medida", "por-quantidade", "tamanhos", "sabores", "meio-a-meio", "adicionais", "combo", "monta-cada-um"] },
  { title: "Promoções", ids: ["promocao", "compre-e-leve", "cupom", "fidelidade"] },
  { title: "Trabalhos, agenda e serviço", ids: ["trabalhos", "pedidos-de-orcamento", "agenda", "folga", "curso", "matricula", "ligar-servico"] },
  { title: "Veículos", ids: ["veiculos", "ligar-garagem"] },
  { title: "Minha loja", ids: ["horario", "pausar", "entrega", "retirada", "pix", "sob-consulta", "loja-nao-aparece", "pagina-da-loja", "dados-da-loja", "equipe", "divulgar", "link", "quanto-custa", "senha-e-email"] },
  { title: "Pedidos e avisos", ids: ["aceitar-pedido", "ver-vendas", "pedido-agendado", "avisar-cliente", "apagar-pedido", "avisos", "impressora"] },
];

/** A lista inteira, separada por assunto. Grupo sem nada não aparece */
export function groupTopics(topics: readonly GuideTopic[]): { title: string; topics: GuideTopic[] }[] {
  const placed = new Set(GROUPS.flatMap((g) => g.ids));
  return [
    ...GROUPS.map((g) => ({ title: g.title, topics: g.ids.flatMap((id) => topics.filter((t) => t.id === id)) })),
    { title: "Mais assuntos", topics: topics.filter((t) => !placed.has(t.id)) },
  ].filter((g) => g.topics.length);
}

/** Palavras que toda pergunta tem: não dizem do que se trata */
const LOOSE = new Set("a o as os e ou um uma de do da dos das no na nos nas em para pra por que com eu me meu minha meus minhas como coloco colocar ponho faco fazer quero posso nao se".split(" "));

/** Os assuntos que têm todas as palavras, primeiro os que têm na própria pergunta */
export function searchTopics(topics: readonly GuideTopic[], find: string): GuideTopic[] {
  const words = plain(find).split(/[^a-z0-9]+/).filter((w) => w && !LOOSE.has(w));
  const has = (text: string) => words.every((w) => text.includes(w));
  const found = topics.filter((t) => has(plain(`${t.question} ${t.words.join(" ")} ${t.answer}`)));
  const named = new Set(found.filter((t) => has(plain(t.question))));
  return [...found.filter((t) => named.has(t)), ...found.filter((t) => !named.has(t))];
}
