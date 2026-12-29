import type { ChargeTrade } from "./charge-mode";
import { cleanServiceKind, questionPresets } from "./service-kinds";
import { MAX_QUESTIONS, type ServiceQuestion } from "./service-questions";

/* Perguntas do item sob orçamento: as mesmas no cadastro e na lista pronta, e como a ficha do cliente mostra cada uma. */

const text = (label: string): Omit<ServiceQuestion, "id"> => ({ label, kind: "text", required: false });

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[?:.\s]+/g, " ")
    .trim();

const THEME = "Qual é o tema?";
const PEOPLE = "Quantas pessoas?";
const SIZES = "Quais tamanhos?";
const DAY = "Para que dia?";
const NEED = "Conte o que você precisa";
/** pergunta pronta de antes, ainda gravada em muito item: a ficha já tem o contador − 1 + */
const UNITS = fold("Quantas unidades?");

/** O tema só muda o que é feito para a pessoa ou para a festa */
const THEMED = /\b(personalizad[oa]s?|tema|tematic[oa]s?|decorad[oa]s?|lembranc\w*|convites?|topos?|topper|festas?|festinhas?|aniversarios?|casamentos?|noivados?|batizados?|cha (de|revelacao)|15 anos|debutante)\b/;
/** Comida para um grupo: o tanto depende de quanta gente vai */
const FOR_GROUP = /\b(festas?|festinhas?|aniversarios?|casamentos?|noivados?|batizados?|cha (de|revelacao)|15 anos|debutante|formaturas?|eventos?|empresas?|buffet|coffee break|confraternizac\w*|ceias?|churrascos?|almocos?|jantar\w*|mesas?|bolos?|tortas?)\b/;
/** pedaço ou pote é de uma pessoa só; topo e lembrança não se comem */
const FOR_ONE = /\b(fatias?|pedacos?|potes?|mini|individua(l|is)|topos?|topper|lembranc\w*)\b/;

/**
 * Perguntas prontas do orçamento: serviço usa as do ramo dele; o resto depende do nome do item
 * ("Fatias de bolo" não tem tema, "Mesa de festa" tem). Sem nome, só as que servem para quase tudo.
 * Quantidade não entra: o contador da ficha já vai no pedido.
 */
export function quotePresets(trade: ChargeTrade, name = ""): Omit<ServiceQuestion, "id">[] {
  const service = cleanServiceKind(trade);
  if (service) return questionPresets(service);
  const n = fold(name);
  const themed = THEMED.test(n) ? [THEME] : [];
  if (trade === "fashion") return [SIZES, ...themed, DAY].map(text);
  if (trade === "retail") return [...(themed.length ? themed : [NEED]), DAY].map(text);
  return [...themed, ...(!n || (FOR_GROUP.test(n) && !FOR_ONE.test(n)) ? [PEOPLE] : []), DAY].map(text);
}

/** Ids fixos: o mesmo item montado de novo não troca as perguntas */
export const withIds = (list: readonly Omit<ServiceQuestion, "id">[]): ServiceQuestion[] => list.slice(0, MAX_QUESTIONS).map((q, i) => ({ ...q, id: `cb_p${i + 1}` }));

/** Item novo sob orçamento já nasce perguntando o básico (ids fixos: ver emptyCharge) */
export const startQuestions = (trade: ChargeTrade, name = ""): ServiceQuestion[] => withIds(quotePresets(trade, name));

/* ----------------------------- na ficha do cliente ----------------------------- */

/**
 * O que a ficha pergunta: obrigatórias primeiro, opcionais depois. Com o contador − 1 +, a pergunta pronta
 * "Quantas unidades?" some (só na tela: opcional sem resposta passa no servidor como sempre passou).
 * Sacola antiga que já respondeu continua mostrando, para a pessoa poder mudar.
 */
export function askedQuestions(
  questions: readonly ServiceQuestion[],
  { counter, answers }: { counter: boolean; answers?: Record<string, string> },
): { first: ServiceQuestion[]; later: ServiceQuestion[] } {
  const shown = questions.filter((q) => !(counter && !q.required && q.kind === "text" && fold(q.label) === UNITS && !answers?.[q.id]?.trim()));
  return { first: shown.filter((q) => q.required), later: shown.filter((q) => !q.required) };
}

const EXAMPLES: Record<string, string> = {
  [fold(THEME)]: "Ex.: fundo do mar",
  [fold(PEOPLE)]: "Ex.: 30",
  [fold(SIZES)]: "Ex.: 2 P e 3 M",
  [fold(DAY)]: "Ex.: sábado, dia 20",
  [UNITS]: "Ex.: 50",
};

/** Exemplo do campo de resposta: só nas perguntas prontas, que a gente sabe o que pedem */
export const questionExample = (label: string): string => EXAMPLES[fold(label)] ?? "Sua resposta";

/** Exemplo da observação no orçamento com contador: quem quer muitas escreve, em vez de tocar no + dezenas de vezes */
export const QUOTE_NOTE = "Ex.: preciso de 100 unidades…";
