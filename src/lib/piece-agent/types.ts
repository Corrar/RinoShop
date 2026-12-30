import type { Variant, VariantKey } from "@/lib/variants";

/* ==========================================================================
   Ajudante das peças: o que as partes trocam entre si. Só tipos e limites.
   Desenho: docs/superpowers/specs/2026-12-30-ajudante-das-pecas-design.md
   ========================================================================== */

/* ---------------------------- a frase ---------------------------- */

/** Uma mudança já fechada: peça, tamanho e valor certos */
export type Move =
  | { do: "sell"; id: string; key: VariantKey | null; qty: number }
  | { do: "add"; id: string; key: VariantKey | null; qty: number }
  /** centavos; `price` muda o preço, `promo` põe a promoção (null = tira) */
  | { do: "price"; id: string; price: number }
  | { do: "promo"; id: string; promo: number | null }
  /** tira da loja ou põe de volta */
  | { do: "show"; id: string; on: boolean };
export const MAX_MOVES = 12;
export const MAX_MOVE_QTY = 99;

/** Falta a pessoa dizer: qual das peças parecidas, ou qual tamanho e cor. `move` = a mudança sem essa parte */
export type Doubt = { ask: "piece"; ids: string[]; move: DraftMove } | { ask: "key"; id: string; keys: VariantKey[]; move: DraftMove };
export type DraftMove = { do: Move["do"]; id?: string; key?: Partial<VariantKey> | null; qty?: number; price?: number; promo?: number | null; on?: boolean };

/** O que a frase quer. `search` = é só busca; `unclear` = parece um pedido, e as regras não fecharam (a IA pode ajudar) */
export type Said = { kind: "moves"; moves: Move[]; doubts: Doubt[] } | { kind: "unclear" } | { kind: "search" };

/** `ok` por mudança; a que falhou diz por quê. `undo` = recibo para desfazer tudo o que deu certo */
export type MovesDone = { ok: boolean; message?: string; done: { id: string; stock?: number | null; variants?: Variant[]; available?: boolean }[]; failed: { index: number; message: string }[]; undo: string | null };

/* ---------------------------- o que fazer agora ---------------------------- */

/** O que o banco sabe de cada peça */
export type PieceFacts = {
  id: string;
  name: string;
  section: string;
  imageUrl: string | null;
  available: boolean;
  stock: number | null;
  price: number;
  promoPrice: number | null;
  /** dias desde que entrou na loja */
  age: number;
  /** dias desde a última venda (balcão ou app); null = nunca vendeu */
  lastSold: number | null;
  /** vendidas nos últimos 30 e 14 dias */
  sold30: number;
  sold14: number;
  /** vendidas em 30 dias por tamanho, já com o nome, da que mais sai para a que menos sai; `left` = quantas tem hoje */
  sizes: { id: string; name: string; sold: number; left: number }[];
  /** clientes no "Avise-me quando voltar" */
  waiting: number;
  /** dias desde a última vez que chegou, voltou à venda ou a contagem baixou; null = nada registrado */
  restocked: number | null;
  /** aceita baixar o preço com um toque: preço fechado, sem preço por escolha */
  plain: boolean;
  /** dá para repor? Sob encomenda e combo não contam quantidade; sem o campo, conta */
  countsStock?: boolean;
  /** já tem desconto de uma promoção do dia (deals.ts) */
  dealt?: boolean;
  /** dias desde a primeira venda registrada da loja, igual em todas as peças; null ou sem o campo = nenhuma */
  firstSale?: number | null;
};

export type NextKey = "waiting" | "size" | "fast" | "stale" | "count" | "news" | "auto";
/** O cartão do ajudante. `go` = o que o botão abre */
export type NextStep = {
  key: NextKey;
  /** muda quando a situação muda: "Agora não" vale só para esta */
  mark: string;
  title: string;
  text: string;
  /** quantas peças o cartão junta (paradas, sem quantidade): dispensado, só volta antes dos 7 dias se este número dobrar */
  count?: number;
  button: string;
  /** fotos que o cartão mostra (até 3) */
  images: string[];
  go: { open: "restock"; id: string } | { open: "stale"; ids: string[] } | { open: "count" } | { open: "auto" } | { href: string };
};

/* ---------------------------- automático ---------------------------- */

export const STALE_DAYS = 45;
export const CUTS = [10, 20, 30] as const;
export type Cut = (typeof CUTS)[number];
export type PieceAgent = {
  /** `since` = quando ligou: a primeira vez é uma semana depois */
  auto: { on: boolean; pct: Cut; since?: string };
  /** a última vez que baixou sozinho; `promo` = a promoção que ele pôs em cada uma */
  last: { at: string; items: { id: string; promo: number }[] } | null;
  /** o automático não mexe mais nestas: o dono desmarcou, desfez, ou elas já tiveram a vez */
  kept: string[];
};

/* ---------------------------- PieceMove.kind ---------------------------- */

/** COUNTER = vendida no balcão; RESTOCK = chegou; BACK = voltou à venda (qty 1); ADJUST = a contagem baixou (não é venda, mas alguém mexeu na peça) */
export type MoveKind = "COUNTER" | "RESTOCK" | "BACK" | "ADJUST";
