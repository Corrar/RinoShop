import type { ChosenOption, OptionGroup } from "./cart";
import { buildPacks, packError, readPacks, type FormPrice, type PackForm } from "./charge-mode";
import { money } from "./format";
import type { PackId } from "./trade-packs";
import { normalize } from "./utils";

/* ==========================================================================
   Serviço cobrado por mês: o preço fechado de 1, 3, 6 ou 12 meses. As durações
   são o grupo de "Por quantidade" (charge-mode.ts), e Product.monthly guarda
   quantas consultas vêm em cada mês. Nada aqui se repete sozinho, e nenhum
   texto pode dar a entender que sim. Regras puras.
   Desenho: docs/superpowers/specs/2026-12-30-painel-por-profissao-design.md
   ========================================================================== */

export const MONTHS = [1, 3, 6, 12] as const;
export type Months = (typeof MONTHS)[number];
/** Product.monthly. `visits`: quantas por mês; null = a loja não disse */
export type Monthly = { visits: number | null };
export const MAX_MONTH_VISITS = 31;

export const monthsName = (n: number) => `${n} ${n === 1 ? "mês" : "meses"}`;
export const cleanMonths = (v: unknown): Months | null => MONTHS.find((n) => n === v) ?? null;
const okVisits = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_MONTH_VISITS;

/** Product.monthly limpo; null = item comum */
export function parseMonthly(raw: unknown): Monthly | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { visits } = raw as Record<string, unknown>;
  return { visits: okVisits(visits) ? visits : null };
}

/* --------------- o que a loja digita ⇄ o que fica gravado --------------- */

const GROUP = { id: "duracao", name: "Duração" };
const choiceId = (n: Months) => `mes_${n}`;
/** Vale o número que o cliente leu; o id, só quando a loja trocou o nome por um sem número de meses ("Trimestral") */
function monthsIn(c: { id: string; name: string }): Months | null {
  const said = /\b(\d+) mes(es)?\b/.exec(normalize(c.name));
  return said ? cleanMonths(Number(said[1])) : (MONTHS.find((n) => c.id === choiceId(n)) ?? null);
}

export type MonthlyForm = {
  /** preço fechado de cada duração oferecida; null = ainda sem preço */
  prices: Partial<Record<Months, FormPrice>>;
  visits: number | null;
  /** os outros grupos de opções do item, que passam direto */
  rest: OptionGroup[];
};

const toPacks = (f: MonthlyForm): PackForm => ({
  ...GROUP,
  packs: MONTHS.flatMap((n) => (f.prices[n] === undefined ? [] : [{ id: choiceId(n), name: monthsName(n), price: f.prices[n] }])),
  flavor: null,
  rest: f.rest,
});

/** O primeiro problema do que foi digitado; null = dá para gravar */
export function monthlyError(f: MonthlyForm): string | null {
  const form = toPacks(f);
  if (!form.packs.length) return "Coloque o preço de pelo menos uma duração.";
  return packError(form) ?? (f.visits === null || okVisits(f.visits) ? null : `Coloque de 1 a ${MAX_MONTH_VISITS} por mês, ou deixe sem número.`);
}

/** O que gravar no produto, junto com priceType "FIXED" e sem medida; null = falta alguma coisa (monthlyError diz o quê) */
export function buildMonthly(f: MonthlyForm): { price: number; options: OptionGroup[]; monthly: Monthly } | null {
  const built = monthlyError(f) ? null : buildPacks(toPacks(f));
  return built && { ...built, monthly: { visits: f.visits } };
}

/** O que está gravado → o formulário; null = o item não é por mês */
export function readMonthly(p: { price: number; options: unknown; monthly: unknown }): MonthlyForm | null {
  const monthly = parseMonthly(p.monthly);
  const packs = monthly && readPacks(p);
  if (!packs || packs.flavor) return null;
  const list = packs.packs.map((c) => [monthsIn(c), c.price ?? null] as const);
  // duas com a mesma duração: uma sumiria ao salvar
  return list.every(([n], i) => n && list.findIndex((x) => x[0] === n) === i) ? { prices: Object.fromEntries(list), visits: monthly.visits, rest: packs.rest } : null;
}

/** A duração escolhida neste item do pedido. Quem chama confere antes se o produto é por mês (parseMonthly) */
export function orderedMonths(item: { options: readonly ChosenOption[] }): Months | null {
  const pack = item.options.find((o) => o.role === "pack");
  return pack ? monthsIn(pack) : null;
}

/* ------------------------------ por profissão ------------------------------ */

/** Ao lado do preço de 3 meses, "1h" sozinho confunde: o tempo é de cada consulta */
export const eachVisitTime = (time: string | null, [one]: VisitWord = CONSULT): string | null => time && `${time.replace("≈ ", "")} cada ${one}`;

/** "consulta" e "consultas" */
export type VisitWord = readonly [one: string, many: string];
export const CONSULT: VisitWord = ["consulta", "consultas"];
/** "a consulta", "a sessão", "a viagem"; "o corte", "o dia" */
const feminine = (one: string) => one !== "dia" && /(a|ão|gem)$/.test(one);
/** O pacote tem várias, e na compra se marca só a primeira */
export function firstVisit([one]: VisitWord = CONSULT): { day: string; prefer: string } {
  const [the, first] = feminine(one) ? ["a", "primeira"] : ["o", "primeiro"];
  return { day: one === "dia" ? "Escolha o primeiro dia" : `Escolha o dia d${the} ${first} ${one}`, prefer: `Quando você prefere ${the} ${first} ${one}?` };
}
/** "Suas consultas", "Seus cortes" */
export const yourVisits = ([one, many]: VisitWord): string => `${feminine(one) ? "Suas" : "Seus"} ${many}`;
const SESSION: VisitWord = ["sessão", "sessões"];
const CARE: VisitWord = ["atendimento", "atendimentos"];
const CALL: VisitWord = ["visita", "visitas"];
const MEETING: VisitWord = ["reunião", "reuniões"];

export type MonthlyKit = {
  /** nome sugerido para o serviço */
  name: string;
  /** "Reeducação alimentar, …": o que esta profissão costuma vender assim */
  examples: string;
  /** quantas por mês é comum; null = não se conta */
  visits: number | null;
  word: VisitWord;
  /** preço de exemplo de 1 mês, em centavos, para a pessoa mudar; null = a profissão não recebe sugestão de preço */
  month: number | null;
};

const kit = (name: string, examples: string, visits: number | null, word: VisitWord, reais: number | null): MonthlyKit => ({ name, examples, visits, word, month: reais && reais * 100 });
const CARE_PLAN = "Acompanhamento";
const PLAN = "Plano do mês";
const UPKEEP = "Manutenção mensal";
const ADVICE = "Assessoria mensal";
const OTHER = kit(PLAN, "Atendimento toda semana, a cada 15 dias", null, CARE, 200);

const KITS: Partial<Record<PackId, MonthlyKit | null>> = {
  // aula é curso: matrícula, turma e aula (lib/course.ts)
  aulas: null,
  idiomas: null,
  nutri: kit(CARE_PLAN, "Acompanhamento nutricional, plano alimentar com retorno", 1, CONSULT, 250),
  psico: kit(CARE_PLAN, "Psicoterapia toda semana, atendimento de casal", 4, SESSION, 500),
  fisio: kit(CARE_PLAN, "Fisioterapia duas vezes por semana, pilates", 8, SESSION, 480),
  dentist: kit(CARE_PLAN, "Manutenção do aparelho", 1, CONSULT, null),
  fono: kit(CARE_PLAN, "Fonoterapia toda semana", 4, SESSION, null),
  ocupacional: kit(CARE_PLAN, "Terapia ocupacional toda semana", 4, SESSION, 480),
  veterinaria: kit(CARE_PLAN, "Acompanhamento de filhote, de animal idoso", 1, CONSULT, null),
  "banho-tosa": kit(PLAN, "Banho toda semana, banho e tosa", 4, ["banho", "banhos"], 160),
  adestrador: kit(PLAN, "Adestramento toda semana", 4, ["aula", "aulas"], 320),
  barbeiro: kit(PLAN, "Corte toda semana, corte e barba", 4, ["corte", "cortes"], 120),
  cabelo: kit(PLAN, "Escova toda semana, hidratação", 4, CARE, 200),
  unhas: kit(PLAN, "Manicure toda semana, manutenção do gel", 4, CARE, 140),
  cilios: kit(PLAN, "Manutenção dos cílios, sobrancelha", 2, CARE, 160),
  sobrancelhas: kit(PLAN, "Design de sobrancelha a cada 15 dias, com henna", 2, CARE, 60),
  estetica: kit(PLAN, "Limpeza de pele, cuidados com o corpo", 2, SESSION, 200),
  maquiagem: kit(PLAN, "Maquiagem para trabalho, para gravação", 4, CARE, 400),
  depilacao: kit(PLAN, "Depilação todo mês", 1, SESSION, 120),
  massagem: kit(PLAN, "Massagem toda semana, drenagem", 4, SESSION, 320),
  podologia: kit(PLAN, "Cuidado dos pés todo mês", 1, CARE, 90),
  personal: kit("Treino do mês", "Treino três vezes por semana, treino em dupla", 12, ["treino", "treinos"], 400),
  eletricista: kit(UPKEEP, "Revisão elétrica de empresa, de condomínio", 1, CALL, 200),
  encanador: kit(UPKEEP, "Revisão hidráulica de empresa, de condomínio", 1, CALL, 200),
  "ar-condicionado": kit(UPKEEP, "Limpeza dos aparelhos de empresa, de clínica", 1, CALL, 200),
  pintor: kit(UPKEEP, "Retoque de pintura de empresa, de condomínio", 1, CALL, 200),
  pedreiro: kit(UPKEEP, "Pequenos reparos de empresa, de condomínio", 1, CALL, 200),
  serralheiro: kit(UPKEEP, "Revisão de portões de empresa, de condomínio", 1, CALL, 200),
  jardineiro: kit(UPKEEP, "Corte de grama, poda e adubo", 2, CALL, 200),
  piscineiro: kit(UPKEEP, "Limpeza da piscina toda semana", 4, CALL, 280),
  diarista: kit(PLAN, "Faxina toda semana, a cada 15 dias", 4, ["diária", "diárias"], 600),
  cuidadora: kit(PLAN, "Companhia de dia, à noite", null, ["dia", "dias"], null),
  "lava-jato": kit(PLAN, "Lavagem toda semana, a cada 15 dias", 4, ["lavagem", "lavagens"], 180),
  mecanico: kit(UPKEEP, "Revisão de carros de empresa", 1, CALL, 200),
  dedetizacao: kit(UPKEEP, "Controle de pragas em empresa, em restaurante", 1, CALL, 200),
  frete: kit(PLAN, "Entregas toda semana, transporte fixo", 4, ["viagem", "viagens"], 600),
  "assistencia-tecnica": kit("Suporte mensal", "Suporte de computador, de rede", 1, CALL, 200),
  fotografo: kit(PLAN, "Fotos de produtos, fotos para redes sociais", 1, ["ensaio", "ensaios"], 400),
  projeto: kit(CARE_PLAN, "Acompanhamento de obra", 2, CALL, 600),
  design: kit(PLAN, "Artes para redes sociais, para cardápio", null, ["entrega", "entregas"], 600),
  contador: kit(ADVICE, "Contabilidade de MEI, de empresa", null, MEETING, 200),
  advogado: kit(ADVICE, "Assessoria para empresa", null, MEETING, null),
  despachante: kit(ADVICE, "Documentos de carros de empresa", null, CARE, 200),
  corretor: kit(ADVICE, "Cuidado de imóvel alugado", null, CALL, null),
};

/** Nome, exemplos e números de partida; null = professor e escola, que usam o curso */
export function monthlyKit(id: PackId | null | undefined): MonthlyKit | null {
  const own = id ? KITS[id] : undefined;
  return own === undefined ? OTHER : own;
}

/** A linha "Por mês" em "Como você cobra?", como as de chargeOptions */
export function monthlyOption(id: PackId | null | undefined): { name: string; examples: string; sample: string } | null {
  const k = monthlyKit(id);
  return k && { name: "Por mês", examples: k.examples, sample: ([1, 3] as const).map((n) => monthsName(n) + (k.month ? ` ${money(k.month * n)}` : "")).join(" · ") };
}

/* --------------------------- o que o cliente lê --------------------------- */

/** "3 meses, 1 consulta por mês" */
export const monthlyText = (months: number, visits: number | null, word: VisitWord = CONSULT) => `${monthsName(months)}${visits ? `, ${visits} ${word[visits === 1 ? 0 : 1]} por mês` : ""}`;
/** "R$ 600,00 pelos 3 meses": nunca o valor dividido por mês, que parece cobrança que se repete */
export const monthlyPrice = (cents: number, months: number) => `${money(cents)} ${months === 1 ? "por" : "pelos"} ${monthsName(months)}`;
/** Sempre junto do preço */
export const MONTHLY_ONCE = "O preço é do período todo. Nada é cobrado sozinho depois.";
