import type { StoreZone } from "@/lib/store-zone";

/** Dinheiro das entregas e histórico: tipos que as telas usam, sem servidor. O Vitraa só registra o que os dois dizem */

export const CASH_MAX_CENTS = 10_000_000;

/** SAID = falta a loja conferir. DIFF = a loja contou outro valor. OK = certo para os dois */
export type DropState = "SAID" | "DIFF" | "OK";
export type CashDropView = {
  id: string; cents: number; rides: number; saidAt: string; state: DropState;
  /** quanto a loja contou, em DIFF ou no que foi acertado depois de um DIFF */
  countedCents: number | null;
  /** a loja marcou que recebeu, sem a pessoa dizer antes */
  byStore: boolean;
};

/** O que está na mão agora, em uma loja. `openPrice`: entregas com valor a combinar (o recebido pode ser outro) */
type Hand = { cents: number; rides: number; openPrice: number };

/** Quem entrega: uma linha por loja */
export type RiderCash = Hand & { staffId: string; store: string; tz: StoreZone; drops: CashDropView[] };
/** Loja: uma linha por pessoa. `active` false = já saiu da equipe */
export type DeskCash = Hand & { staffId: string; name: string; active: boolean; drops: CashDropView[] };

/** HAND = ainda na mão; os outros, como em DropState */
export type RideCash = { cents: number; state: "HAND" | DropState };
export type HistoryRide = { id: string; number: number | null; store: string; neighborhood: string; at: string; tz: StoreZone; /** valor da entrega no combinado do dia */ payCents: number | null; cash: RideCash | null };
export type RideHistory = {
  /** "AAAA-MM" */
  month: string;
  label: string;
  prev: string | null;
  next: string | null;
  total: number;
  /** mais entregas primeiro */
  stores: { store: string; rides: number }[];
  /** do dia mais novo para o mais antigo, no relógio de cada loja */
  days: { day: string; rides: HistoryRide[] }[];
  /** o mês tem mais do que a lista mostra */
  cut: boolean;
};
