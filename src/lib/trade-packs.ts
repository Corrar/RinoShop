/**
 * O que cada profissão ou serviço costuma oferecer: serviços com tempo e jeito de cobrar, perguntas ao
 * lojista, exemplos e cuidados. Lugar único: listas prontas, assistente, exemplos dos campos e conferência
 * leem daqui. Puro, sem servidor.
 *
 * Preço é exemplo redondo para a pessoa mudar, nunca afirmação de mercado.
 */
import type { CatalogExamples } from "./catalog-examples";
import { centsToInput } from "./format";
import type { MeasureUnit } from "./measure";
import type { ServiceKind } from "./service-kinds";
import type { RETURN_DAYS } from "./service-product";
import type { ServiceQuestion } from "./service-questions";
import { AIMED, NO_TRADE, TRADES, tradeOf, type KitStore } from "./trade-kits";
import { normalize } from "./utils";
import { storeKindOf } from "./verticals";

type Question = Omit<ServiceQuestion, "id">;

export type ServiceSuggestion = {
  name: string;
  section: string;
  /** centavos; QUOTE = 0 */
  price: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  durationMin: number | null;
  /** por quantidade: nome e preço de cada uma (`price` é o da menor) */
  packs?: readonly (readonly [string, number])[];
  /** preço por hora, por diária… */
  unit?: MeasureUnit;
  /** o que perguntar neste item (sem elas, só o sob orçamento leva as do ramo) */
  questions?: readonly Question[];
  /** quando o cliente costuma voltar, em dias */
  returnDays?: (typeof RETURN_DAYS)[number];
  /** uma linha do que está incluso */
  description?: string;
};

export type PackId =
  | "nutri" | "psico" | "fisio" | "dentist" | "fono" | "ocupacional" | "veterinaria" | "banho-tosa" | "adestrador"
  | "barbeiro" | "cabelo" | "unhas" | "cilios" | "sobrancelhas" | "estetica" | "maquiagem" | "depilacao" | "massagem" | "podologia" | "tatuagem"
  | "personal" | "aulas" | "idiomas"
  | "eletricista" | "encanador" | "ar-condicionado" | "pintor" | "pedreiro" | "marceneiro" | "serralheiro" | "jardineiro" | "piscineiro"
  | "diarista" | "cuidadora" | "costureira" | "lava-jato" | "mecanico" | "borracharia" | "chaveiro" | "montador" | "dedetizacao" | "frete"
  | "assistencia-tecnica" | "eletrodomesticos" | "fotografo" | "som" | "decoracao-festa" | "cerimonial"
  | "projeto" | "design" | "contador" | "advogado" | "despachante" | "corretor";

/** Pergunta ao lojista que muda o cadastro; `choices` são os botões */
export type PackAsk = { id: string; question: string; choices: string[]; why?: string };

export type TradePack = {
  id: PackId;
  label: string;
  kind: ServiceKind;
  services: ServiceSuggestion[];
  /** até 4, da que mais muda o cadastro para a que menos muda */
  asks: PackAsk[];
  /** o que a pessoa escreveria ao assistente, na voz dela */
  story: string;
  /** troca os exemplos do ramo: { ...catalogExamples(loja), ...pack.examples } */
  examples: Partial<CatalogExamples>;
  tips: string[];
  /** regra de propaganda da profissão, com a fonte ao lado */
  careful: {
    /** não sugerir promoção, cupom, brinde nem sorteio */
    noPromo?: boolean;
    /** não sugerir promessa de resultado nem antes e depois */
    noResults?: boolean;
    /** não sugerir preço: tudo sob orçamento */
    quoteOnly?: boolean;
    /** a regra em uma frase, para a tela */
    note?: string;
  };
};

/* ------------------------------ montagem ------------------------------ */

type More = Pick<ServiceSuggestion, "questions" | "returnDays" | "description">;
/** preços em reais; o app guarda em centavos */
const fixed = (name: string, section: string, reais: number, durationMin: number, more?: More): ServiceSuggestion => ({ name, section, price: reais * 100, priceType: "FIXED", durationMin, ...more });
const from = (name: string, section: string, reais: number, durationMin: number, more?: More): ServiceSuggestion => ({ name, section, price: reais * 100, priceType: "FROM", durationMin, ...more });
/** sob orçamento; com tempo, o cliente marca horário mesmo sem preço */
const quote = (name: string, section: string, questions?: readonly Question[], durationMin: number | null = null, more?: More): ServiceSuggestion => ({ name, section, price: 0, priceType: "QUOTE", durationMin, ...(questions ? { questions } : {}), ...more });
/** por hora, m², metro ou diária */
const per = (unit: MeasureUnit, name: string, section: string, reais: number, more?: More): ServiceSuggestion => ({ name, section, price: reais * 100, priceType: "FIXED", durationMin: null, unit, ...more });
/** por quantidade */
const packs = (name: string, section: string, list: readonly (readonly [string, number])[], durationMin: number | null = null, more?: More): ServiceSuggestion => ({
  name, section, price: list[0][1] * 100, priceType: "FIXED", durationMin, packs: list.map(([n, reais]) => [n, reais * 100] as const), ...more,
});

const ask = (label: string, required = true): Question => ({ label, kind: "text", required });
const yesNo = (label: string): Question => ({ label, kind: "yesno", required: false });

/* foto e vídeo: a sacola só deixa escolher até 14 dias (60 com horário marcado), e festa se marca com meses. A data vai na pergunta */
const PHOTO_WHERE = ask("Em qual cidade e local vai ser?");
export const PHOTO_ASKS: Question[] = [ask("Qual é a ocasião e a data?"), ask("Quantas pessoas?", false), PHOTO_WHERE];

const WHAT = ask("O que precisa ser feito?");
const PLACE = ask("Bairro e cidade");
const SIZE_M2 = ask("Tamanho aproximado (m²)", false);
const JOB = [WHAT, PLACE];
const MEASURED_JOB = [WHAT, SIZE_M2, PLACE];
const CAR = [ask("Modelo e ano do veículo"), WHAT];
const PARTY = [ask("Qual é a data da festa?"), ask("Quantas pessoas?", false), PHOTO_WHERE];

/* perguntas que servem para várias profissões */
const ASK_WHERE: PackAsk = { id: "onde", question: "Onde você atende?", choices: ["No meu espaço", "Na casa do cliente", "Nos dois"], why: "Muda o endereço e a taxa de deslocamento." };
const ASK_CLINIC: PackAsk = { id: "onde", question: "Como você atende?", choices: ["No consultório", "Em casa", "Online", "Mais de um jeito"], why: "Cada jeito pode virar um serviço." };
const ASK_INSURANCE: PackAsk = { id: "convenio", question: "Atende por convênio?", choices: ["Só particular", "Convênio também"], why: "O paciente já escolhe na hora de marcar." };
const ASK_SESSIONS: PackAsk = { id: "pacote", question: "Você faz pacote de sessões?", choices: ["Sim", "Não"], why: "Entra como um serviço por quantidade." };
const ASK_MONTHLY: PackAsk = { id: "mensal", question: "Tem atendimento por mês?", choices: ["Sim", "Não"], why: "Entra como um serviço próprio, cobrado em Por mês." };
const ASK_VISIT: PackAsk = { id: "visita", question: "Cobra a visita para ver o serviço?", choices: ["Não cobro", "Cobro", "Cobro e abato no serviço"], why: "O cliente já sabe antes de chamar." };
const ASK_MATERIAL: PackAsk = { id: "material", question: "O material entra no preço?", choices: ["Só mão de obra", "Com material", "Dos dois jeitos"], why: "Vai escrito na descrição, sem surpresa." };
const ASK_URGENT: PackAsk = { id: "urgencia", question: "Atende à noite ou no fim de semana?", choices: ["Sim, com acréscimo", "Sim, mesmo preço", "Não"], why: "O acréscimo vira um adicional." };
const ASK_CAR: PackAsk = { id: "porte", question: "O preço muda com o tamanho do carro?", choices: ["Sim", "Não"], why: "O cliente escolhe o porte e vê o preço certo." };
const ASK_FETCH: PackAsk = { id: "busca", question: "Você busca e entrega?", choices: ["Sim, com taxa", "Sim, sem taxa", "Não"], why: "Vira uma opção no pedido." };
const ASK_PRICED = (choices: string[]): PackAsk => ({ id: "cobra", question: "Como você cobra?", choices, why: "Define o jeito do preço de cada serviço." });

type Def = Omit<TradePack, "id" | "examples"> & { examples: Required<Pick<CatalogExamples, "description" | "options" | "combo" | "tags" | "questions">> };

const HAIR_LENGTH: PackAsk = { id: "comprimento", question: "O preço muda com o comprimento do cabelo?", choices: ["Sim", "Não"], why: "O cliente escolhe curto, médio ou longo." };
const NAILS_EXAMPLES = { description: "Cutilagem, esmalte e acabamento. Uma coisa por linha.", options: "Esmalte comum ou em gel, decoração, retirada do gel.", combo: "manicure, pedicure e esmaltação em gel", tags: "gel, decorada, a domicílio", questions: "se já usa gel ou se quer unha decorada" };

function defs(): Record<PackId, Def> {
  return {
    /* ---------------- saúde ---------------- */
    nutri: {
      label: "Nutricionista",
      kind: "health",
      services: [
        fixed("Consulta nutricional", "Consultas", 180, 60, { returnDays: 30, description: "Conversa, medidas e plano alimentar." }),
        fixed("Retorno", "Consultas", 90, 30, { returnDays: 30, description: "Ajuste do plano e novas medidas." }),
        fixed("Avaliação corporal", "Avaliações", 80, 30, { returnDays: 60, description: "Peso, medidas e dobras." }),
      ],
      asks: [ASK_CLINIC, ASK_MONTHLY, ASK_INSURANCE, { id: "retorno", question: "O retorno está incluso na consulta?", choices: ["Sim", "Não, é cobrado"], why: "Se está incluso, vai escrito na consulta." }],
      story: "Sou nutricionista, atendo no consultório e online. A consulta dura 1 hora e custa 180 reais. O retorno é com 30 dias, dura meia hora e custa 90.",
      examples: { description: "O que tem na consulta e o que a pessoa leva para casa. Uma coisa por linha.", options: "Particular ou convênio, no consultório ou online.", combo: "consulta, retorno e avaliação corporal", tags: "esportiva, infantil, online", questions: "se é a primeira consulta ou qual é o convênio" },
      tips: ["Diga se o retorno está incluso.", "Coloque o tempo de cada consulta para a agenda marcar sozinha.", "Escreva seu CRN na descrição da loja."],
      // CFN, Resolução 599/2018, arts. 56 a 58: valor, promoção e sorteio não servem de propaganda; nada de imagem corporal ligada a resultado
      careful: { noPromo: true, noResults: true, note: "O conselho não deixa usar promoção, sorteio nem foto de resultado." },
    },
    psico: {
      label: "Psicóloga(o)",
      kind: "health",
      services: [
        fixed("Consulta", "Consultas", 150, 60, { returnDays: 15, description: "Atendimento individual, com sigilo." }),
        fixed("Avaliação", "Avaliações", 200, 60),
        fixed("Terapia de casal", "Consultas", 220, 90, { returnDays: 15 }),
      ],
      asks: [ASK_CLINIC, { id: "publico", question: "Quem você atende?", choices: ["Adultos", "Crianças", "Casais", "Todos"], why: "Cada público pode virar um serviço." }, ASK_INSURANCE],
      story: "Sou psicóloga e atendo adultos e casais, no consultório e online. Cada consulta dura 1 hora e custa 150 reais, uma vez por semana.",
      examples: { description: "Para quem é, quanto dura e como funciona. Uma coisa por linha.", options: "Particular ou convênio, no consultório ou online.", combo: "quatro consultas no mês", tags: "adulto, infantil, online", questions: "se é a primeira consulta ou qual é o convênio" },
      tips: ["Crie um serviço para o atendimento online, se fizer.", "Escreva seu nome completo e o número do CRP na loja.", "Nunca peça detalhes do caso no pedido."],
      // CFP, Código de Ética (Resolução 010/2005), art. 20, "d" e "e": preço não é propaganda e não há previsão taxativa de resultado.
      // Nota Técnica CFP 1/2022: sem "desconto" nem "pacote promocional", e cupom promocional e sorteio não são permitidos
      careful: { noPromo: true, noResults: true, note: "O conselho não deixa usar o preço como propaganda nem prometer resultado." },
    },
    fisio: {
      label: "Fisioterapeuta",
      kind: "health",
      services: [
        fixed("Avaliação", "Avaliações", 120, 60),
        fixed("Sessão de fisioterapia", "Sessões", 90, 60),
        fixed("Atendimento em casa", "Sessões", 130, 60),
        fixed("Drenagem linfática", "Sessões", 110, 60),
        fixed("Aula de pilates", "Pilates", 60, 60),
      ],
      asks: [ASK_CLINIC, ASK_SESSIONS, ASK_INSURANCE, { id: "pilates", question: "Dá aula de pilates?", choices: ["Sim", "Não"], why: "A aula pode ter turma e vagas." }],
      story: "Sou fisioterapeuta, atendo na clínica e na casa do paciente. A avaliação custa 120 reais e cada sessão de 1 hora custa 90.",
      examples: { description: "Quanto dura e o que levar. Uma coisa por linha.", options: "Particular ou convênio, na clínica ou em casa.", combo: "avaliação e quatro sessões", tags: "pilates, idoso, em casa", questions: "se é a primeira sessão ou qual é o convênio" },
      tips: ["Deixe a avaliação como primeiro serviço.", "Escreva seu nome, a profissão e o CREFITO na loja.", "Separe o atendimento em casa, com o preço dele."],
      // COFFITO, Resolução 424/2013, arts. 15 (III e V), 39 e 40 (I): nada de assistência gratuita ou ínfima, terapia infalível, comparação de fotos nem divulgar honorário de forma indigna
      careful: { noPromo: true, noResults: true, note: "O conselho não deixa prometer resultado nem usar sessão barata ou de graça como propaganda." },
    },
    dentist: {
      label: "Dentista",
      kind: "health",
      services: [
        quote("Avaliação", "Consultas", undefined, 30),
        quote("Limpeza", "Tratamentos", undefined, 60, { returnDays: 90 }),
        quote("Consulta", "Consultas", undefined, 30),
        quote("Restauração", "Tratamentos", undefined, 60),
        quote("Clareamento", "Tratamentos", undefined, 60),
        quote("Extração", "Tratamentos", undefined, 60),
        quote("Manutenção do aparelho", "Aparelho", undefined, 30, { returnDays: 30 }),
        quote("Atendimento infantil", "Consultas", undefined, 45),
      ],
      asks: [ASK_INSURANCE, { id: "aparelho", question: "Você coloca aparelho?", choices: ["Sim", "Não"], why: "A manutenção volta todo mês na agenda." }, { id: "crianca", question: "Atende crianças?", choices: ["Sim", "Não"], why: "Vira um serviço próprio, fácil de achar." }],
      story: "Sou dentista e atendo na clínica, particular e convênio. Faço avaliação de 30 minutos, limpeza de 1 hora, restauração e manutenção de aparelho.",
      examples: { description: "Como é o atendimento e quanto dura. Uma coisa por linha.", options: "Particular ou convênio.", combo: "avaliação e limpeza", tags: "infantil, aparelho, convênio", questions: "se é a primeira consulta ou qual é o convênio" },
      tips: ["Comece pela avaliação: o valor sai depois dela.", "Coloque o tempo de cada serviço para a agenda marcar sozinha.", "Escreva o nome do responsável e o número do CRO na loja."],
      // CFO, Resolução 118/2012, arts. 20 (VIII), 43 e 44 (I, IX, X e XII): anúncio sem preço, serviço grátis, prêmio nem antes e depois (a Resolução 271/2025 mudou outros incisos)
      careful: { noPromo: true, noResults: true, quoteOnly: true, note: "O conselho não deixa anunciar preço, serviço de graça nem antes e depois." },
    },
    fono: {
      label: "Fonoaudióloga(o)",
      kind: "health",
      services: [
        quote("Avaliação", "Avaliações", undefined, 60),
        quote("Sessão de fonoaudiologia", "Sessões", undefined, 45),
        quote("Teste da orelhinha", "Exames", undefined, 30),
        quote("Audiometria", "Exames", undefined, 30),
      ],
      asks: [ASK_CLINIC, { id: "publico", question: "Quem você atende?", choices: ["Crianças", "Adultos", "Todos"], why: "Ajuda a família a achar você." }, ASK_INSURANCE, { id: "exames", question: "Faz exame de audição?", choices: ["Sim", "Não"], why: "Cada exame vira um serviço." }],
      story: "Sou fonoaudióloga e atendo crianças e adultos no consultório. A avaliação dura 1 hora e cada sessão dura 45 minutos, uma vez por semana.",
      examples: { description: "Para quem é, quanto dura e o que levar. Uma coisa por linha.", options: "Particular ou convênio, no consultório ou em casa.", combo: "avaliação e quatro sessões", tags: "infantil, adulto, audiometria", questions: "se é a primeira consulta ou qual é o convênio" },
      tips: ["Comece pela avaliação.", "Combine o valor na conversa, não no anúncio.", "Escreva o número do CRFa na loja."],
      // CFFa, Código de Ética (Resolução 640/2021), art. 37, I e VI: é infração anunciar preço, desconto e sorteio, ou procedimento sem eficácia comprovada
      careful: { noPromo: true, noResults: true, quoteOnly: true, note: "O conselho não deixa anunciar preço, desconto nem sorteio." },
    },
    ocupacional: {
      label: "Terapeuta ocupacional",
      kind: "health",
      services: [
        fixed("Avaliação", "Avaliações", 150, 60),
        fixed("Sessão de terapia ocupacional", "Sessões", 120, 45),
        fixed("Atendimento em casa", "Sessões", 160, 60),
        fixed("Orientação à família", "Consultas", 120, 60),
      ],
      asks: [ASK_CLINIC, { id: "publico", question: "Quem você atende?", choices: ["Crianças", "Adultos", "Idosos", "Todos"], why: "Ajuda a família a achar você." }, ASK_SESSIONS, ASK_INSURANCE],
      story: "Sou terapeuta ocupacional e atendo crianças no consultório e idosos em casa. A avaliação custa 150 reais e cada sessão de 45 minutos custa 120.",
      examples: { description: "Para quem é, quanto dura e o que levar. Uma coisa por linha.", options: "Particular ou convênio, no consultório ou em casa.", combo: "avaliação e quatro sessões", tags: "infantil, idoso, em casa", questions: "se é a primeira consulta ou qual é o convênio" },
      tips: ["Deixe a avaliação como primeiro serviço.", "Separe o atendimento em casa, com o preço dele.", "Escreva seu nome e o CREFITO na loja."],
      // COFFITO, Resolução 425/2013, arts. 15 (III e V), 39 e 40 (I): as mesmas regras da fisioterapia
      careful: { noPromo: true, noResults: true, note: "O conselho não deixa prometer resultado nem usar sessão barata ou de graça como propaganda." },
    },
    podologia: {
      label: "Podóloga(o)",
      kind: "health",
      services: [
        fixed("Podologia completa", "Atendimentos", 90, 60, { returnDays: 30, description: "Corte, limpeza, lixamento e hidratação." }),
        fixed("Corte técnico das unhas", "Atendimentos", 50, 30, { returnDays: 30 }),
        from("Unha encravada", "Atendimentos", 100, 60, { returnDays: 15 }),
        from("Remoção de calos", "Atendimentos", 70, 45, { returnDays: 45 }),
        fixed("Reflexologia dos pés", "Bem-estar", 80, 45),
      ],
      asks: [ASK_WHERE, { id: "idoso", question: "Vai até quem não pode sair de casa?", choices: ["Sim, com taxa", "Sim, sem taxa", "Não"], why: "Vira um serviço próprio." }, ASK_SESSIONS],
      story: "Sou podóloga e atendo no meu espaço. A podologia completa dura 1 hora e custa 90 reais. Também vou até a casa de idosos.",
      examples: { description: "O que está incluso no atendimento, uma coisa por linha.", options: "No meu espaço ou em casa.", combo: "podologia completa e reflexologia", tags: "idoso, em casa, com hora marcada", questions: "se é a primeira vez ou se prefere em casa" },
      tips: ["Marque a volta em 30 dias: o app avisa o cliente.", "Separe o atendimento em casa, com o preço dele."],
      careful: {},
    },

    /* ---------------- pet ---------------- */
    veterinaria: {
      label: "Veterinária(o)",
      kind: "pet",
      services: [
        quote("Consulta", "Consultas", undefined, 30),
        quote("Retorno", "Consultas", undefined, 30),
        quote("Vacina", "Vacinas", undefined, 15),
        quote("Consulta em casa", "Consultas", undefined, 60),
        quote("Castração", "Cirurgias"),
        quote("Exame de sangue", "Exames", undefined, 15),
        quote("Ultrassom", "Exames", undefined, 30),
      ],
      asks: [{ id: "animais", question: "Quais animais você atende?", choices: ["Cães e gatos", "Animais grandes", "Todos"], why: "Vai escrito na descrição." }, ASK_WHERE, { id: "cirurgia", question: "Faz cirurgia?", choices: ["Sim", "Não"], why: "Cirurgia sempre passa por consulta antes." }, { id: "banho", question: "Também dá banho e tosa?", choices: ["Sim", "Não"], why: "Entra em outra seção." }],
      story: "Tenho uma clínica veterinária, atendo cães e gatos. A consulta dura 30 minutos, aplico vacina e faço castração depois de uma avaliação.",
      examples: { description: "Para quais animais é e o que levar. Uma coisa por linha.", options: "Porte do pet, na clínica ou em casa.", combo: "consulta e vacina", tags: "cães, gatos, em casa", questions: "o nome, a raça e a idade do pet" },
      tips: ["Peça a carteira de vacinação na descrição.", "Deixe a cirurgia para depois da consulta.", "Escreva o nome do responsável e o número do CRMV na loja."],
      // CFMV, Resolução 1138/2016, arts. 14 e 15 (sem preço em rede social, grátis nem valor promocional), e Resolução 1649/2025, art. 6º, III e V
      careful: { noPromo: true, noResults: true, quoteOnly: true, note: "O conselho não deixa divulgar preço, valor promocional nem serviço de graça." },
    },
    "banho-tosa": {
      label: "Banho e tosa",
      kind: "pet",
      services: PET.map((s) => ({ ...s, ...(["Banho", "Hidratação de pelo"].includes(s.name) ? { returnDays: 15 as const } : { returnDays: 30 as const }) })),
      asks: [{ id: "porte", question: "O preço muda com o porte do pet?", choices: ["Sim", "Não"], why: "O cliente escolhe o porte e vê preço e tempo." }, { id: "pelo", question: "Pelo comprido custa mais?", choices: ["Sim", "Não"], why: "Vira uma escolha com acréscimo." }, ASK_FETCH, { id: "pacote", question: "Tem pacote de banhos no mês?", choices: ["Sim", "Não"], why: "Entra como um serviço por quantidade." }],
      story: "Tenho um banho e tosa. O banho começa em 40 reais e muda com o porte. A tosa completa começa em 70. Busco o pet em casa.",
      examples: { description: "Secagem, corte de unhas, limpeza dos ouvidos. Uma coisa por linha.", options: "Porte, tamanho do pelo, busca em casa.", combo: "banho, tosa higiênica e hidratação", tags: "pelo longo, gato, busca em casa", questions: "a raça do pet ou se ele fica agitado" },
      tips: ["Use o porte como opção: um serviço só, com o preço de cada um.", "Marque a volta em 15 ou 30 dias: o app lembra o dono."],
      careful: {},
    },
    adestrador: {
      label: "Adestrador(a)",
      kind: "pet",
      services: [
        fixed("Avaliação do cão", "Aulas", 80, 60, { description: "Conversa com o dono e primeiros exercícios." }),
        fixed("Aula de adestramento", "Aulas", 90, 60),
        packs("Pacote de adestramento", "Aulas", [["4 aulas", 320], ["8 aulas", 600], ["12 aulas", 850]], 60),
        fixed("Socialização de filhotes", "Aulas", 80, 45),
        fixed("Passeio educativo", "Passeios", 40, 45),
      ],
      asks: [ASK_WHERE, { id: "pacote", question: "Você vende pacote de aulas?", choices: ["Sim", "Não"], why: "O dono escolhe quantas aulas quer." }, { id: "passeio", question: "Também passeia com cães?", choices: ["Sim", "Não"], why: "Entra como outro serviço." }],
      story: "Sou adestrador e vou até a casa do dono. Cada aula dura 1 hora e custa 90 reais. O pacote de 8 aulas sai por 600.",
      examples: { description: "O que o cão aprende e quanto dura a aula. Uma coisa por linha.", options: "Quantidade de aulas, na minha área ou em casa.", combo: "avaliação e quatro aulas", tags: "filhote, em casa, obediência", questions: "a raça, a idade e o que o cão precisa aprender" },
      tips: ["Comece por uma avaliação do cão.", "Venda o pacote por quantidade de aulas, em um serviço só."],
      careful: {},
    },

    /* ---------------- beleza e corpo ---------------- */
    barbeiro: {
      label: "Barbeiro",
      kind: "beauty",
      services: [
        fixed("Corte masculino", "Cabelo", 35, 30, { returnDays: 30 }),
        fixed("Barba", "Barba", 25, 30, { returnDays: 15 }),
        fixed("Corte + barba", "Cabelo", 55, 60, { returnDays: 30 }),
        fixed("Sobrancelha", "Sobrancelha", 15, 15, { returnDays: 30 }),
        fixed("Pezinho", "Cabelo", 10, 15, { returnDays: 15 }),
      ],
      asks: [{ id: "equipe", question: "Quantos barbeiros atendem?", choices: ["Só eu", "2 ou 3", "4 ou mais"], why: "Cada um pode ter a sua agenda." }, { id: "crianca", question: "Corte infantil tem outro preço?", choices: ["Sim", "Não"], why: "Vira um serviço próprio." }, { id: "clube", question: "Tem plano por mês?", choices: ["Sim", "Não"], why: "Entra como um serviço próprio, cobrado em Por mês." }],
      story: "Tenho uma barbearia com dois barbeiros. O corte custa 35 reais e leva meia hora. A barba custa 25. Corte com barba sai por 55.",
      examples: { description: "Lavagem, acabamento na navalha, finalização. Uma coisa por linha.", options: "Lavagem, sobrancelha, barboterapia.", combo: "corte, barba e sobrancelha", tags: "degradê, navalha, infantil", questions: "se prefere máquina ou tesoura" },
      tips: ["Junte corte e barba em um serviço só, com o tempo dos dois.", "Marque a volta em 30 dias: o app chama o cliente de novo.", "Ponha foto dos seus cortes em Trabalhos."],
      careful: {},
    },
    cabelo: {
      label: "Cabeleireira(o)",
      kind: "beauty",
      services: [
        from("Corte feminino", "Cabelo", 60, 60, { returnDays: 60 }),
        fixed("Corte masculino", "Cabelo", 35, 30, { returnDays: 30 }),
        from("Escova", "Cabelo", 45, 45, { returnDays: 15 }),
        from("Hidratação", "Tratamentos", 60, 60, { returnDays: 30 }),
        from("Coloração", "Cor", 120, 120, { returnDays: 30 }),
        from("Luzes", "Cor", 250, 240, { returnDays: 90 }),
        from("Escova progressiva", "Tratamentos", 180, 180, { returnDays: 90 }),
        fixed("Manicure e pedicure", "Unhas", 50, 90, { returnDays: 15 }),
      ],
      asks: [HAIR_LENGTH, { id: "equipe", question: "Quantas pessoas atendem?", choices: ["Só eu", "2 ou 3", "4 ou mais"], why: "Cada uma pode ter a sua agenda." }, ASK_WHERE, { id: "unhas", question: "Também faz unhas?", choices: ["Sim", "Não"], why: "Entram em outra seção." }],
      story: "Tenho um salão e somos duas. O corte feminino começa em 60 reais, a escova em 45 e muda com o comprimento. Luzes levam umas 4 horas.",
      examples: { description: "Lavagem, produto usado, finalização. Uma coisa por linha.", options: "Comprimento do cabelo, lavagem, hidratação.", combo: "corte, hidratação e escova", tags: "cacheado, loiro, noiva", questions: "o comprimento do cabelo ou se já tem química" },
      tips: ["Use “a partir de” quando o preço muda com o cabelo.", "Coloque o tempo de cor e luzes: a agenda não aperta.", "Mostre seus trabalhos: é o que mais ajuda a escolher."],
      careful: {},
    },
    unhas: {
      label: "Manicure",
      kind: "beauty",
      services: [
        fixed("Manicure", "Unhas", 30, 45, { returnDays: 15 }),
        fixed("Pedicure", "Unhas", 35, 45, { returnDays: 15 }),
        fixed("Manicure e pedicure", "Unhas", 60, 90, { returnDays: 15 }),
        from("Unha em gel", "Alongamento", 120, 120, { returnDays: 20 }),
        from("Manutenção do gel", "Alongamento", 80, 90, { returnDays: 20 }),
        fixed("Esmaltação em gel", "Unhas", 60, 60, { returnDays: 20 }),
      ],
      asks: [ASK_WHERE, { id: "gel", question: "Faz alongamento em gel ou fibra?", choices: ["Sim", "Não"], why: "A manutenção volta a cada 20 dias." }, { id: "decorada", question: "Unha decorada custa mais?", choices: ["Sim, por unha", "Sim, valor único", "Não"], why: "Vira um adicional." }],
      story: "Sou manicure e atendo em casa e no meu espaço. Pé e mão custam 60 reais e levam 1 hora e meia. Unha em gel começa em 120.",
      examples: NAILS_EXAMPLES,
      tips: ["Separe colocar e manter o gel: tempo e preço são outros.", "Deixe a decoração como adicional.", "Marque a volta: o app chama a cliente de novo."],
      careful: {},
    },
    cilios: {
      label: "Cílios e sobrancelha",
      kind: "beauty",
      services: [
        from("Extensão de cílios fio a fio", "Cílios", 120, 120, { returnDays: 20 }),
        from("Extensão de cílios volume", "Cílios", 150, 150, { returnDays: 20 }),
        from("Manutenção dos cílios", "Cílios", 80, 90, { returnDays: 20 }),
        fixed("Lash lifting", "Cílios", 100, 60, { returnDays: 45 }),
        fixed("Design de sobrancelha", "Sobrancelha", 30, 30, { returnDays: 20 }),
        fixed("Sobrancelha com henna", "Sobrancelha", 45, 45, { returnDays: 20 }),
      ],
      asks: [ASK_WHERE, { id: "manutencao", question: "Até quantos dias conta como manutenção?", choices: ["15 dias", "20 dias", "30 dias"], why: "Vai escrito no serviço, sem discussão depois." }, { id: "micro", question: "Faz micropigmentação?", choices: ["Sim", "Não"], why: "Entra com o retoque separado." }],
      story: "Sou lash designer. O fio a fio começa em 120 reais e leva 2 horas. A manutenção é até 20 dias e custa 80. Também faço sobrancelha.",
      examples: { description: "Efeito, tempo de duração e cuidados. Uma coisa por linha.", options: "Efeito, tamanho dos fios, remoção.", combo: "cílios e design de sobrancelha", tags: "fio a fio, volume, henna", questions: "se já usa extensão ou se tem alergia a cola" },
      tips: ["Escreva até quantos dias vale a manutenção.", "Deixe a remoção como adicional.", "Mostre fotos de cada efeito em Trabalhos."],
      careful: {},
    },
    sobrancelhas: {
      label: "Designer de sobrancelhas",
      kind: "beauty",
      services: [
        fixed("Design de sobrancelha", "Sobrancelha", 35, 30, { returnDays: 20 }),
        fixed("Design com henna", "Sobrancelha", 50, 45, { returnDays: 20 }),
        fixed("Design com coloração", "Sobrancelha", 60, 45, { returnDays: 30 }),
        fixed("Brow lamination", "Sobrancelha", 120, 60, { returnDays: 45, description: "Alinha os fios e já vem com o design." }),
        fixed("Buço", "Rosto", 15, 15, { returnDays: 20 }),
        from("Micropigmentação de sobrancelha", "Micropigmentação", 350, 150, { returnDays: 30, questions: [yesNo("Já fez micropigmentação antes?")] }),
        fixed("Retoque da micropigmentação", "Micropigmentação", 150, 90),
      ],
      asks: [ASK_WHERE, { id: "retoque", question: "O retoque da micropigmentação está incluso?", choices: ["Sim, o primeiro", "Não, é cobrado", "Não faço"], why: "Vai escrito no serviço, sem dúvida depois." }, { id: "teste", question: "Faz teste de alergia antes da henna?", choices: ["Sim, no dia", "Sim, um dia antes", "Não"], why: "A cliente já se programa antes de marcar." }],
      story: "Sou designer de sobrancelhas e atendo no meu espaço. O design custa 35 reais e leva meia hora. Com henna sai 50. Micropigmentação começa em 350.",
      examples: { description: "O que está incluso, quanto dura e os cuidados depois. Uma coisa por linha.", options: "Cor da henna, buço, retoque.", combo: "design com henna e buço", tags: "henna, natural, fio a fio", questions: "se já usou henna ou se tem alergia a tintura" },
      tips: ["Ponha várias fotos no próprio serviço: o resultado, um detalhe de perto e de frente.", "Marque a volta em 20 dias: o app lembra a cliente.", "Escreva se o retoque da micropigmentação está incluso."],
      careful: {},
    },
    estetica: {
      label: "Esteticista",
      kind: "beauty",
      services: [
        fixed("Limpeza de pele", "Rosto", 120, 90, { returnDays: 30 }),
        fixed("Hidratação facial", "Rosto", 100, 60, { returnDays: 30 }),
        fixed("Peeling", "Rosto", 130, 45, { returnDays: 30 }),
        fixed("Drenagem linfática", "Corpo", 100, 60, { returnDays: 15 }),
        fixed("Massagem modeladora", "Corpo", 100, 60, { returnDays: 15 }),
        packs("Pacote de sessões corporais", "Corpo", [["5 sessões", 450], ["10 sessões", 850]], 60),
      ],
      asks: [ASK_SESSIONS, ASK_WHERE, { id: "avaliacao", question: "Faz avaliação antes?", choices: ["Sim, sem custo", "Sim, cobrada", "Não"], why: "Vira o primeiro serviço da lista." }],
      story: "Sou esteticista. A limpeza de pele dura 1 hora e meia e custa 120 reais. A drenagem custa 100 e tenho pacote de 10 sessões.",
      examples: { description: "Etapas, produtos e cuidados depois. Uma coisa por linha.", options: "Área do corpo, quantidade de sessões.", combo: "limpeza de pele e hidratação facial", tags: "facial, corporal, relaxante", questions: "se tem alergia a algum produto" },
      tips: ["Venda o pacote por quantidade de sessões, em um serviço só.", "Escreva os cuidados de antes e de depois da sessão.", "Marque a volta em 30 dias na limpeza de pele."],
      careful: {},
    },
    maquiagem: {
      label: "Maquiadora",
      kind: "beauty",
      services: [
        fixed("Maquiagem social", "Maquiagem", 120, 60),
        fixed("Maquiagem e penteado", "Maquiagem", 200, 120),
        fixed("Penteado", "Penteado", 100, 60),
        from("Maquiagem de madrinha ou formanda", "Maquiagem", 150, 75),
        quote("Noiva", "Noivas", [ask("Qual é a data do casamento?"), PHOTO_WHERE, yesNo("Quer fazer um teste antes?")]),
        fixed("Curso de automaquiagem", "Aulas", 180, 120),
      ],
      asks: [ASK_WHERE, { id: "cilios", question: "Os cílios postiços estão inclusos?", choices: ["Sim", "Não, é à parte"], why: "Se é à parte, vira um adicional." }, { id: "grupo", question: "Atende grupo no mesmo dia?", choices: ["Sim", "Não"], why: "Madrinhas costumam marcar juntas." }],
      story: "Sou maquiadora e vou até a cliente. A maquiagem social custa 120 reais e leva 1 hora. Com penteado sai por 200. Noiva é sob orçamento.",
      examples: { description: "Preparo da pele, cílios, duração. Uma coisa por linha.", options: "Cílios postiços, penteado, no meu espaço ou em casa.", combo: "maquiagem, penteado e cílios postiços", tags: "noiva, formatura, 15 anos", questions: "a ocasião e o horário em que precisa estar pronta" },
      tips: ["Peça a hora em que a cliente precisa estar pronta.", "Deixe noiva sob orçamento, com data e local.", "Ponha suas fotos em Trabalhos."],
      careful: {},
    },
    depilacao: {
      label: "Depiladora",
      kind: "beauty",
      services: [
        fixed("Buço", "Rosto", 15, 15, { returnDays: 20 }),
        fixed("Axila", "Corpo", 25, 15, { returnDays: 20 }),
        fixed("Meia perna", "Corpo", 40, 30, { returnDays: 30 }),
        fixed("Perna inteira", "Corpo", 70, 45, { returnDays: 30 }),
        fixed("Virilha", "Corpo", 45, 30, { returnDays: 30 }),
        fixed("Virilha completa", "Corpo", 65, 45, { returnDays: 30 }),
        fixed("Costas ou peito", "Corpo", 60, 45, { returnDays: 30 }),
      ],
      asks: [{ id: "metodo", question: "Qual método você usa?", choices: ["Cera", "Linha", "Laser", "Mais de um"], why: "Cada método tem seu tempo e preço." }, { id: "publico", question: "Atende homens?", choices: ["Sim", "Não"], why: "Vai escrito na loja." }, ASK_SESSIONS],
      story: "Faço depilação com cera no meu espaço. Axila custa 25 reais, meia perna 40 e perna inteira 70. A cliente costuma voltar em 30 dias.",
      examples: { description: "Tipo de cera e cuidados depois. Uma coisa por linha.", options: "Cera quente ou fria, área extra.", combo: "axila, virilha e meia perna", tags: "cera, laser, masculino", questions: "se a pele é sensível a cera" },
      tips: ["Cadastre uma área por serviço: a cliente soma as que quer.", "Marque a volta em 30 dias: o app chama de novo."],
      careful: {},
    },
    massagem: {
      label: "Massoterapeuta",
      kind: "beauty",
      services: [
        fixed("Massagem relaxante", "Massagens", 120, 60, { returnDays: 30 }),
        fixed("Drenagem linfática", "Massagens", 110, 60, { returnDays: 15 }),
        fixed("Massagem desportiva", "Massagens", 130, 60, { returnDays: 30 }),
        fixed("Massagem com pedras quentes", "Massagens", 150, 75, { returnDays: 30 }),
        fixed("Quick massage", "Massagens", 40, 15, { description: "Na cadeira, com roupa." }),
        packs("Pacote de massagens", "Pacotes", [["4 sessões", 440], ["8 sessões", 840]], 60),
      ],
      asks: [ASK_WHERE, ASK_SESSIONS, { id: "tempo", question: "O cliente escolhe o tempo da massagem?", choices: ["Sim", "Não"], why: "Vira uma opção de 30, 60 ou 90 minutos." }],
      story: "Sou massoterapeuta e atendo no meu espaço e em casa. A massagem relaxante de 1 hora custa 120 reais. Tenho pacote de 4 sessões.",
      examples: { description: "Técnica, tempo e o que está incluso. Uma coisa por linha.", options: "Tempo da sessão, óleo aromático, em casa.", combo: "relaxante e escalda-pés", tags: "relaxante, em casa, casal", questions: "se prefere pressão leve ou forte" },
      tips: ["Coloque o tempo certo de cada massagem.", "Venda o pacote por quantidade de sessões, em um serviço só."],
      careful: {},
    },
    tatuagem: {
      label: "Tatuador(a)",
      kind: "other",
      services: [
        quote("Tatuagem personalizada", "Tatuagem", [ask("Qual é a ideia do desenho?"), ask("Tamanho e lugar do corpo"), yesNo("É cobertura de outra tatuagem?")]),
        fixed("Tatuagem pequena", "Tatuagem", 200, 60, { description: "Até 5 cm, desenho simples." }),
        from("Tatuagem média", "Tatuagem", 450, 180, { description: "Até 15 cm." }),
        fixed("Sessão de meio período", "Tatuagem", 700, 240),
        fixed("Retoque", "Tatuagem", 80, 45),
        fixed("Perfuração com joia", "Piercing", 90, 30),
      ],
      asks: [ASK_PRICED(["Por tamanho", "Por sessão", "Sob orçamento"]), { id: "sinal", question: "Pede sinal para reservar?", choices: ["Sim", "Não"], why: "Vai escrito no serviço." }, { id: "retoque", question: "O retoque está incluso?", choices: ["Sim", "Não, é cobrado"], why: "Evita dúvida depois." }, { id: "piercing", question: "Também coloca piercing?", choices: ["Sim", "Não"], why: "Entra em outra seção." }],
      story: "Sou tatuador, trabalho com traço fino e realismo. Tatuagem pequena custa 200 reais. As maiores são por orçamento, com a ideia e o tamanho.",
      examples: { description: "Tamanho, estilo e se o retoque está incluso. Uma coisa por linha.", options: "Tamanho, colorida ou preta, retoque.", combo: "tatuagem pequena e piercing", tags: "traço fino, realismo, cobertura", questions: "a ideia, o tamanho e o lugar do corpo" },
      tips: ["Peça a ideia, o tamanho e o lugar do corpo no orçamento.", "Mostre seus desenhos em Trabalhos.", "Escreva que só atende maior de 18 ou com o responsável."],
      careful: {},
    },
    personal: {
      label: "Personal trainer",
      kind: "other",
      services: [
        fixed("Aula avulsa", "Treinos", 80, 60),
        packs("Pacote de treinos", "Treinos", [["8 treinos", 560], ["12 treinos", 780], ["20 treinos", 1200]], 60),
        fixed("Avaliação física", "Avaliações", 90, 60, { returnDays: 90 }),
        fixed("Treino em dupla", "Treinos", 120, 60),
        fixed("Treino online do mês", "Online", 150, 30, { returnDays: 30, description: "Planilha de treino e ajuste por mensagem." }),
      ],
      asks: [{ id: "onde", question: "Onde você treina o aluno?", choices: ["Na academia", "Na casa dele", "Ao ar livre", "Online"], why: "Muda o endereço e o deslocamento." }, ASK_PRICED(["Por aula", "Por pacote", "Por mês"]), { id: "grupo", question: "Treina mais de um aluno por vez?", choices: ["Sim", "Não"], why: "Dupla e grupo têm outro preço." }],
      story: "Sou personal trainer e atendo na casa do aluno e no parque. A aula de 1 hora custa 80 reais e tenho pacote de 12 treinos no mês.",
      examples: { description: "Como é o treino e o que levar. Uma coisa por linha.", options: "Quantos treinos, sozinho ou em dupla.", combo: "avaliação física e oito treinos", tags: "em casa, ao ar livre, iniciante", questions: "o objetivo e os melhores horários" },
      tips: ["Venda o pacote por quantidade de treinos, em um serviço só.", "Refaça a avaliação a cada 90 dias: o app lembra o aluno.", "Escreva o número do CREF na loja."],
      careful: {},
    },
    aulas: {
      label: "Professor(a) particular",
      kind: "other",
      services: CLASSES,
      asks: [{ id: "onde", question: "Onde é a aula?", choices: ["No meu espaço", "Na casa do aluno", "Online", "Mais de um jeito"], why: "Muda o endereço e o deslocamento." }, ASK_PRICED(["Por aula", "Por pacote", "Por mês"]), { id: "turma", question: "Dá aula em grupo?", choices: ["Sim", "Não"], why: "A turma pode ter número de vagas." }],
      story: "Dou aula particular de matemática para o ensino médio, em casa e online. Cada aula de 1 hora custa 60 reais e tenho pacote de 4 aulas.",
      examples: { description: "O que o aluno aprende e para quem é. Uma coisa por linha.", options: "Quantas aulas, online ou presencial.", combo: "quatro aulas e material", tags: "online, iniciante, infantil", questions: "a série do aluno e a matéria" },
      tips: ["Venda o pacote por quantidade de aulas, em um serviço só.", "Crie uma aula experimental, com menos tempo."],
      careful: {},
    },
    idiomas: {
      label: "Professor(a) de idiomas",
      kind: "other",
      services: [
        fixed("Aula particular", "Aulas", 70, 60),
        packs("Pacote de aulas", "Aulas", [["4 aulas", 260], ["8 aulas", 480]], 60),
        fixed("Aula experimental", "Aulas", 30, 30),
        fixed("Aula em grupo", "Aulas", 40, 60),
        fixed("Conversação", "Aulas", 70, 60),
        fixed("Teste de nível", "Avaliações", 40, 30),
      ],
      asks: [{ id: "onde", question: "Onde é a aula?", choices: ["No meu espaço", "Na casa do aluno", "Online", "Mais de um jeito"], why: "Muda o endereço e o deslocamento." }, { id: "lingua", question: "Você ensina quantos idiomas?", choices: ["Um", "Dois ou mais"], why: "Cada idioma vira uma seção." }, ASK_PRICED(["Por aula", "Por pacote", "Por mês"]), { id: "material", question: "O material está incluso?", choices: ["Sim", "Não, é à parte"], why: "Vai escrito na descrição." }],
      story: "Sou professora de inglês e dou aula online e em casa. A aula de 1 hora custa 70 reais. Tenho pacote de 8 aulas e turma de conversação.",
      examples: { description: "Nível, material e como é a aula. Uma coisa por linha.", options: "Quantas aulas, online ou presencial.", combo: "teste de nível e quatro aulas", tags: "online, conversação, viagem", questions: "o nível do aluno e para que quer aprender" },
      tips: ["Ofereça uma aula experimental curta.", "Separe cada idioma em uma seção.", "Venda o pacote por quantidade de aulas."],
      careful: {},
    },

    /* ---------------- casa e obra ---------------- */
    eletricista: {
      label: "Eletricista",
      kind: "install",
      services: [
        fixed("Visita técnica", "Visitas", 80, 60),
        from("Troca de tomada ou interruptor", "Elétrica", 40, 30),
        fixed("Instalação de chuveiro", "Elétrica", 80, 60),
        from("Instalação de luminária ou lustre", "Elétrica", 70, 60),
        from("Instalação de ventilador de teto", "Elétrica", 120, 90),
        from("Troca de disjuntor", "Elétrica", 90, 60),
        quote("Instalação elétrica completa", "Obras", MEASURED_JOB),
      ],
      asks: [ASK_VISIT, ASK_MATERIAL, ASK_URGENT],
      story: "Sou eletricista. Troco tomada, instalo chuveiro por 80 reais e ventilador a partir de 120. A visita custa 80 e abato no serviço.",
      examples: { description: "O que está incluso e quem compra o material. Uma coisa por linha.", options: "Altura do serviço, 110 ou 220 volts, urgência.", combo: "chuveiro, tomada e luminária", tags: "urgência, residencial, comercial", questions: "o que precisa ser feito e se o aparelho já foi comprado" },
      tips: ["Diga se o material está no preço.", "Separe o que tem preço fechado do que precisa de visita.", "Deixe o atendimento à noite como adicional."],
      careful: {},
    },
    encanador: {
      label: "Encanador(a)",
      kind: "install",
      services: [
        fixed("Visita técnica", "Visitas", 80, 60),
        from("Troca de torneira", "Hidráulica", 60, 30),
        from("Troca de sifão ou flexível", "Hidráulica", 60, 30),
        from("Conserto de descarga", "Hidráulica", 100, 60),
        from("Desentupimento", "Hidráulica", 150, 90),
        from("Limpeza de caixa d'água", "Limpeza", 200, 120),
        quote("Conserto de vazamento", "Hidráulica", [ask("Onde está o vazamento?"), PLACE]),
        quote("Encanamento de obra", "Obras", MEASURED_JOB),
      ],
      asks: [ASK_VISIT, ASK_MATERIAL, ASK_URGENT],
      story: "Sou encanador. Troco torneira a partir de 60 reais, conserto descarga e desentupo pia. Vazamento eu preciso ver antes de dar o preço.",
      examples: { description: "O que está incluso e quem compra a peça. Uma coisa por linha.", options: "Peça inclusa ou não, urgência.", combo: "torneira, sifão e descarga", tags: "urgência, vazamento, desentupir", questions: "onde é o vazamento ou o entupimento" },
      tips: ["Diga se a peça está no preço.", "Peça uma foto do lugar no orçamento.", "Deixe o atendimento de urgência como adicional."],
      careful: {},
    },
    "ar-condicionado": {
      label: "Técnico de ar-condicionado",
      kind: "install",
      services: [
        from("Instalação de ar-condicionado", "Ar-condicionado", 450, 180),
        from("Limpeza de ar-condicionado", "Ar-condicionado", 150, 90),
        from("Carga de gás", "Ar-condicionado", 250, 90),
        fixed("Visita técnica", "Visitas", 80, 60),
        from("Desinstalação", "Ar-condicionado", 150, 90),
        quote("Conserto de ar-condicionado", "Ar-condicionado", [ask("Marca e potência (BTUs)"), ask("O que está acontecendo?"), PLACE]),
        quote("Contrato de manutenção", "Empresas", [ask("Quantos aparelhos?"), PLACE]),
      ],
      asks: [{ id: "potencia", question: "O preço muda com a potência?", choices: ["Sim", "Não"], why: "O cliente escolhe os BTUs e vê o preço." }, ASK_MATERIAL, ASK_VISIT, { id: "altura", question: "Cobra a mais acima do térreo?", choices: ["Sim", "Não"], why: "Vira um adicional." }],
      story: "Instalo e limpo ar-condicionado. A instalação começa em 450 reais com até 3 metros de tubo. A limpeza começa em 150 e leva 1 hora e meia.",
      examples: { description: "Metros de tubo, suporte, gás. Uma coisa por linha.", options: "Potência, altura do serviço, suporte, metro extra de tubo.", combo: "duas limpezas no mesmo endereço", tags: "split, janela, limpeza", questions: "a potência do aparelho e se já tem o suporte" },
      tips: ["Escreva quantos metros de tubo estão inclusos.", "Use a potência como opção: um serviço só.", "A limpeza é sempre procurada: deixe em destaque."],
      careful: {},
    },
    pintor: {
      label: "Pintor(a)",
      kind: "install",
      services: [
        per("m2", "Pintura de parede", "Pintura", 25, { description: "Só mão de obra, duas demãos." }),
        from("Pintura de um quarto", "Pintura", 450, 480),
        from("Pintura de portão", "Pintura", 250, 240),
        per("m2", "Textura ou grafiato", "Acabamento", 35),
        per("m2", "Massa corrida", "Acabamento", 20),
        quote("Pintura da casa toda", "Pintura", MEASURED_JOB),
        per("diaria", "Diária de pintor", "Pintura", 250),
      ],
      asks: [ASK_PRICED(["Por m²", "Por diária", "Pelo serviço todo"]), ASK_MATERIAL, ASK_VISIT],
      story: "Sou pintor. Cobro 25 reais o metro quadrado, só a mão de obra. Um quarto começa em 450. Para a casa toda eu vou ver antes.",
      examples: { description: "Quantas demãos, se a tinta está inclusa, prazo. Uma coisa por linha.", options: "Com tinta ou sem tinta, lixar antes, dentro ou fora.", combo: "massa corrida e pintura do quarto", tags: "interna, externa, textura", questions: "o tamanho em m² e se a parede tem mofo" },
      tips: ["Diga se a tinta está no preço.", "Peça foto e medida no orçamento.", "Mostre paredes prontas em Trabalhos."],
      careful: {},
    },
    pedreiro: {
      label: "Pedreiro(a)",
      kind: "install",
      services: [
        per("diaria", "Diária de pedreiro", "Obras", 250),
        per("m2", "Assentar piso ou azulejo", "Acabamento", 60, { description: "Só mão de obra." }),
        per("m2", "Reboco", "Obras", 35),
        per("m2", "Contrapiso", "Obras", 35),
        from("Pequenos reparos", "Reparos", 150, 120),
        quote("Reforma de banheiro ou cozinha", "Reformas", MEASURED_JOB),
        quote("Construção ou ampliação", "Obras", MEASURED_JOB),
      ],
      asks: [ASK_PRICED(["Por diária", "Por m²", "Pelo serviço todo"]), ASK_MATERIAL, ASK_VISIT, { id: "equipe", question: "Trabalha com ajudante?", choices: ["Sim", "Não"], why: "A diária muda com a equipe." }],
      story: "Sou pedreiro. A diária custa 250 reais, assento piso por 60 o metro e faço reforma de banheiro. Obra grande eu vou ver antes.",
      examples: { description: "O que está incluso, prazo e quem compra o material. Uma coisa por linha.", options: "Com ajudante, retirada de entulho.", combo: "contrapiso, piso e rejunte", tags: "reforma, piso, telhado", questions: "o tamanho em m² e se o material já foi comprado" },
      tips: ["Diga se o ajudante está na diária.", "Peça foto e medida no orçamento.", "Mostre obras prontas em Trabalhos."],
      careful: {},
    },
    marceneiro: {
      label: "Marceneiro(a)",
      kind: "install",
      services: [
        quote("Móvel sob medida", "Móveis", [ask("Qual móvel você quer?"), ask("Medidas aproximadas"), PLACE]),
        quote("Cozinha planejada", "Móveis", [ask("Medidas aproximadas da cozinha"), PLACE]),
        quote("Guarda-roupa planejado", "Móveis", [ask("Medidas aproximadas"), PLACE]),
        quote("Painel de TV", "Móveis", [ask("Medidas aproximadas"), ask("Tamanho da TV", false), PLACE]),
        from("Conserto de móvel", "Reparos", 120, 90),
        from("Troca de dobradiça ou corrediça", "Reparos", 60, 60),
        fixed("Visita para medir", "Visitas", 80, 60),
      ],
      asks: [ASK_VISIT, { id: "projeto", question: "Faz o desenho antes de fechar?", choices: ["Sim, sem custo", "Sim, cobrado", "Não"], why: "Vai escrito no serviço." }, { id: "montagem", question: "A montagem está inclusa?", choices: ["Sim", "Não, é à parte"], why: "Evita dúvida no orçamento." }, { id: "prazo", question: "Qual é o prazo comum?", choices: ["Até 15 dias", "Até 30 dias", "Mais de 30 dias"], why: "O cliente vê o prazo antes de pedir." }],
      story: "Sou marceneiro e faço cozinha, guarda-roupa e painel sob medida. Vou até a casa medir, faço o desenho e entrego montado em 30 dias.",
      examples: { description: "Material, prazo e se a montagem está inclusa. Uma coisa por linha.", options: "Cor do MDF, puxador, com ou sem montagem.", combo: "painel de TV e rack", tags: "planejado, MDF, sob medida", questions: "as medidas, o móvel e o prazo" },
      tips: ["Peça medida e foto do lugar no orçamento.", "Mostre móveis prontos em Trabalhos: é o que fecha a venda."],
      careful: {},
    },
    serralheiro: {
      label: "Serralheiro(a)",
      kind: "install",
      services: [
        quote("Portão sob medida", "Portões e grades", [ask("Largura e altura aproximadas"), yesNo("Vai ter motor?"), PLACE]),
        quote("Grade de janela ou porta", "Portões e grades", [ask("Largura e altura aproximadas"), PLACE]),
        quote("Cobertura ou estrutura metálica", "Estruturas", MEASURED_JOB),
        quote("Corrimão ou guarda-corpo", "Estruturas", [ask("Quantos metros?"), PLACE]),
        from("Conserto de portão", "Reparos", 150, 90),
        from("Solda em casa", "Reparos", 120, 60),
        from("Instalação de motor de portão", "Portões e grades", 250, 180),
      ],
      asks: [ASK_VISIT, { id: "pintura", question: "Entrega já pintado?", choices: ["Sim", "Só com fundo", "Não"], why: "Vai escrito na descrição." }, { id: "instala", question: "A instalação está inclusa?", choices: ["Sim", "Não, é à parte"], why: "Evita dúvida no orçamento." }],
      story: "Sou serralheiro. Faço portão, grade e cobertura sob medida e conserto portão a partir de 150 reais. Vou medir antes de passar o valor.",
      examples: { description: "Material, pintura e instalação. Uma coisa por linha.", options: "Ferro ou alumínio, pintura, com motor.", combo: "portão e motor instalado", tags: "sob medida, alumínio, conserto", questions: "a largura, a altura e uma foto do lugar" },
      tips: ["Peça largura, altura e foto no orçamento.", "Separe conserto, que tem preço, do que é sob medida."],
      careful: {},
    },
    jardineiro: {
      label: "Jardineiro(a)",
      kind: "other",
      services: [
        from("Corte de grama", "Jardim", 100, 90, { returnDays: 30 }),
        from("Manutenção de jardim", "Jardim", 150, 180, { returnDays: 30, description: "Corte, poda leve, limpeza e recolhimento." }),
        from("Poda de árvore", "Podas", 150, 120),
        from("Poda de cerca viva", "Podas", 120, 120, { returnDays: 60 }),
        per("diaria", "Diária de jardineiro", "Jardim", 200),
        quote("Limpeza de terreno", "Limpeza", [ask("Tamanho do terreno (m²)"), yesNo("Precisa retirar o mato?"), PLACE]),
        quote("Projeto de jardim", "Projetos", MEASURED_JOB),
      ],
      asks: [ASK_PRICED(["Pelo tamanho", "Por visita", "Por diária"]), ASK_MONTHLY, { id: "entulho", question: "Leva a poda embora?", choices: ["Sim, incluso", "Sim, com taxa", "Não"], why: "Se cobra, vira um adicional." }],
      story: "Sou jardineiro. Corto grama a partir de 100 reais, podo cerca viva e cuido do jardim todo mês. Terreno grande eu vou ver antes.",
      examples: { description: "O que está incluso e se a poda é levada embora. Uma coisa por linha.", options: "Tamanho do jardim, retirada da poda.", combo: "corte de grama, poda e adubo", tags: "mensal, terreno, poda", questions: "o tamanho do jardim e se tem onde deixar a poda" },
      tips: ["Marque a volta em 30 dias: o app chama o cliente.", "Diga se a retirada da poda está inclusa.", "Peça foto do terreno no orçamento."],
      careful: {},
    },
    piscineiro: {
      label: "Piscineiro(a)",
      kind: "other",
      services: [
        from("Limpeza de piscina", "Piscina", 100, 90, { returnDays: 15 }),
        fixed("Manutenção do mês", "Piscina", 320, 60, { returnDays: 30, description: "Uma visita por semana." }),
        from("Recuperação de água verde", "Piscina", 250, 180),
        from("Troca de areia do filtro", "Equipamentos", 200, 120),
        quote("Conserto de bomba ou filtro", "Equipamentos", JOB),
      ],
      asks: [{ id: "tamanho", question: "O preço muda com o tamanho da piscina?", choices: ["Sim", "Não"], why: "O cliente escolhe pequena, média ou grande." }, { id: "cloro", question: "Os produtos estão inclusos?", choices: ["Sim", "Não, é à parte"], why: "Vai escrito na descrição." }, { id: "mensal", question: "Quantas visitas no plano do mês?", choices: ["2", "4", "8", "Não tenho plano"], why: "Entra no nome do serviço mensal." }],
      story: "Cuido de piscinas. A limpeza começa em 100 reais e o plano do mês, com uma visita por semana, custa 320. Os produtos são à parte.",
      examples: { description: "Aspiração, escovação, controle da água. Uma coisa por linha.", options: "Tamanho da piscina, com ou sem produtos.", combo: "limpeza e troca de areia do filtro", tags: "mensal, água verde, condomínio", questions: "o tamanho da piscina e como está a água" },
      tips: ["Diga se os produtos estão inclusos.", "Cadastre o plano do mês em Por mês, com 1, 3, 6 ou 12 meses."],
      careful: {},
    },
    montador: {
      label: "Montador(a) de móveis",
      kind: "other",
      services: [
        from("Montagem de guarda-roupa", "Montagem", 150, 180),
        from("Montagem de cama", "Montagem", 80, 60),
        from("Montagem de cômoda ou rack", "Montagem", 80, 60),
        from("Montagem de cozinha", "Montagem", 250, 240),
        fixed("Instalação de painel ou suporte de TV", "Instalação", 100, 60),
        from("Desmontagem e montagem em outra casa", "Mudança", 200, 240),
      ],
      asks: [{ id: "portas", question: "O preço muda com o tamanho do móvel?", choices: ["Sim", "Não"], why: "O cliente escolhe o número de portas." }, { id: "desloca", question: "Cobra deslocamento?", choices: ["Sim", "Só em outra cidade", "Não"], why: "Vira a taxa de deslocamento." }, { id: "parede", question: "Fura e fixa na parede?", choices: ["Sim, incluso", "Sim, com taxa", "Não"], why: "Se cobra, vira um adicional." }],
      story: "Monto móveis em casa. Guarda-roupa começa em 150 reais, cama e cômoda em 80. Também coloco painel de TV na parede.",
      examples: { description: "O que está incluso e as ferramentas. Uma coisa por linha.", options: "Número de portas, fixar na parede.", combo: "guarda-roupa, cama e cômoda", tags: "mesmo dia, painel de TV, mudança", questions: "o modelo do móvel e a loja onde comprou" },
      tips: ["Peça foto da caixa ou o link do móvel.", "Use o número de portas como opção no guarda-roupa."],
      careful: {},
    },
    chaveiro: {
      label: "Chaveiro",
      kind: "other",
      services: [
        fixed("Cópia de chave comum", "Chaves", 15, 15),
        from("Abertura de porta", "Abertura", 100, 30),
        from("Abertura de carro", "Abertura", 150, 45),
        from("Troca de fechadura", "Fechaduras", 120, 60),
        from("Troca de segredo", "Fechaduras", 80, 45),
        quote("Chave codificada", "Chaves", [ask("Modelo e ano do veículo"), yesNo("Você ainda tem uma chave?")]),
      ],
      asks: [ASK_URGENT, { id: "vai", question: "Vai até o cliente?", choices: ["Sim, com taxa", "Sim, sem taxa", "Só na loja"], why: "Vira a taxa de deslocamento." }, { id: "carro", question: "Faz chave de carro e moto?", choices: ["Sim", "Não"], why: "Entra em outra seção." }],
      story: "Sou chaveiro e atendo 24 horas. Abro porta a partir de 100 reais, faço cópia por 15 e chave codificada de carro sob orçamento.",
      examples: { description: "O que está incluso e se a peça é à parte. Uma coisa por linha.", options: "Tipo de fechadura, atendimento à noite.", combo: "troca de segredo e duas cópias", tags: "24 horas, carro, urgência", questions: "o tipo da porta ou o modelo do carro" },
      tips: ["Deixe o atendimento à noite como adicional.", "Diga se a fechadura nova está no preço."],
      careful: {},
    },
    dedetizacao: {
      label: "Dedetização",
      kind: "other",
      services: [
        from("Dedetização de casa", "Pragas", 180, 60, { returnDays: 90 }),
        from("Dedetização de apartamento", "Pragas", 150, 60, { returnDays: 90 }),
        from("Controle de ratos", "Pragas", 200, 60, { returnDays: 30 }),
        quote("Descupinização", "Pragas", [ask("Onde estão os cupins?"), SIZE_M2, PLACE]),
        from("Limpeza de caixa d'água", "Limpeza", 200, 120),
        quote("Dedetização de comércio", "Empresas", [ask("Qual é o tipo de comércio?"), SIZE_M2, PLACE]),
      ],
      asks: [{ id: "tamanho", question: "O preço muda com o tamanho do lugar?", choices: ["Sim", "Não"], why: "O cliente escolhe os cômodos ou os m²." }, { id: "certificado", question: "Entrega certificado?", choices: ["Sim", "Não"], why: "Comércio costuma precisar." }, { id: "retorno", question: "Tem visita de reforço?", choices: ["Sim, inclusa", "Sim, cobrada", "Não"], why: "Vai escrito no serviço." }],
      story: "Tenho uma dedetizadora. Casa começa em 180 reais e leva 1 hora. Entrego certificado e faço comércio com orçamento.",
      examples: { description: "Quais pragas, tempo fora de casa, certificado. Uma coisa por linha.", options: "Quantos cômodos, com certificado.", combo: "dedetização e limpeza de caixa d'água", tags: "baratas, cupim, certificado", questions: "o tamanho do lugar e se tem criança ou pet" },
      tips: ["Escreva quanto tempo a família fica fora.", "Pergunte se tem criança ou pet na casa.", "Escreva o número da licença sanitária na loja."],
      careful: {},
    },
    eletrodomesticos: {
      label: "Conserto de eletrodomésticos",
      kind: "install",
      services: [
        fixed("Visita técnica", "Visitas", 80, 60),
        from("Conserto de máquina de lavar", "Consertos", 150, 90),
        from("Conserto de geladeira", "Consertos", 180, 90),
        from("Conserto de micro-ondas", "Consertos", 100, 60),
        from("Conserto de fogão", "Consertos", 100, 60),
        from("Limpeza de máquina de lavar", "Limpeza", 180, 120),
        quote("Troca de motor ou placa", "Consertos", [ask("Aparelho, marca e modelo"), ask("O que está acontecendo?"), PLACE]),
      ],
      asks: [{ ...ASK_VISIT, question: "Cobra a visita para ver o aparelho?" }, { id: "leva", question: "Conserta na casa do cliente?", choices: ["Sim", "Levo para a oficina", "Dos dois jeitos"], why: "Vai escrito no serviço." }, { id: "garantia", question: "Quanto tempo de garantia?", choices: ["30 dias", "90 dias", "Mais de 90 dias"], why: "Aparece na descrição." }],
      story: "Conserto geladeira, máquina de lavar e micro-ondas em casa. A visita custa 80 reais e abato no conserto. Dou 90 dias de garantia.",
      examples: { description: "Garantia, peça e onde é feito. Uma coisa por linha.", options: "Peça inclusa ou não, levar e trazer.", combo: "conserto e limpeza da máquina", tags: "geladeira, lavadora, garantia", questions: "a marca, o modelo e o que está acontecendo" },
      tips: ["Escreva o tempo de garantia.", "Use “a partir de”: a peça muda o valor.", "Peça marca e modelo antes da visita."],
      careful: {},
    },
    "assistencia-tecnica": {
      label: "Assistência técnica",
      kind: "other",
      services: [
        from("Troca de tela", "Celular", 200, 60),
        from("Troca de bateria", "Celular", 120, 45),
        from("Conector de carga", "Celular", 90, 60),
        fixed("Formatação", "Computador", 100, 120),
        fixed("Limpeza interna", "Computador", 120, 90),
        quote("Conserto de placa", "Celular", [ask("Aparelho e modelo"), ask("O que está acontecendo?")]),
      ],
      asks: [{ id: "aparelhos", question: "O que você conserta?", choices: ["Celular", "Computador", "Os dois"], why: "Mostra só o que você faz." }, { id: "garantia", question: "Quanto tempo de garantia?", choices: ["30 dias", "90 dias", "Mais de 90 dias"], why: "Aparece na descrição." }, { id: "peca", question: "Tem peça original e paralela?", choices: ["As duas", "Só original", "Só paralela"], why: "O cliente escolhe a peça e vê o preço." }, ASK_FETCH],
      story: "Conserto celular e computador. Troca de tela começa em 200 reais e fica pronta em 1 hora. Formatação custa 100. Dou 90 dias de garantia.",
      examples: { description: "Garantia, peça e prazo. Uma coisa por linha.", options: "Modelo do aparelho, peça original ou paralela.", combo: "troca de tela e película", tags: "garantia, no mesmo dia, original", questions: "o modelo do aparelho e o que está acontecendo" },
      tips: ["Use “a partir de”: cada modelo tem um preço.", "Escreva o tempo de garantia.", "Peça o modelo do aparelho no pedido."],
      careful: {},
    },

    /* ---------------- dia a dia ---------------- */
    diarista: {
      label: "Diarista",
      kind: "other",
      services: [
        fixed("Faxina de meio período", "Faxina", 110, 240, { returnDays: 15 }),
        fixed("Faxina do dia inteiro", "Faxina", 180, 480, { returnDays: 15 }),
        from("Faxina pesada", "Faxina", 230, 480, { description: "Azulejo, vidros, dentro dos armários." }),
        fixed("Passar roupa", "Roupas", 90, 180, { returnDays: 15 }),
        quote("Limpeza pós-obra", "Faxina", [ask("Tamanho aproximado (m²)"), PLACE]),
        quote("Limpeza de escritório", "Empresas", [ask("Quantas salas?"), ask("Quantas vezes por semana?"), PLACE]),
      ],
      asks: [ASK_PRICED(["Meio período e dia", "Por hora", "Pelo tamanho da casa"]), { id: "produtos", question: "Leva os produtos de limpeza?", choices: ["Sim, incluso", "Sim, com taxa", "O cliente fornece"], why: "Vai escrito na descrição." }, { id: "fixo", question: "Atende toda semana a mesma casa?", choices: ["Sim", "Não"], why: "O cliente já repete o dia na agenda." }],
      story: "Sou diarista. O dia inteiro custa 180 reais e meio período, 110. O cliente fornece os produtos. Também passo roupa.",
      examples: { description: "Cômodos, vidros, quem leva os produtos. Uma coisa por linha.", options: "Passar roupa, limpar geladeira, janelas.", combo: "faxina e roupa passada", tags: "semanal, pós-obra, apartamento", questions: "quantos cômodos e se tem pet" },
      tips: ["Escreva o que não está incluso.", "Deixe geladeira e janelas como adicionais.", "Marque a volta em 15 dias: o app lembra o cliente."],
      careful: {},
    },
    cuidadora: {
      label: "Cuidador(a)",
      kind: "other",
      services: [
        per("hora", "Cuidado por hora", "Cuidados", 25),
        fixed("Diária de 8 horas", "Cuidados", 180, 480),
        per("diaria", "Plantão de 12 horas", "Plantões", 220),
        per("diaria", "Plantão noturno", "Plantões", 240),
        from("Acompanhar em consulta", "Acompanhamento", 100, 180),
        quote("Cuidado fixo por mês", "Cuidados", [ask("Quais dias e horários?"), PLACE]),
      ],
      asks: [ASK_PRICED(["Por hora", "Por plantão", "Por mês"]), { id: "noite", question: "Trabalha à noite?", choices: ["Sim", "Não"], why: "O plantão noturno tem outro preço." }, { id: "publico", question: "De quem você cuida?", choices: ["Idosos", "Crianças", "Os dois"], why: "Cada um pode ser um serviço." }],
      story: "Sou cuidadora de idosos. A diária de 8 horas custa 180 reais e o plantão de 12 horas, 220. Também acompanho em consultas.",
      examples: { description: "O que faz no dia e o que não faz. Uma coisa por linha.", options: "Dia ou noite, fim de semana.", combo: "cinco diárias na semana", tags: "idoso, noturno, fim de semana", questions: "os dias, os horários e o bairro" },
      tips: ["Escreva os cursos que fez e sua experiência.", "Separe plantão do dia e da noite.", "Detalhe de saúde se combina na conversa, não no pedido."],
      careful: {},
    },
    costureira: {
      label: "Costureira",
      kind: "other",
      services: [
        fixed("Barra de calça", "Ajustes", 25, 30),
        fixed("Troca de zíper", "Consertos", 30, 30),
        from("Ajuste de cintura", "Ajustes", 30, 45),
        from("Ajuste de vestido", "Ajustes", 50, 60),
        from("Barra de cortina", "Casa", 40, 45),
        quote("Roupa sob medida", "Sob medida", [ask("Qual peça você quer?"), ask("Para que dia?")]),
        quote("Vestido de festa", "Sob medida", [ask("Qual é a data da festa?"), ask("Conte a ideia do vestido")]),
      ],
      asks: [{ id: "medida", question: "Faz roupa sob medida?", choices: ["Sim", "Só ajuste e conserto"], why: "Sob medida entra como orçamento." }, { id: "prazo", question: "Em quanto tempo entrega um ajuste?", choices: ["No mesmo dia", "Até 3 dias", "Até 1 semana"], why: "Vai escrito em cada serviço." }, ASK_FETCH],
      story: "Sou costureira. Barra de calça custa 25 reais e zíper 30, prontos em 3 dias. Também faço vestido de festa sob medida.",
      examples: { description: "Prazo e se a linha ou o zíper está incluso. Uma coisa por linha.", options: "Barra original, urgência, buscar em casa.", combo: "três barras de calça", tags: "ajuste, festa, sob medida", questions: "a peça, o tecido e para que dia" },
      tips: ["Escreva o prazo de cada ajuste.", "Deixe a urgência como adicional.", "Peça foto da peça no orçamento."],
      careful: {},
    },
    frete: {
      label: "Fretes e mudanças",
      kind: "other",
      services: [
        from("Frete pequeno na cidade", "Fretes", 80, 60),
        from("Carreto de móveis", "Fretes", 120, 90),
        quote("Mudança", "Mudanças", [ask("De onde para onde?"), ask("Quais móveis e quantos?"), ask("Tem escada ou elevador?", false)]),
        quote("Frete para outra cidade", "Fretes", [ask("De onde para onde?"), ask("O que vai levar?")]),
        per("hora", "Ajudante", "Mudanças", 30),
        from("Retirada de entulho", "Fretes", 150, 120),
      ],
      asks: [ASK_PRICED(["Por viagem", "Pela distância", "Sob orçamento"]), { id: "ajudante", question: "Leva ajudante?", choices: ["Incluso", "Cobro à parte", "Não levo"], why: "Se cobra, vira um adicional." }, { id: "monta", question: "Desmonta e monta os móveis?", choices: ["Sim", "Não"], why: "Entra como outro serviço." }, { id: "carro", question: "Qual é o seu veículo?", choices: ["Utilitário", "Caminhonete", "Caminhão"], why: "O cliente sabe o que cabe." }],
      story: "Faço frete e mudança com caminhonete. Frete na cidade começa em 80 reais. Mudança eu passo o valor depois de saber os móveis e o endereço.",
      examples: { description: "Tamanho do veículo, ajudante, até quantos km. Uma coisa por linha.", options: "Com ajudante, escada, embalagem.", combo: "mudança, ajudante e montagem", tags: "mudança, carreto, outra cidade", questions: "de onde para onde e o que vai levar" },
      tips: ["Peça os dois endereços e a lista de móveis.", "Diga o tamanho do veículo.", "Deixe o ajudante como adicional."],
      careful: {},
    },

    /* ---------------- carro ---------------- */
    "lava-jato": {
      label: "Lava-jato",
      kind: "auto",
      services: AUTO.map((s) => (s.section === "Lavagem" ? { ...s, returnDays: 15 as const } : s)),
      asks: [ASK_CAR, ASK_FETCH, { id: "pacote", question: "Tem pacote de lavagens?", choices: ["Sim", "Não"], why: "Entra como um serviço por quantidade." }, { id: "estetica", question: "Faz polimento e higienização?", choices: ["Sim", "Não"], why: "Entram na seção Estética." }],
      story: "Tenho um lava-jato. A lavagem simples começa em 40 reais, a completa em 70, e muda com o tamanho do carro. Também faço polimento.",
      examples: { description: "Aspiração, cera, pretinho nos pneus. Uma coisa por linha.", options: "Porte do veículo, cera, motor, busca em casa.", combo: "lavagem completa e cera", tags: "SUV, moto, busca em casa", questions: "o modelo do carro ou se está muito sujo" },
      tips: ["Use o porte como opção: um serviço só, com o preço de cada um.", "Marque a volta em 15 dias: o app chama o cliente.", "Mostre polimentos prontos em Trabalhos."],
      careful: {},
    },
    mecanico: {
      label: "Mecânico(a)",
      kind: "auto",
      services: [
        from("Troca de óleo e filtro", "Revisão", 80, 45, { questions: [CAR[0]], returnDays: 90, description: "Só mão de obra. Óleo e filtro à parte." }),
        from("Revisão geral", "Revisão", 200, 120, { questions: [CAR[0]] }),
        from("Troca de pastilha de freio", "Freios", 120, 90, { questions: [CAR[0]] }),
        from("Diagnóstico com scanner", "Elétrica", 100, 45, { questions: [CAR[0]] }),
        from("Troca de bateria", "Elétrica", 40, 30, { questions: [CAR[0]] }),
        quote("Conserto de motor", "Motor", CAR),
        quote("Suspensão", "Suspensão", CAR),
      ],
      asks: [{ id: "veiculos", question: "Quais veículos você atende?", choices: ["Carros", "Motos", "Caminhões", "Todos"], why: "Vai escrito na loja." }, { id: "peca", question: "A peça está no preço?", choices: ["Só mão de obra", "Com peça", "Dos dois jeitos"], why: "Evita surpresa no valor." }, { id: "socorro", question: "Vai até o cliente quando o carro para?", choices: ["Sim, com taxa", "Não"], why: "Vira um serviço próprio." }],
      story: "Tenho uma oficina mecânica. A mão de obra da troca de óleo custa 80 reais e a de freio começa em 120. Conserto de motor é com orçamento.",
      examples: { description: "O que é feito e se a peça está inclusa. Uma coisa por linha.", options: "Peça original ou paralela, busca do carro.", combo: "óleo, filtro e revisão", tags: "carro, moto, revisão", questions: "o modelo, o ano e o que está acontecendo" },
      tips: ["Peça sempre modelo e ano.", "Diga se a peça está no preço.", "Na troca de óleo, marque a volta: o app avisa o cliente."],
      careful: {},
    },
    borracharia: {
      label: "Borracharia",
      kind: "auto",
      services: [
        fixed("Conserto de pneu de carro", "Pneus", 30, 30),
        fixed("Conserto de pneu de moto", "Pneus", 25, 30),
        packs("Troca de pneu", "Pneus", [["1 pneu", 25], ["2 pneus", 45], ["4 pneus", 80]], 45),
        fixed("Rodízio de pneus", "Pneus", 40, 30),
        from("Balanceamento", "Rodas", 60, 45),
        from("Socorro na rua", "Socorro", 80, 45, { questions: [ask("Onde o carro está?"), CAR[0]] }),
      ],
      asks: [{ id: "veiculos", question: "Quais veículos você atende?", choices: ["Carro e moto", "Caminhão também"], why: "O preço muda com o pneu." }, { id: "socorro", question: "Vai até onde o carro parou?", choices: ["Sim, com taxa", "Não"], why: "Vira um serviço próprio." }, { id: "vende", question: "Vende pneu também?", choices: ["Novo", "Usado", "Os dois", "Não"], why: "Pneu entra como produto." }],
      story: "Tenho uma borracharia. Conserto de pneu de carro custa 30 reais e de moto, 25. Vou até o carro na rua a partir de 80.",
      examples: { description: "O que está incluso no serviço. Uma coisa por linha.", options: "Aro, quantos pneus, câmara nova.", combo: "troca de pneus e balanceamento", tags: "24 horas, moto, socorro", questions: "o aro do pneu e onde o carro está" },
      tips: ["Cobre a troca por quantidade de pneus, em um serviço só.", "Peça o lugar onde o carro parou no socorro."],
      careful: {},
    },

    /* ---------------- festa e imagem ---------------- */
    fotografo: {
      label: "Fotógrafo(a)",
      kind: "photo",
      services: PHOTO,
      asks: [ASK_PRICED(["Por quantidade de fotos", "Por hora", "Por evento"]), { id: "onde", question: "Onde você fotografa?", choices: ["No estúdio", "Ao ar livre", "Nos dois"], why: "Vira uma opção do ensaio." }, { id: "video", question: "Também faz vídeo?", choices: ["Sim", "Não"], why: "Entra em outra seção." }, { id: "viaja", question: "Atende em outras cidades?", choices: ["Sim, com taxa", "Sim, sem taxa", "Não"], why: "Vira a taxa de deslocamento." }],
      story: "Sou fotógrafa. O ensaio com 10 fotos custa 200 reais, aniversário infantil começa em 600 e casamento é com orçamento.",
      examples: { description: "Fotos editadas, entregues pelo celular ou impressas, prazo de entrega. Uma coisa por linha.", options: "Estúdio ou externo, álbum, fotos impressas.", combo: "ensaio, álbum e vídeo curto", tags: "infantil, estúdio, ao ar livre", questions: "a ocasião, a data ou o lugar da foto" },
      tips: ["Cobre o ensaio por quantidade de fotos, em um serviço só.", "Escreva o prazo de entrega.", "Mostre seus ensaios em Trabalhos."],
      careful: {},
    },
    som: {
      label: "DJ e som",
      kind: "other",
      services: [
        quote("DJ para festa", "DJ", PARTY),
        from("Som e luz até 50 pessoas", "Som e luz", 400, 240, { questions: [PARTY[0], PHOTO_WHERE] }),
        quote("Som e luz para evento grande", "Som e luz", PARTY),
        per("diaria", "Aluguel de caixa de som", "Aluguel", 120),
        per("diaria", "Aluguel de microfone", "Aluguel", 40),
        per("hora", "Hora extra", "DJ", 120),
      ],
      asks: [ASK_PRICED(["Por evento", "Por hora", "Por diária"]), { id: "horas", question: "Quantas horas estão inclusas?", choices: ["4 horas", "5 horas", "6 horas", "Combino antes"], why: "Hora extra vira um serviço." }, { id: "aluga", question: "Aluga equipamento sem DJ?", choices: ["Sim", "Não"], why: "Entra como diária." }],
      story: "Sou DJ e levo som e luz. Festa até 50 pessoas começa em 400 reais, com 4 horas. Também alugo caixa de som por diária.",
      examples: { description: "Horas, equipamento e montagem. Uma coisa por linha.", options: "Hora extra, luz, máquina de fumaça.", combo: "DJ, som e iluminação", tags: "casamento, 15 anos, aluguel", questions: "a data, o lugar e quantas pessoas" },
      tips: ["Escreva quantas horas estão inclusas.", "Peça data, lugar e número de pessoas.", "Mostre festas que você fez em Trabalhos."],
      careful: {},
    },
    "decoracao-festa": {
      label: "Decoração de festas",
      kind: "other",
      services: [
        quote("Decoração de aniversário", "Decoração", [ask("Qual é o tema?"), PARTY[0], PHOTO_WHERE]),
        from("Mesa decorada pequena", "Decoração", 250, 120, { questions: [ask("Qual é o tema?"), PARTY[0]] }),
        packs("Arco de balões", "Balões", [["2 metros", 200], ["3 metros", 280], ["4 metros", 350]], 120),
        per("diaria", "Kit pegue e monte", "Aluguel", 150),
        quote("Decoração de casamento", "Decoração", [ask("Qual é a data do casamento?"), ask("Quantas pessoas?", false), PHOTO_WHERE]),
        quote("Chá de bebê ou revelação", "Decoração", PARTY),
      ],
      asks: [{ id: "pegue", question: "Tem kit pegue e monte?", choices: ["Sim", "Não"], why: "Entra como aluguel por dia." }, { id: "monta", question: "Montar e desmontar está incluso?", choices: ["Sim", "Não, é à parte"], why: "Vai escrito na descrição." }, { id: "doces", question: "Também vende doces e bolo?", choices: ["Sim", "Não"], why: "Entram como produtos." }],
      story: "Faço decoração de festa infantil. A mesa pequena começa em 250 reais, o arco de balões em 200 e tenho kit pegue e monte por 150.",
      examples: { description: "Painel, balões, peças e montagem. Uma coisa por linha.", options: "Tema, tamanho do arco, cor dos balões.", combo: "mesa decorada, arco e painel", tags: "infantil, pegue e monte, balões", questions: "o tema, a data e o lugar da festa" },
      tips: ["Peça tema, data e lugar no orçamento.", "Cobre o arco por metro, em um serviço só.", "Mostre festas prontas em Trabalhos: vende muito."],
      careful: {},
    },
    cerimonial: {
      label: "Cerimonialista",
      kind: "other",
      services: [
        quote("Assessoria do dia", "Casamentos", [ask("Qual é a data do evento?"), ask("Quantas pessoas?", false), PHOTO_WHERE]),
        quote("Assessoria completa", "Casamentos", [ask("Qual é a data do evento?"), ask("Quantas pessoas?", false), PHOTO_WHERE]),
        quote("Festa de 15 anos", "Festas", PARTY),
        quote("Formatura ou evento de empresa", "Festas", PARTY),
        fixed("Reunião de planejamento", "Consultoria", 150, 60),
      ],
      asks: [{ id: "eventos", question: "Quais eventos você faz?", choices: ["Casamentos", "15 anos", "Empresas", "Todos"], why: "Cada um vira um serviço." }, ASK_PRICED(["Por evento", "Por convidados", "Por mês"]), { id: "equipe", question: "Leva equipe no dia?", choices: ["Sim", "Não"], why: "Vai escrito na descrição." }],
      story: "Sou cerimonialista. Faço assessoria do dia e assessoria completa de casamento e 15 anos. O valor muda com os convidados e a cidade.",
      examples: { description: "O que você cuida antes e no dia. Uma coisa por linha.", options: "Equipe extra, ensaio da entrada.", combo: "assessoria do dia e reunião", tags: "casamento, 15 anos, formatura", questions: "a data, o lugar e quantas pessoas" },
      tips: ["Explique a diferença entre a do dia e a completa.", "Peça data, cidade e convidados no orçamento.", "Mostre eventos que você fez em Trabalhos."],
      careful: {},
    },

    /* ---------------- escritório ---------------- */
    projeto: {
      label: "Arquitetura e engenharia",
      kind: "project",
      services: [
        quote("Projeto arquitetônico", "Projetos"),
        quote("Projeto de interiores", "Projetos"),
        quote("Regularização na prefeitura", "Documentação"),
        quote("Laudo técnico", "Documentação"),
        quote("Acompanhamento de obra", "Obras"),
        fixed("Visita técnica", "Consultoria", 250, 90),
        fixed("Consultoria", "Consultoria", 200, 60),
      ],
      asks: [ASK_PRICED(["Por m²", "Por projeto", "Sob orçamento"]), { id: "area", question: "O que você mais faz?", choices: ["Casas", "Interiores", "Comércio", "Laudos"], why: "Vem primeiro na sua loja." }, { id: "obra", question: "Acompanha a obra?", choices: ["Sim", "Não"], why: "Entra como outro serviço." }, ASK_VISIT],
      story: "Sou arquiteta, faço projeto de casa e de interiores. O valor depende do tamanho. A visita técnica custa 250 reais e dura 1 hora e meia.",
      examples: { description: "O que é entregue: plantas, imagens 3D, prazo. Uma coisa por linha.", options: "Imagens 3D, acompanhamento da obra.", combo: "projeto, 3D e visita", tags: "casa, interiores, laudo", questions: "o tamanho em m² e a cidade da obra" },
      tips: ["Peça tamanho, cidade e prazo no orçamento.", "Mostre projetos prontos em Trabalhos.", "Escreva seu registro no CAU ou no CREA."],
      careful: {},
    },
    design: {
      label: "Design e redes sociais",
      kind: "other",
      services: [
        from("Logotipo", "Marca", 400, 60),
        packs("Artes para redes sociais", "Redes sociais", [["5 artes", 200], ["10 artes", 380], ["20 artes", 700]]),
        fixed("Gestão de redes do mês", "Redes sociais", 900, 60, { returnDays: 30, description: "Calendário, artes e publicação." }),
        quote("Identidade visual completa", "Marca", [ask("O que sua empresa faz?"), ask("Para quando você precisa?", false)]),
        fixed("Cardápio ou folheto", "Impressos", 150, 60),
        quote("Site", "Sites", [ask("O que sua empresa faz?"), ask("Quantas páginas?", false)]),
      ],
      asks: [{ id: "mensal", question: "Cuida das redes por mês?", choices: ["Sim", "Não"], why: "Entra como um serviço próprio, cobrado em Por mês." }, { id: "alteracoes", question: "Quantas alterações estão inclusas?", choices: ["Até 2", "Até 3", "Sem limite"], why: "Vai escrito em cada serviço." }, { id: "prazo", question: "Qual é o prazo comum?", choices: ["Até 3 dias", "Até 1 semana", "Mais de 1 semana"], why: "O cliente vê antes de pedir." }],
      story: "Sou designer e cuido de redes sociais. O logotipo começa em 400 reais, 10 artes custam 380 e a gestão do mês, 900.",
      examples: { description: "O que é entregue, formatos e alterações. Uma coisa por linha.", options: "Quantas artes, urgência, arquivo aberto.", combo: "logotipo, cartão e capa", tags: "logo, redes sociais, cardápio", questions: "o que a empresa faz e as cores que gosta" },
      tips: ["Cobre as artes por quantidade, em um serviço só.", "Escreva quantas alterações estão inclusas.", "Mostre suas artes em Trabalhos."],
      careful: {},
    },
    contador: {
      label: "Contador(a)",
      kind: "other",
      services: [
        quote("Contabilidade do mês", "Empresas", [ask("O que a empresa faz?"), ask("Quantos funcionários?", false)]),
        fixed("Declaração anual do MEI", "MEI", 100, 30),
        from("Imposto de renda", "Pessoa física", 150, 60),
        fixed("Abertura de MEI", "MEI", 120, 45),
        quote("Abertura de empresa", "Empresas", [ask("O que a empresa vai fazer?"), ask("Em qual cidade?")]),
        fixed("Consultoria", "Consultoria", 150, 60),
        quote("Folha de pagamento", "Empresas", [ask("Quantos funcionários?")]),
      ],
      asks: [{ id: "publico", question: "Quem você atende?", choices: ["MEI", "Empresas", "Pessoa física", "Todos"], why: "Mostra só o que você faz." }, { ...ASK_MONTHLY, question: "Tem plano por mês?" }, { id: "online", question: "Atende online?", choices: ["Sim", "Não"], why: "Você atende gente de outras cidades." }],
      story: "Sou contadora. Faço declaração do MEI por 100 reais, imposto de renda a partir de 150 e contabilidade do mês para pequenas empresas.",
      examples: { description: "O que está incluso e quais documentos levar. Uma coisa por linha.", options: "MEI ou empresa, com ou sem funcionários.", combo: "abertura do MEI e declaração", tags: "MEI, imposto de renda, empresa", questions: "o que a empresa faz e se tem funcionário" },
      tips: ["Escreva quais documentos o cliente deve levar.", "Deixe o plano do mês sob orçamento.", "Escreva o número do CRC na loja."],
      // CFC, NBC PG 01, itens 11 e 12: publicidade só informativa, moderada e discreta, sem mercantilização
      careful: { noPromo: true, note: "O conselho pede divulgação informativa e discreta, sem apelo de venda." },
    },
    advogado: {
      label: "Advogado(a)",
      kind: "other",
      services: [
        quote("Consulta", "Consultas", [LEGAL_AREA], 60),
        quote("Consulta online", "Consultas", [LEGAL_AREA], 60),
        quote("Análise de contrato", "Documentos", [ask("Qual é o tipo de contrato?")]),
        quote("Elaboração de contrato", "Documentos", [ask("Qual é o tipo de contrato?")]),
        quote("Assessoria para empresas", "Empresas", [ask("O que a empresa faz?")]),
      ],
      asks: [{ id: "area", question: "Quais áreas você atende?", choices: ["Família", "Trabalho", "Previdência", "Outras"], why: "Cada área pode virar um serviço." }, { id: "onde", question: "Como você atende?", choices: ["No escritório", "Online", "Nos dois"], why: "Cada jeito vira um serviço." }, { id: "empresas", question: "Atende empresas?", choices: ["Sim", "Não"], why: "Entra em outra seção." }],
      story: "Sou advogada e trabalho com família e previdência. Atendo no escritório e online. A consulta dura 1 hora, com hora marcada.",
      examples: { description: "Áreas de atuação e como funciona a consulta. Uma coisa por linha.", options: "No escritório ou online.", combo: "consulta e análise de contrato", tags: "família, trabalho, previdência", questions: "a área do assunto e o melhor horário" },
      tips: ["Deixe a consulta com hora marcada, sem valor.", "Fale das áreas em que atua, de forma simples.", "Escreva o número da OAB na loja. Nada de casos nem de vitórias."],
      // OAB, Provimento 205/2021, arts. 3º (I) e 6º: nada de honorário, forma de pagamento, gratuidade ou redução de preço para captar cliente, nem promessa de resultado ou caso concreto
      careful: { noPromo: true, noResults: true, quoteOnly: true, note: "A OAB não deixa divulgar valor, desconto, casos nem promessa de resultado." },
    },
    despachante: {
      label: "Despachante",
      kind: "other",
      services: [
        from("Transferência de veículo", "Veículos", 200, 30),
        from("Licenciamento", "Veículos", 80, 30),
        from("Segunda via de documento", "Documentos", 100, 30),
        from("Emplacamento", "Veículos", 150, 30),
        from("Renovação de CNH", "Habilitação", 100, 30),
        quote("Regularização de multas e débitos", "Veículos", [ask("Qual é o tipo de veículo?")]),
      ],
      asks: [{ id: "taxas", question: "As taxas do governo estão no preço?", choices: ["Sim", "Não, são à parte"], why: "O cliente entende o valor final." }, { ...ASK_FETCH, question: "Busca o documento em casa?" }, { id: "carro", question: "Trabalha só com veículos?", choices: ["Sim", "Não"], why: "Define as seções da loja." }],
      story: "Sou despachante. Faço transferência de veículo a partir de 200 reais, licenciamento e segunda via. As taxas do governo são à parte.",
      examples: { description: "Documentos que precisa, prazo e taxas. Uma coisa por linha.", options: "Carro ou moto, buscar documento.", combo: "transferência e licenciamento", tags: "carro, moto, CNH", questions: "o tipo do veículo e o que precisa resolver" },
      tips: ["Diga se as taxas estão no preço.", "Escreva quais documentos o cliente deve levar.", "Nunca peça senha nem número de documento no pedido."],
      careful: {},
    },
    corretor: {
      label: "Corretor(a) de imóveis",
      kind: "other",
      services: [
        quote("Vender meu imóvel", "Proprietários", [ask("Casa, apartamento ou terreno?"), PLACE], 60),
        quote("Alugar meu imóvel", "Proprietários", [ask("Casa, apartamento ou terreno?"), PLACE], 60),
        quote("Procurar imóvel para mim", "Compra e aluguel", [ask("Comprar ou alugar?"), ask("Bairro e número de quartos"), ask("Até que valor?", false)]),
        quote("Visita a imóvel", "Compra e aluguel", [ask("Qual imóvel você quer ver?")], 60),
        quote("Avaliação de imóvel", "Proprietários", [ask("Casa, apartamento ou terreno?"), PLACE], 60),
      ],
      asks: [{ id: "negocio", question: "Você trabalha com venda ou aluguel?", choices: ["Venda", "Aluguel", "Os dois"], why: "Mostra só o que você faz." }, { id: "tipo", question: "Quais imóveis?", choices: ["Casas", "Terrenos", "Rurais", "Todos"], why: "Ajuda o cliente a achar você." }, { id: "administra", question: "Cuida do aluguel todo mês?", choices: ["Sim", "Não"], why: "Entra como outro serviço." }],
      story: "Sou corretor de imóveis e trabalho com casas e terrenos, venda e aluguel. Marco a visita e faço avaliação do imóvel do proprietário.",
      examples: { description: "Como funciona e quais documentos precisa. Uma coisa por linha.", options: "Venda ou aluguel, casa ou terreno.", combo: "avaliação e anúncio do imóvel", tags: "casa, terreno, aluguel", questions: "o bairro, os quartos e até que valor" },
      tips: ["Marque a visita com hora na agenda.", "Só anuncie imóvel com autorização por escrito do dono.", "Coloque o número do CRECI em todo anúncio."],
      // Lei 6.530/1978 (corretor de imóveis), art. 20: anúncio só com autorização por escrito e com o número do CRECI
      careful: { note: "Todo anúncio precisa do número do CRECI." },
    },
  };
}

/* ------------------------------ listas por ramo ------------------------------ */

const LEGAL_AREA = ask("Qual é a área: família, trabalho, previdência?", false);

const PET: ServiceSuggestion[] = [
  from("Banho", "Banho", 40, 60),
  from("Banho e tosa", "Tosa", 70, 90),
  from("Tosa higiênica", "Tosa", 30, 30),
  fixed("Hidratação de pelo", "Cuidados", 25, 30),
  fixed("Corte de unhas", "Cuidados", 15, 15),
];
const AUTO: ServiceSuggestion[] = [
  from("Lavagem simples", "Lavagem", 40, 45),
  from("Lavagem completa", "Lavagem", 70, 90),
  fixed("Lavagem de moto", "Lavagem", 30, 30),
  from("Higienização interna", "Estética", 180, 240),
  from("Polimento", "Estética", 250, 300),
  quote("Cristalização de pintura", "Estética"),
];
const PHOTO: ServiceSuggestion[] = [
  packs("Ensaio fotográfico", "Ensaios", [["10 fotos", 200], ["20 fotos", 320], ["40 fotos", 500]], 60),
  from("Fotos de aniversário infantil", "Festas e eventos", 600, 180, { questions: [ask("Qual é a data da festa?"), PHOTO_WHERE] }),
  quote("Fotos de casamento", "Festas e eventos", [ask("Qual é a data do casamento?"), PHOTO_ASKS[1], PHOTO_WHERE]),
  from("Ensaio gestante", "Ensaios", 350, 90),
  from("Ensaio de recém-nascido (newborn)", "Ensaios", 450, 180),
  fixed("Foto para documento", "Fotos rápidas", 25, 15),
  packs("Fotos de produto", "Para empresas", [["10 fotos", 150], ["20 fotos", 260], ["40 fotos", 450]]),
  per("hora", "Cobertura de evento", "Festas e eventos", 200, { questions: [PHOTO_ASKS[0], PHOTO_WHERE] }),
  quote("Vídeo de casamento, festa ou formatura", "Vídeos"),
];
const CLASSES: ServiceSuggestion[] = [
  fixed("Aula particular", "Aulas", 60, 60),
  fixed("Aula em grupo", "Aulas", 40, 60),
  packs("Pacote de aulas", "Aulas", [["4 aulas", 220], ["8 aulas", 400]], 60),
  quote("Curso completo", "Cursos"),
];

/** Ramo sem profissão reconhecida: o mais comum de cada um */
export const KIND_SERVICES: Record<ServiceKind, ServiceSuggestion[]> = {
  beauty: [
    fixed("Corte masculino", "Cabelo", 35, 30),
    from("Corte feminino", "Cabelo", 60, 60),
    fixed("Barba", "Barba", 25, 30),
    from("Escova", "Cabelo", 45, 45),
    fixed("Manicure e pedicure", "Unhas", 50, 90),
    fixed("Design de sobrancelha", "Sobrancelha", 30, 30),
  ],
  pet: PET,
  auto: AUTO,
  install: [
    from("Instalação de ar-condicionado", "Ar-condicionado", 350, 180),
    from("Limpeza de ar-condicionado", "Ar-condicionado", 150, 90),
    fixed("Visita técnica", "Manutenção", 80, 60),
    fixed("Instalação de chuveiro", "Elétrica", 80, 60),
    from("Troca de tomada ou interruptor", "Elétrica", 40, 30),
    quote("Conserto de vazamento", "Hidráulica"),
  ],
  health: [
    fixed("Consulta", "Consultas", 150, 45),
    fixed("Retorno", "Consultas", 80, 30),
    fixed("Sessão de fisioterapia", "Sessões", 90, 60),
    quote("Avaliação", "Consultas", undefined, 30),
  ],
  project: [
    quote("Projeto arquitetônico", "Projetos"),
    quote("Projeto de interiores", "Projetos"),
    quote("Regularização na prefeitura", "Documentação"),
    quote("Laudo técnico", "Documentação"),
    fixed("Visita técnica", "Consultoria", 250, 90),
  ],
  photo: PHOTO,
  other: [quote("Visita ou orçamento", "Serviços", undefined, 60), from("Serviço por hora", "Serviços", 60, 60)],
};

/* ------------------------------ os pacotes prontos ------------------------------ */

function toPack(id: PackId, d: Def): TradePack {
  const priced = d.services.filter((s) => s.price > 0 && !s.packs && !s.unit);
  return {
    id,
    ...d,
    examples: {
      name: d.services[0].name,
      sections: [...new Set(d.services.map((s) => s.section))].slice(0, 3).join(", "),
      saleHours: "atendimento só aos sábados",
      // a planilha pede um preço só: fica de fora o sob orçamento, o por quantidade e o por medida
      sheet: priced.slice(0, 2).map((s) => [s.name, centsToInput(s.price), "", s.section] as const),
      ...d.examples,
    },
  };
}

const allPacks = () => Object.fromEntries((Object.entries(defs()) as [PackId, Def][]).map(([id, d]) => [id, toPack(id, d)])) as Record<PackId, TradePack>;
// a marca deixa os textos fora da página do cliente, que só usa os ramos
export const PACKS = /* @__PURE__ */ allPacks();

/* ------------------------------ o que Store.trade guarda ------------------------------ */

/** uma profissão, ou a confeitaria: não é serviço, mas o Início dela é de encomenda */
export type TradeKey = PackId | "confeitaria";
export const SWEETS_TRADE = "confeitaria";
/** `hasOwn`: "constructor" não é profissão */
export const cleanPack = (v: unknown): PackId | null => (typeof v === "string" && Object.hasOwn(PACKS, v) ? (v as PackId) : null);
export const cleanTradeKey = (v: unknown): TradeKey | null => (v === SWEETS_TRADE ? v : cleanPack(v));
export const tradeLabel = (key: TradeKey): string => (key === SWEETS_TRADE ? "Confeitaria" : PACKS[key].label);

/** Categorias em que cada tipo de profissão se cadastra. Serviços e Outros servem para todas */
const FITS: Record<ServiceKind, readonly string[]> = {
  beauty: ["beleza", "saude"],
  health: ["saude", "beleza"],
  pet: ["pet"],
  auto: ["automotivo"],
  install: ["casa-e-construcao", "eletronicos"],
  photo: ["presentes", "eletronicos"],
  project: ["casa-e-construcao"],
  other: ["saude", "beleza", "casa-e-construcao", "eletronicos", "presentes", "automotivo"],
};
const SWEETS_AT: readonly string[] = ["acai-e-doces", "padarias", "lanches", "outros"];
const isFour = (v: string) => TRADES.some((t) => t.id === v);

/**
 * A profissão serve para a loja? Vale a primeira categoria; as quatro da pergunta valem também pela segunda.
 * Pesquisou "barbeiro" e no fim escolheu Pizzarias: a profissão não fica.
 */
export function tradeFits(key: TradeKey, slugs: readonly (string | null | undefined)[]): boolean {
  if (isFour(key)) return slugs.some((s) => s === "saude" || s === "servicos");
  const first = slugs[0] ?? "outros";
  if (key === SWEETS_TRADE) return SWEETS_AT.includes(first);
  return first === "servicos" || first === "outros" || FITS[PACKS[key].kind].includes(first);
}

/* ------------------------------ reconhecer ------------------------------ */

/**
 * `re`: a profissão, sem dúvida. `soft`: palavra que loja também usa ("Elétrica Silva"); só vale em quem está
 * em categoria de serviço ou ligou "presta serviços" (ou nas categorias de `only`). `not`: outra coisa que usa a palavra.
 */
type Clue = { re: RegExp; soft?: RegExp; only?: readonly string[]; not?: RegExp };

export const LASHES = /\b(cilios?|lash\w*)\b/;
export const BROWS = /\b((design(ers?)? de )?sobrancelhas?|brows?|microblading|micropigmenta\w*\b(?! capilar))\b/;

/** gráfica e loja de revelação */
const COPIES = /\b(revela\w*|xerox|(foto)?copias?|impress(ao|oes|os?))\b/;
const CLUES: Partial<Record<PackId, Clue>> = {
  fono: { re: /\b(fonoaudiolog\w*|fono)\b/ },
  ocupacional: { re: /\b(terapeutas? ocupaciona(l|is)|terapia ocupacional)\b/ },
  podologia: { re: /\bpodolog\w*/ },
  veterinaria: { re: /\bveterinari[oa]s?\b/ },
  "banho-tosa": { re: /\b(banho e? ?tosa|tosas?|tosador(a|es|as)?|pet groom\w*|groomers?|estetica (animal|pet|canina)|banho (de|em|para) (pets?|caes|cachorros?|gatos?))\b/ },
  adestrador: { re: /\b(adestra\w*|(treinador|treinamento) de caes)\b/ },
  barbeiro: { re: /\b(barba|barber\w*|barbear\w*|barbeir\w*)\b/ },
  cabelo: { re: /\b(cabele\w+|cabelos?(?! de (anjo|milho))|hair|trancistas?|trancas|salao de beleza)\b/, soft: /\bsalao\b(?! (de (festas?|eventos?|jogos|danca|barbeiro)|paroquial|do reino|comunitario))/, only: ["beleza"] },
  unhas: { re: /\b(unhas?(?! de gato)|manicures?|pedicures?|nails?|esmalteria|alongamento em gel)\b/ },
  cilios: { re: LASHES },
  // "Cílios e sobrancelhas" fica na lista das duas; micropigmentação capilar é de cabelo
  sobrancelhas: { re: BROWS, not: LASHES },
  estetica: { re: /\b(esteticistas?|estetica(?! (automotiva|veicular|animal|pet|canina|dental|facial dental|predial|residencial|d[aeo]s? (lar|casas?|moveis|estofados?|sofas?|jardi(m|ns))\b))|limpeza de pele)\b/ },
  maquiagem: { re: /\b(maquiador(a|as|es)?|make ?up|maquiagem (e penteados?|social|profissional|para))\b/, soft: /\bmaquiagem\b/ },
  depilacao: { re: /\bdepila\w*/ },
  massagem: { re: /(?<!(cadeiras?|poltronas?) de )\b(massoterap\w*|massage(m|ns)|massagistas?|drenagem linfatica|shiatsu)\b/ },
  tatuagem: { re: /(?<!remocao (de |a laser de ))\b(tatuador(a|es|as)?|tatuage(m|ns)|tattoos?)\b/, not: /\bhenna\b/ },
  personal: { re: /\b(personal(?! (organizer|stylist|shopper|chef|car|hair|nails?|cell?|celular(es)?|games?|print|presentes?|modas?|dog|pet))|treinador(a)? pessoal)\b/ },
  aulas: { re: /\b(professor(a|es|as)?(?! de educacao fisica)|aulas?|reforco escolar)\b/ },
  idiomas: { re: /\b(professor(a|es|as)?|aulas?|teacher)\b.*\b(idiomas?|linguas|ingles|espanhol|frances|italiano|alemao|japones|coreano|mandarim|libras)\b/ },
  eletricista: { re: /\b(eletricistas?(?! (automotiv|de (auto|carro|moto)))|instalac(ao|oes) eletricas?)\b/, soft: /(?<!\b(auto|engenharia|energia|moto) )\beletrica\b(?! (automotiva|de (autos?|carros?|motos?)|e eletronica automotiva))/ },
  encanador: { re: /\b(encanador(a|es)?|encanamentos?|bombeiro hidraulico|desentupi\w*|caca vazamentos?)\b/, soft: /(?<!\b(mangueiras?|bombas?|direcao) )\bhidraulica\b/ },
  "ar-condicionado": { re: /\b((tecnico|instalacao|instalador|manutencao|limpeza|conserto) (de |em )ar condicionado)\b/, soft: /\b(ar condicionado|refrigeracao|climatizacao)\b/, not: /\b(automotiv\w*|veicular|carros?)\b/ },
  pintor: { re: /\b(pintor(a|es|as)?|pinturas? (residencia(l|is)|predia(l|is)|comercia(l|is)|em geral|de (casas?|paredes?|predios?)))\b/, soft: /\w pinturas$/, not: /\b(automotiv\w*|funilaria|tecidos?|artistic\w*|quadros?|telas?|rosto|facial)\b/ },
  pedreiro: { re: /\b(pedreir[oa]s?|reformas? (em geral|residencia(l|is)|de (casas?|banheiros?)))\b/, soft: /\breformas\b(?! de )/, not: /\b(sofas?|estofad\w*|moveis|roupas?)\b/ },
  marceneiro: { re: /\b(marceneir[oa]s?|marcenarias?)\b/, soft: /(?<!\bmonta(dor|gem) de )\bmoveis (planejados|sob medida)\b/ },
  serralheiro: { re: /\bserralhe(ri|ir)\w+/ },
  jardineiro: { re: /\b(jardineir[oa]s?|jardinagem|paisagistas?|paisagismo|podas? de arvores?|corte de grama)\b/, not: /\b(floricultura|flores|plantas|mudas|viveiro|escola|infantil)\b/ },
  piscineiro: { re: /\b(piscineir[oa]s?|(limpeza|manutencao|tratamento) de piscinas?)\b/ },
  diarista: { re: /\b(diaristas?|faxin\w*|limpeza (residencial|domestica|pos obra|de (casas?|residencias?|escritorios?)))\b/ },
  cuidadora: { re: /\bcuidador(a|es|as)?\b(?! de (pets?|animais|caes|cachorros?|gatos?|plantas|carros))/ },
  costureira: { re: /\b(costureir[oa]s?|alfaiat\w*|(atelie|oficina) de costura|(ajustes?|consertos?) de roupas?)\b/, soft: /\bcostura\b/, not: /\b(maquinas?|aviamentos|tecidos|armarinho|industrial)\b/ },
  "lava-jato": { re: /\b(lava ?(jatos?|rapido|car)|car ?wash|lavage(m|ns) de (carros?|veiculos?|motos?)|estetica (automotiva|veicular)|polimento automotivo|higienizacao automotiva)\b/ },
  mecanico: { re: /(?<!\bengenh(aria|eiro|eira) )\b(mecanic[oa]s?|auto (eletrica|mecanica)|eletricista (automotivo|de autos?)|(oficina|conserto) de (carros?|motos?))\b/ },
  borracharia: { re: /\bborrach(aria|arias|eiro|eiros)\b/ },
  chaveiro: { re: /\bchaveiros?\b/, not: /\b(personaliza\w*|acrilico|brindes?|lembranc\w*|resina|artesana\w*|pelucia|croche|feltro|couro)\b/ },
  montador: { re: /\b(montador(a|es)?|montage(m|ns)) de moveis\b/ },
  dedetizacao: { re: /\b(dedetiza\w*|desinsetiza\w*|descupiniza\w*|controle de pragas)\b/ },
  frete: { re: /\b(fretes?(?! (gratis|incluso|baixo))|carretos?|mudancas(?! (de |na |para (a |uma )?)?(vida|habitos?|visual|estilo|climaticas?)))\b/ },
  "assistencia-tecnica": {
    re: /\b((consertos?|assistencia tecnica|manutencao|reparos?|clinica|tecnic[oa]) (de |em |do |para )(celular(es)?|smartphones?|computador(es)?|notebooks?|informatica|tablets?)|(oficina|clinica) do celular)\b/,
    soft: /\b(assistencia tecnica|consertos?)\b/,
    only: ["eletronicos"],
    not: /\b(eletrodomestic\w*|geladeiras?|lavar|lavadoras?|fogao|fogoes|micro ?ondas|televis\w*)\b/,
  },
  eletrodomesticos: { re: /\b(consertos?|assistencia tecnica|manutencao|reparos?|tecnic[oa]) (de |em |para )(eletrodomesticos?|geladeiras?|maquinas? de lavar|lavadoras?|fogao|fogoes|micro ?ondas|linha branca)\b/ },
  fotografo: { re: /\b(fotograf[oa]s?|fotografias?|foto ?(estudio|studio)|(estudio|studio) (de )?(fotografia|fotografico)|(video|film) ?makers?|filmage(m|ns)|cinegrafistas?)\b/, not: COPIES },
  som: { re: /\b(som (e|&) luz|som e iluminacao|sonorizacao|(aluguel|locacao) de som|djs? (para|de|em|e)|(som|luz|festas?|eventos?) (com |e )?djs?)\b/, /* no nome de loja, "DJ" costuma ser a inicial de alguém */ soft: /\bdjs?\b/, not: /\b(automotiv\w*|carros?)\b/ },
  "decoracao-festa": { re: /\bdecora(cao|coes|dora?s?) (de |para |em |com )?(festas?|eventos?|infanti[sl]|casamentos?|aniversarios?|baloes)\b|\bpegue e monte\b/ },
  cerimonial: { re: /\b(cerimonia(l|is)|cerimonialistas?|assessoria (de|para) (casamentos?|eventos?|festas?|noiv[oa]s))\b/ },
  projeto: { re: /\b(arquitet[oa]s?|arquitetura|engenheir[oa]s?|engenharia|design(er)? de interiores|topograf\w*)\b/, not: /\b(software|sistemas?|dados|alimentos|informacao|producao|agronom\w*|automotiva|mecanica|som)\b/ },
  design: { re: /\b(design(ers?)? grafic[oa]s?|social media|(gestao|gestora?|gerenciamento) de (redes|midias) sociais|web ?design(er)?|identidade visual|marketing digital)\b/, not: /\b(impress\w*|xerox|banners?)\b/ },
  contador: { re: /\b((?<!medidor )contador(a|es|as)?(?! de (historias?|energia|luz|agua|gas|moedas?|cedulas?|dinheiro|passos|piadas?|causos?|giros?))|contabi(l|lidade|lista|listas|eis))\b/ },
  advogado: { re: /\b(advogad[oa]s?|advocacia)\b/ },
  despachante: { re: /\bdespachantes?\b(?! aduaneiros?)/ },
  corretor: { re: /(?<!\b(advocacia|advogad[oa]|direito|engenharia) )\b(imobiliarias?|corretor(a|es|as)? (de imoveis|imobiliari[oa]s?))\b/ },
};
/** as quatro que a loja escolhe numa pergunta: sozinhas, quem decide é `tradeOf` */
const SAID: readonly (readonly [PackId, Clue])[] = [...TRADES.map((t) => [t.id, { re: t.re }] as const), ...(Object.entries(CLUES) as [PackId, Clue][])];

/** vende, ensina ou representa a categoria: não presta o serviço. Em dúvida, sem pacote */
const NOT_PROVIDER = new RegExp(
  `\\b(${[
    "loj(as?|inhas?|ao)", "vend(o|a|as|e|em|emos|edor|edora)", "revend\\w*", "distribuidor\\w*", "fabricas?", "fabricantes?", "atacad\\w*", "varejo", "outlet", "importador\\w*", "representa\\w*", "comercia(l|is)(?= (eletric|hidraulic|de ))",
    "mate(rial|riais)", "equipamentos?", "ferramentas?", "ferragens", "acessorios", "artigos", "suprimentos?", "insumos", "pecas", "auto ?pecas", "moto ?pecas", "uniformes?", "cosmeticos?", "tintas?", "perucas?", "camisetas?", "canecas?", "quadros?", "molduras?", "cameras?", "convites?", "brindes?", "papelaria", "livraria", "xerox", "copiadora", "(?<!design(er|ers)? )graficas?", "suplementos?", "jalecos?", "armarinho",
    "(super)?mercados?", "mercearia", "farmacias?", "drogarias?", "pet ?shops?", "agropecuari\\w*", "boutiques?", "brechos?", "restaurante", "lanchonete", "pizzarias?", "hamburguerias?", "burgu?ers?", "sorveterias?", "cafeterias?", "pastelarias?", "churrascarias?", "gastro ?bar", "boteco", "marmitari\\w*", "padaria", "doceria", "confeitaria", "buffets?", "bolos?", "doces", "salgados",
    "escol(a|inha)s?", "auto ?escolas?", "colegios?", "creches?", "faculdades?", "universidades?", "cursos?", "cursinhos?", "academias?",
    "sindicatos?", "associac(ao|oes)", "conselhos?", "federac(ao|oes)", "cooperativas?", "softwares?", "sistemas?", "aplicativos?", "app", "franquias?", "franqueadora",
  ].join("|")})\\b|(?<!\\b(fotografias?|fotos?|fotograf[oa]s?|videos?) de )\\bprodutos\\b|(?<!\\bde )\\bmoda\\b|\\b(aluguel|locacao|locadora) de (trajes?|vestidos?|roupas?|veiculos?|carros?)\\b`,
);
/** o que vem logo antes da profissão e muda o sentido: "Casa do Eletricista", "Cadeiras de barbeiro", "Tudo para o pintor", "O parceiro do pedreiro" */
const ABOUT_THEM = new RegExp(`${AIMED}$|\\b((indicad|recomendad|aprovad|usad|testad)[oa]s? (por|pel[oa]s?)|contratamos|vagas? (de|para)|tod[oa]s?( [oa]s)?|que [oa]s?) $|\\b(parceir[oa]s?|amig[oa]s?|preco( bom)?|escolha|preferid[oa]s?|casa|mundo|shopping|emporio|universo|mercadao|feirao|cadeiras?|maquinas?|kits?|moveis|aparelhos?|tesouras?|capas?|roupas?) d[aeo]s? $`);
/** quem faz, e não o que faz: "Império do Eletricista" é loja; "Império da Barba" é barbearia */
const PERSON = /(istas?|eir[oa]s?|or(a|es|as)?|log[oa]s?|cures?|(mecanic|advogad|arquitet)[oa]s?)$/;
const FOR_PERSON = /\b(imperio|reino) d[aeo]s? $/;
/** em loja de produto, "Depósito do Pedreiro" vende para ele; "Oficina do Mecânico" é dele */
const OF_PERSON = /(?<!\b(oficina|atelie|studio|estudio|espaco|consultorio|clinica|servicos?)) d[aeo]s? $/;

/** figura de linguagem: "Engenharia do Corpo", "Mecânica da Beleza", "Pintor de Sonhos" */
const FIGURE = /\b(engenh|arquitet|mecanic|pint|eletric|hidraulic|jardin|marcen|serralh|encanad|pedreir)\w* (?=d[aeo]s? ((seu|sua|meu|minha|nosso|nossa) )?(corpo|sabor(es)?|beleza|sorrisos?|movimento|mente|alma|vida|amor|felicidade|emoc(ao|oes)|sonhos?|olhar|rosto|pele|cabelos?|unhas?|saude|bem estar|estilo|imagem)\b)/g;
/** O texto sem acento e sem figura de linguagem */
export const literal = (text: string): string => normalize(text).replace(FIGURE, " ").replace(/ +/g, " ").trim();

/** As profissões que o texto diz; null = quem escreve não presta serviço */
function said(text: string | null | undefined, s: KitStore, service: boolean): PackId[] | null {
  const t = literal(text ?? "");
  if (NOT_PROVIDER.test(t)) return null;
  // onde o texto passa a falar com outra profissão: "Tudo para barbeiros, cabeleireiros e manicures"
  let cut = Infinity;
  const hit = (re: RegExp | undefined): number | null => {
    const m = re?.exec(t);
    if (!m) return null;
    const before = t.slice(0, m.index);
    if (!ABOUT_THEM.test(before) && !(PERSON.test(m[0]) && (FOR_PERSON.test(before) || (!service && OF_PERSON.test(before))))) return m.index;
    cut = Math.min(cut, m.index);
    return null;
  };
  const found = SAID.flatMap(([id, c]) => {
    const at = c.not?.test(t) ? null : (hit(c.re) ?? ((c.only ? c.only.includes(s.categorySlug ?? "") : service) ? hit(c.soft) : null));
    return at == null ? [] : [{ id, at }];
  }).filter((x) => x.at < cut).map((x) => x.id);
  // quem dá aula de inglês é professora de idiomas, não as duas coisas
  return found.includes("idiomas") ? found.filter((id) => id !== "aulas") : found;
}

export type PackStore = KitStore & { tagline?: string | null; description?: string | null };
/** Loja de produto que também costuma prestar serviço: a oficina e a marcenaria se cadastram nelas */
const ALSO_SERVICE: ReadonlySet<string> = new Set(["pet", "automotivo", "eletronicos", "casa-e-construcao", "presentes", "outros"]);

/** Beleza e Saúde já dizem o ramo: ali "Arquitetura" e "Mecânica" são só nome */
const BODY: ReadonlySet<string> = new Set(["beleza", "saude"]);
const OFF_BODY: ReadonlySet<ServiceKind> = new Set(["project", "auto", "install"]);

/**
 * O pacote da loja: a profissão gravada, enquanto servir para a categoria; sem ela, a que o nome diz, depois o ramo escrito e, em quem presta serviço, a frase.
 * Só para quem presta serviço. Dois ramos, quem vende para a área ou qualquer dúvida: null, e a loja segue com o do ramo.
 */
export function packOf(about: PackStore): TradePack | null {
  const saved = cleanTradeKey(about.trade);
  if (saved && (isFour(saved) || about.categorySlug == null || about.offersServices || tradeFits(saved, [about.categorySlug]))) return saved === SWEETS_TRADE ? null : PACKS[saved];
  // gravada para outra categoria: volta a valer o nome
  if (saved) return packOf({ ...about, trade: null });
  // chave que não existe mais não diz nada: vale o nome também, senão a regra do conselho deixaria de valer
  if (about.trade && about.trade !== NO_TRADE) return packOf({ ...about, trade: null });
  const trade = tradeOf(about);
  const service = storeKindOf(about) === "service";
  if (!service && !ALSO_SERVICE.has(about.categorySlug ?? "")) return null;
  for (const text of [about.name, about.categoryOther, service ? about.tagline : null]) {
    const found = said(text, about, service);
    if (!found || found.length > 1) return null;
    const [id] = found;
    if (!id || (BODY.has(about.categorySlug ?? "") && OFF_BODY.has(PACKS[id].kind))) continue;
    if (id === "fotografo" && COPIES.test(normalize(`${about.tagline ?? ""} . ${about.description ?? ""}`))) return null;
    // a frase também passa pelas regras das quatro da pergunta ("Outra" gravada, academia, loja)
    return TRADES.some((t) => t.id === id) && id !== (trade ?? tradeOf({ ...about, categoryOther: `${about.categoryOther ?? ""} . ${text}` })) ? null : PACKS[id];
  }
  return about.serviceKind === "photo" ? PACKS.fotografo : null;
}
