/* ==========================================================================
   Preço por kg ou medida. `Product.price` é o valor de 1 unidade da medida e
   as quantidades são SEMPRE inteiros em milésimos da unidade (2 kg = 2000,
   300 g numa medida de 100 g = 3000). Regras puras, iguais na página e no
   servidor. Desenho: docs/superpowers/specs/2026-12-26-como-voce-cobra-design.md
   ========================================================================== */

export const MEASURE_UNITS = ["kg", "100g", "l", "m", "m2", "hora", "diaria"] as const;
export type MeasureUnit = (typeof MEASURE_UNITS)[number];

export type Measure = {
  unit: MeasureUnit;
  /** menor pedido, em milésimos */
  min: number;
  /** de quanto em quanto aumenta, em milésimos */
  step: number;
  /** o valor só fecha quando a loja pesa ou mede */
  weigh: boolean;
  /** 1 unidade serve quantas pessoas (só ajuda a escolher) */
  serves?: number;
};

type UnitInfo = {
  /** botão do cadastro */
  label: string;
  /** depois do preço: "R$ 60,00 o kg" */
  price: string;
  /** curto, nas escolhas: "R$ 75,00 /kg" */
  short: string;
  /** título da escolha do cliente */
  ask: string;
  /** como a escolha aparece no pedido: "Peso: 2 kg" */
  group: string;
  /** pergunta da loja na hora de fechar o valor */
  real: string;
  /** padrões do cadastro */
  min: number;
  step: number;
  weigh: boolean;
};

export const UNIT: Record<MeasureUnit, UnitInfo> = {
  kg: { label: "kg", price: "o kg", short: "/kg", ask: "Quantos quilos?", group: "Peso", real: "Quanto pesou?", min: 1000, step: 500, weigh: true },
  "100g": { label: "100 g", price: "cada 100 g", short: "/100 g", ask: "Quantos gramas?", group: "Peso", real: "Quanto pesou?", min: 1000, step: 1000, weigh: true },
  l: { label: "litro", price: "o litro", short: "/litro", ask: "Quantos litros?", group: "Quantidade", real: "Quantos litros deu?", min: 1000, step: 500, weigh: false },
  m: { label: "metro", price: "o metro", short: "/metro", ask: "Quantos metros?", group: "Medida", real: "Quantos metros deu?", min: 1000, step: 500, weigh: false },
  m2: { label: "m²", price: "o m²", short: "/m²", ask: "Quantos m²?", group: "Medida", real: "Quantos m² deu?", min: 1000, step: 1000, weigh: true },
  hora: { label: "hora", price: "a hora", short: "/hora", ask: "Quantas horas?", group: "Tempo", real: "Quantas horas foram?", min: 1000, step: 1000, weigh: false },
  diaria: { label: "diária", price: "a diária", short: "/diária", ask: "Quantas diárias?", group: "Tempo", real: "Quantas diárias foram?", min: 1000, step: 1000, weigh: false },
};

/** maior quantidade de um pedido, em milésimos (500 unidades da medida) */
export const AMOUNT_MAX = 500_000;
export const SERVES_MAX = 100;

export const isUnit = (v: unknown): v is MeasureUnit => MEASURE_UNITS.includes(v as MeasureUnit);
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Medida do banco ou do formulário; null = o item não é por medida (ou o que veio está estragado) */
export function parseMeasure(raw: unknown): Measure | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (!isUnit(o.unit)) return null;
  const min = int(o.min, 1, AMOUNT_MAX);
  const step = int(o.step, 1, AMOUNT_MAX);
  if (min == null || step == null) return null;
  const serves = int(o.serves, 1, SERVES_MAX);
  return { unit: o.unit, min, step, weigh: o.weigh === true, ...(serves ? { serves } : {}) };
}

export const defaultMeasure = (unit: MeasureUnit): Measure => ({ unit, min: UNIT[unit].min, step: UNIT[unit].step, weigh: UNIT[unit].weigh });

/** Medida gravada que não dá para ler. O preço é o de 1 kg: sem ela o item não pode ser vendido "por unidade" */
export const brokenMeasure = (raw: unknown): boolean => raw != null && parseMeasure(raw) === null;

/** Os gramas da medida "100 g" e os do kg são os mesmos: 300 g continuam 300 g quando a loja troca uma pela outra */
const GRAMS: Partial<Record<MeasureUnit, number>> = { kg: 1, "100g": 10 };

/** Quantidade escolhida noutra medida, na de agora; null = não dá para converter (1 hora não vira kg). Sem `from` (sacola antiga), vale como está */
export function convertAmount(amount: number, from: MeasureUnit | undefined, to: MeasureUnit): number | null {
  if (!from || from === to) return amount;
  const a = GRAMS[from];
  const b = GRAMS[to];
  return a && b ? Math.max(1, Math.round((amount * b) / a)) : null;
}

/** maior quantidade que respeita o mínimo e o passo */
export const maxAmount = (m: Pick<Measure, "min" | "step">) => m.min + Math.floor((AMOUNT_MAX - m.min) / m.step) * m.step;

/** Quantidade válida mais perto (nunca abaixo do pedido, a não ser no máximo): a loja pode ter mudado o mínimo ou o passo */
export function snapAmount(m: Pick<Measure, "min" | "step">, amount: unknown): number {
  const a = typeof amount === "number" && Number.isFinite(amount) ? Math.round(amount) : m.min;
  if (a <= m.min) return m.min;
  return Math.min(maxAmount(m), m.min + Math.ceil((a - m.min) / m.step) * m.step);
}

/** O servidor só aceita o que a tela consegue montar */
export const validAmount = (m: Pick<Measure, "min" | "step">, amount: unknown): amount is number =>
  typeof amount === "number" && Number.isInteger(amount) && snapAmount(m, amount) === amount;

const num = (milli: number) => (milli / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** "2,5 kg" · "300 g" · "1 metro" · "3 diárias" */
export function amountText(unit: MeasureUnit, amount: number): string {
  const one = amount <= 1000;
  switch (unit) {
    case "kg":
      return `${num(amount)} kg`;
    case "100g":
      return `${num(amount * 100)} g`;
    case "l":
      return `${num(amount)} ${one ? "litro" : "litros"}`;
    case "m":
      return `${num(amount)} ${one ? "metro" : "metros"}`;
    case "m2":
      return `${num(amount)} m²`;
    case "hora":
      return `${num(amount)} ${one ? "hora" : "horas"}`;
    case "diaria":
      return `${num(amount)} ${one ? "diária" : "diárias"}`;
  }
}

/** "Serve cerca de 20 pessoas" */
export function servesText(m: Measure, amount: number): string | null {
  if (!m.serves) return null;
  const n = Math.max(1, Math.round((m.serves * amount) / 1000));
  return `Serve cerca de ${n} ${n === 1 ? "pessoa" : "pessoas"}`;
}

/** Valor de uma parte cobrada por unidade da medida, arredondado ao centavo */
export const perAmount = (centsPerUnit: number, amount: number) => Math.round((centsPerUnit * amount) / 1000);

/** Texto da medida digitada ("2,150", "2.15", "300") em milésimos da unidade; null = não deu para ler */
export function parseAmount(unit: MeasureUnit, typed: string): number | null {
  let t = typed.trim().replace(/\s/g, "");
  // em gramas o ponto é de milhar ("1.500 g"); em kg é decimal ("2.150")
  if (unit === "100g" && /^\d{1,3}\.\d{3}$/.test(t)) t = t.replace(".", "");
  if (!/^\d{1,6}([.,]\d{1,3})?$/.test(t)) return null;
  const v = Number(t.replace(",", "."));
  // em "100 g" a loja digita os gramas
  const milli = Math.round(unit === "100g" ? v * 10 : v * 1000);
  return milli >= 1 && milli <= AMOUNT_MAX * 2 ? milli : null;
}

/** O contrário de parseAmount: o que vai no campo ("2,15") */
export const amountInput = (unit: MeasureUnit, amount: number) =>
  (unit === "100g" ? amount / 10 : amount / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false });

/* ----------------------------- medida no pedido ----------------------------- */

/** Medida como fica gravada no item do pedido */
export type ItemMeasure = {
  unit: MeasureUnit;
  /** o que o cliente pediu */
  asked: number;
  /** o que vale agora (depois de pesar, o peso de verdade) */
  amount: number;
  /** valor de 1 unidade sem as escolhas (o sabor vem nas opções, com `per`) */
  rate: number;
  /** o valor depende da pesagem */
  weigh: boolean;
  /** a loja já pesou */
  done?: boolean;
};

export function readItemMeasure(raw: unknown): ItemMeasure | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const asked = int(o.asked, 1, AMOUNT_MAX * 2);
  const amount = int(o.amount, 1, AMOUNT_MAX * 2);
  const rate = int(o.rate, 0, Number.MAX_SAFE_INTEGER);
  if (!isUnit(o.unit) || asked == null || amount == null || rate == null) return null;
  return { unit: o.unit, asked, amount, rate, weigh: o.weigh === true, ...(o.done === true ? { done: true } : {}) };
}

/** id da escolha que diz a quantidade ("2 kg") entre as opções do pedido */
export const MEASURE_OPTION_ID = "med_amount";
export const isMeasurePart = (optionId: string) => optionId.startsWith("med_");

/** A quantidade escrita como uma escolha: aparece em todo lugar que já mostra as opções */
export const measureOption = (m: Pick<ItemMeasure, "unit" | "amount" | "asked" | "done">) => ({
  id: MEASURE_OPTION_ID,
  group: UNIT[m.unit].group,
  name: m.done && m.amount !== m.asked ? `${amountText(m.unit, m.amount)} (pediu ${amountText(m.unit, m.asked)})` : amountText(m.unit, m.amount),
  price: 0,
});

/** Valor de um item por medida: taxa e adicionais por unidade × quantidade, mais o que soma uma vez só */
export function measuredPrice(rate: number, options: readonly { price: number; per?: boolean }[], amount: number): number {
  return options.reduce((s, o) => s + (o.per ? perAmount(o.price, amount) : o.price), perAmount(rate, amount));
}

/** Passou de 15% do pedido: a loja combina com o cliente antes */
export const weighsTooMuch = (asked: number, amount: number) => amount * 100 > asked * 115;

/** Deu menos da metade do pedido: quase sempre é erro de digitação */
export const weighsTooLittle = (asked: number, amount: number) => amount * 2 < asked;

/** Falta pesar algum item deste pedido? */
export const needsWeighing = (items: readonly { measure?: ItemMeasure | null }[]) => items.some((i) => i.measure?.weigh && !i.measure.done);
