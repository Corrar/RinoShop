import type { OpeningHours } from "@/lib/hours";
import type { PriceType } from "@/lib/price-type";

/* ==========================================================================
   Ordens que o Assistente cumpre na hora ("muda a consulta para 200").

   O caminho:
   1. read.ts (regras) ou aiDeeds (ai.ts, resposta da IA) devolvem DeedRead;
   2. check.ts confere cada ordem contra a loja: é a mesma conferência para as
      regras, para a IA, para o toque numa pergunta e para o Desfazer;
   3. run.ts grava com a loja travada e devolve DeedReply: o antes, o depois e
      a ordem contrária.
   Nenhuma ordem apaga, cobra, manda mensagem ou mexe em conta, plano,
   documento, chave Pix e acesso: não existe tipo para isso aqui.
   ========================================================================== */

/** "HH:MM", como em Store.openingHours */
export type Turns = [string, string][];
/** Um pacote de meses, com o preço fechado do período inteiro */
export type MonthPack = { months: number; price: number };
/** uma quantidade (1 = unidade, 100 = cento) e o preço dela inteira */
export type UnitPack = { units: number; price: number };

/**
 * A ordem lida. `from` é o valor de agora: se mudou no meio do caminho, nada é gravado.
 * `sure`: a pessoa já viu a pergunta e tocou para fazer assim mesmo. Dinheiro em centavos, dia "AAAA-MM-DD", hora em minutos.
 */
export type Deed =
  | { kind: "price"; id: string; from: number; to: number; sure?: true }
  | { kind: "time"; id: string; from: number | null; to: number | null }
  | { kind: "return"; id: string; from: number | null; to: number | null }
  | { kind: "name"; id: string; from: string; to: string }
  /** `erase`: pediu para apagar, e aqui nada é apagado: a tela diz isso */
  /** `born`: é o desfazer de um item que acabou de nascer */
  | { kind: "show"; id: string; from: boolean; to: boolean; erase?: true; born?: true }
  /** o preço de cada duração de um item por mês: a lista inteira, com as que ficam como estão */
  | { kind: "months"; id: string; from: MonthPack[]; to: MonthPack[] }
  /** o preço de cada quantidade, em ordem. Só a unidade = item de um preço só */
  | { kind: "packs"; id: string; from: UnitPack[]; to: UnitPack[] }
  | { kind: "add"; name: string; price: number; priceType: PriceType; minutes: number | null; returnDays: number | null; months: MonthPack[] | null }
  /** fecha um dia, um período ou parte do dia na agenda */
  | { kind: "close"; day: string; endDay: string; start: number; end: number; sure?: true }
  /** só para desfazer o `close`: tira aquele bloqueio */
  | { kind: "open"; block: string; day: string; endDay: string; start: number; end: number }
  | { kind: "hours"; weekday: number; from: Turns; to: Turns; sure?: true; /** só no desfazer: a loja não tinha horário nenhum, e volta a não ter */ blank?: true }
  /** texto da loja, só quando está vazio (ready.ts) */
  | { kind: "about"; from: string; to: string };

/** Por que o preço deste item só muda na tela dele */
export type PriceLock = "promo" | "options" | "measure" | "course" | "month" | "combo" | "quote";
/** Um item da loja, só com o que as ordens leem */
export type DeedItem = {
  id: string;
  name: string;
  price: number;
  priceType: PriceType;
  minutes: number | null;
  returnDays: number | null;
  /** aparece para o cliente */
  on: boolean;
  /** estoque zerado: não volta à venda sem dizer a quantidade */
  empty: boolean;
  /** a seção da vitrine: "aumenta os doces 10%" */
  section?: string | null;
  lock: PriceLock | null;
  /** item por mês: o preço fechado de cada duração */
  months?: MonthPack[];
  /** o preço de cada quantidade, quando o cadastro dele cabe numa lista dessas sem perder nada */
  packs?: UnitPack[];
};
export type DeedPlace = {
  items: DeedItem[];
  hours: OpeningHours;
  /** hoje, no relógio da loja */
  today: string;
  /** atende como serviço: tempo e retorno existem */
  serves: boolean;
  /** tem agenda: dá para fechar um dia só */
  agenda: boolean;
  /** o cliente marca horário: a loja não pode ficar sem nenhum */
  timed: boolean;
  about: string;
  pharmacy: boolean;
  /** o ramo: numa doceria, "os doces" são a loja toda */
  trade?: string;
  /** roupa tem tamanho e cor: item novo só pela tela */
  clothes: boolean;
};

/** Uma opção de um toque: faz (`deeds`, vazio = deixar como está) ou abre a tela certa (`href`). `drop`: tira este nome só da sugestão na tela */
export type DeedOption = { label: string; deeds: Deed[]; drop?: string; href?: undefined } | { label: string; href: string; deeds?: undefined; drop?: undefined };
/** Pergunta que se responde com um toque */
export type DeedAsk = { question: string; /** uma frase curta, quando ajuda a decidir */ why?: string; /** o antes e o depois de cada item, quando o toque muda muitos */ lines?: DeedLine[]; options: DeedOption[] };

export type DeedRead = {
  deeds: Deed[];
  asks: DeedAsk[];
  /** o que pediu já está assim: "Consulta já custa R$ 200,00." */
  already: string[];
  /** ficou um pedaço sem entender: a tela pede para escrever só ele, sem repetir o texto */
  missed: boolean;
  /** o dinheiro escrito nesse pedaço, já em texto: "R$ 45,00" */
  left?: string[];
};

/** Uma linha do cartão "Pronto" */
export type DeedLine = { title: string; what: string; before: string | null; after: string; note?: string };
/** `undo`: as ordens contrárias, na ordem em que devem ser feitas */
export type DeedDone = { lines: DeedLine[]; undo: Deed[] };
/** Resposta das ações: o que foi feito, o que precisa de um toque e o que não deu (`problems`, sem dado de ninguém) */
export type DeedReply = { done: DeedDone | null; asks: DeedAsk[]; problems: string[] };
