import type { OptionGroup } from "@/lib/cart";
import type { ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput, parseMoney } from "@/lib/format";
import { CONSULT, MAX_MONTH_VISITS, MONTHS, monthlyKit, monthlyPrice, monthlyText, monthsName, readMonthly, type Monthly, type Months, type VisitWord } from "@/lib/monthly";
import type { PackId } from "@/lib/trade-packs";
import { typedMoneyError } from "@/lib/typed-money";
import { chargeWire, emptyCharge, priceKey, resolveCharge, type ChargeWire, type Resolved } from "./form";

/* ==========================================================================
   "Por mês" em "Como você cobra?": o preço fechado de 1, 3, 6 ou 12 meses.
   Como o curso, a parte dele mora aqui, separada das outras: ir e voltar não
   apaga nada. Para o servidor vai como quantidade (a duração é a quantidade) e,
   num campo ao lado, quantas vezes por mês (lib/monthly.ts). Regras puras.
   ========================================================================== */

export type MonthForm = {
  /** é por mês agora; desligado, o que foi digitado continua guardado */
  on: boolean;
  /** preço do período todo, como digitado; em branco, a loja não vende essa duração */
  prices: Partial<Record<Months, string>>;
  /** quantas por mês, como digitado */
  visits: string;
  /** 6 e 12 meses à vista */
  more: boolean;
};

/** Nome do campo na tela = chave do erro */
export const MONTH_VISITS = "monthly:vezes";
const packId = (n: Months) => `mes_${n}`;
export const monthKey = (n: Months) => priceKey(packId(n));
/** as que já vêm à vista; o resto fica em "Mais durações" */
export const FIRST_MONTHS: readonly Months[] = [1, 3];

export const emptyMonth = (): MonthForm => ({ on: false, prices: {}, visits: "", more: false });

/** Item salvo → o formulário e as outras opções dele; null = não é por mês */
export function readMonth(p: { price: number | null; options: OptionGroup[]; monthly?: unknown }): { form: MonthForm; rest: OptionGroup[] } | null {
  const m = readMonthly({ price: p.price ?? 0, options: p.options, monthly: p.monthly });
  if (!m) return null;
  const sold = MONTHS.filter((n) => m.prices[n] != null);
  return {
    form: { on: true, prices: Object.fromEntries(sold.map((n) => [n, centsToInput(m.prices[n]!)])), visits: m.visits ? String(m.visits) : "", more: sold.some((n) => !FIRST_MONTHS.includes(n)) },
    rest: m.rest,
  };
}

const typed = (f: MonthForm) => MONTHS.filter((n) => f.prices[n]?.trim());

/** O que vai no campo "charge": as durações são as quantidades */
export function monthWire(f: MonthForm, trade: ChargeTrade): ChargeWire {
  const blank = emptyCharge(trade, "qty");
  return chargeWire({ ...blank, qty: { ...blank.qty, id: "duracao", name: "Duração", on: false, packs: typed(f).map((n) => ({ id: packId(n), name: monthsName(n), price: f.prices[n]! })) } }, trade);
}

const visitsOf = (f: MonthForm): number | null => (f.visits.trim() ? Number(f.visits) : null);
/** O campo "monthly"; vazio = não é por mês */
export const monthField = (f: MonthForm): string => (f.on ? JSON.stringify({ visits: visitsOf(f) } satisfies Monthly) : "");

export const visitsError = (visits: number | null): string | null =>
  visits === null || (Number.isInteger(visits) && visits >= 1 && visits <= MAX_MONTH_VISITS) ? null : `Coloque de 1 a ${MAX_MONTH_VISITS} por mês, ou deixe sem número.`;

/** Confere o que foi digitado e monta o que é gravado */
export function resolveMonth(f: MonthForm, others: readonly OptionGroup[]): (Extract<Resolved, { ok: true }> & { monthly: Monthly }) | Extract<Resolved, { ok: false }> {
  const visits = visitsOf(f);
  const wrong = visitsError(visits);
  if (!typed(f).length) return { ok: false, errors: { [monthKey(1)]: "Coloque o preço de pelo menos uma duração.", ...(wrong ? { [MONTH_VISITS]: wrong } : {}) } };
  // o ramo só escolhe exemplos, que aqui são trocados pelos meses
  const r = resolveCharge(monthWire(f, "other"), others);
  if (!r.ok || wrong) return { ok: false, errors: { ...(r.ok ? {} : r.errors), ...(wrong ? { [MONTH_VISITS]: wrong } : {}) } };
  return { ...r, monthly: { visits } };
}

/* ------------------------------ prévia ------------------------------ */

export const monthWord = (pack: PackId | null | undefined): VisitWord => monthlyKit(pack)?.word ?? CONSULT;

export type MonthView = { /** "3 meses, 1 consulta por mês" */ text: string; /** "R$ 600,00 pelos 3 meses" */ price: string };

/** Como o cliente vê, com o que já dá para mostrar */
export function monthPreview(f: MonthForm, word: VisitWord): MonthView[] {
  const visits = visitsOf(f);
  return typed(f).flatMap((n) => {
    const cents = typedMoneyError(f.prices[n]!, MAX_MONEY_CENTS) ? 0 : parseMoney(f.prices[n]!);
    return cents > 0 ? [{ text: monthlyText(n, visitsError(visits) ? null : visits, word), price: monthlyPrice(cents, n) }] : [];
  });
}
