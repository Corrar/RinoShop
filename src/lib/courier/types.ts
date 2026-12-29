import type { CourierFileKind, Prisma } from "@prisma/client";
import type { StoreZone } from "@/lib/store-zone";

/** Rede de motoboys: tipos divididos entre servidor e telas (nada de servidor aqui). */

/** transação do Prisma: quem recebe `tx` nunca abre outra */
export type Tx = Prisma.TransactionClient;

export type Mode = "OFF" | "SIGNUP" | "ON";
export type Side = "STORE" | "COURIER";
export type PayKind = "DELIVERY" | "DAILY" | "BOTH";
export type BikeKind = "COURIER" | "STORE" | "ANY";

export type ItemKey = "cpf" | "cnh" | "face" | "phone" | "catA" | "ear" | "plate" | "course" | "redPlate" | "inspection";
/** conferido, declarado, não tem, não sabe. Declarado nunca aparece como conferido */
export type ItemState = "CHECKED" | "DECLARED" | "NO" | "UNKNOWN";
/** item que não está aqui vale como UNKNOWN */
export type Items = Partial<Record<ItemKey, ItemState>>;

/** Um pedido de correção: a frase que ele lê e os arquivos que a respondem ([] = é um dado digitado, ou não dá para saber) */
export type FixAsk = { text: string; files: CourierFileKind[] };

export type FailCode = "STALE" | "EXPIRED" | "FULL" | "BUSY" | "NOT_ALLOWED" | "NOT_FOUND" | "LIMIT";
export type Fail = { ok: false; message: string; errors?: Record<string, string[]>; code?: FailCode };
export type Result<T = object> = ({ ok: true; message?: string } & T) | Fail;

/** instantes em UTC (ISO) */
export type DayTerm = { start: string; end: string };
export type StoreBike = { model: string; plate: string; docOk: "YES" | "NO" | "UNKNOWN"; redPlate: ItemState; inspection: ItemState; insurance: "YES" | "NO" | "UNKNOWN" };

/** O que foi combinado. Valores em centavos; o que não vale para a forma escolhida é null (regras em terms.ts) */
export type JobTerms = {
  v: 1;
  tz: StoreZone;
  days: DayTerm[];
  pay: PayKind;
  dailyCents: number | null;
  perCents: number | null;
  /** entrega fora da cidade, no lugar do valor normal */
  farCents: number | null;
  /** mínimo do dia: a loja completa até aqui */
  minCents: number | null;
  /** quem paga a gasolina; STORE com a moto dele = ajuda de fuelCents por dia */
  fuel: "COURIER" | "STORE";
  fuelCents: number | null;
  payWhen: "SAME_DAY" | "NEXT_DAY" | "WEEK";
  bike: BikeKind;
  storeBike: StoreBike | null;
  /** onde entrega */
  area: string;
  /** valor se a loja desmarcar em cima da hora */
  lateCents: number | null;
  needsBag: boolean;
  cardMachine: boolean;
  cash: boolean;
  /** quanto dinheiro leva por saída */
  cashMaxCents: number | null;
  snack: boolean;
  note: string;
};
/** Na proposta e no contrato a moto já está escolhida */
export type DealTerms = JobTerms & { bike: "COURIER" | "STORE" };

/** De onde veio o aceite. Só é guardado cifrado */
export type Evidence = { ip: string; userAgent: string };

/** Aviso a mandar: só ids, nunca conteúdo */
export type NetworkEvent =
  /** SENT: chegou para conferir, começa o agente. WAITING: agora precisa de uma pessoa */
  | { kind: "PROFILE_SENT" | "PROFILE_WAITING" | "PROFILE_RESULT" | "PROFILE_CORRECTED" | "PIX_CHANGED" | "CPF_CLASH"; profileId: string }
  | { kind: "STORE_ASKED" | "STORE_ALLOWED"; storeId: string }
  | { kind: "JOB_OPEN"; jobId: string }
  | { kind: "APPLIED" | "INVITED" | "COUNTERED" | "CHANGED" | "CLOSED" | "UNDONE"; dealId: string }
  | { kind: "DAY_CANCELLED" | "REPLACE_ASKED" | "ARRIVED" | "SETTLE" | "PAID" | "UNPAID" | "NO_SHOW"; dayId: string }
  | { kind: "CASE_OPEN" | "CASE_CLOSED"; caseId: string }
  /** a cidade passou a receber cadastros: ligou a rede, escolheu a cidade ou soltou a pausa dos cadastros */
  | { kind: "CITY_OPEN"; citySlug: string }
  /** as lojas da cidade passaram a poder contratar */
  | { kind: "NETWORK_ON"; citySlug: string };
