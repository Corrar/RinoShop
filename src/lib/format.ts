const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompact = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
});
const num = new Intl.NumberFormat("pt-BR");
const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

/** valores monetários são sempre guardados em CENTAVOS (Int) */
export const money = (cents: number | null | undefined) => brl.format((cents ?? 0) / 100);
export const moneyCompact = (cents: number | null | undefined) => brlCompact.format((cents ?? 0) / 100);
export const number = (n: number | null | undefined) => num.format(n ?? 0);
export const percent = (ratio: number) => pct.format(Number.isFinite(ratio) ? ratio : 0);

/** Maior valor aceito em qualquer campo de dinheiro: R$ 1.000.000,00 */
export const MAX_MONEY_CENTS = 100_000_000;

/**
 * "12,50" | "12.50" | "R$ 1.234,56" | "1.500" (mil e quinhentos) -> centavos.
 * Vazio vira 0; texto que não é valor vira NaN (quem valida decide a mensagem).
 */
export function parseMoney(input: string | number | null | undefined): number {
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : Number.NaN;
  if (input == null) return 0;
  const raw = String(input).replace(/\s|R\$/gi, "");
  if (!raw) return 0;
  if (!/^-?[\d.,]+$/.test(raw)) return Number.NaN;
  let s = raw;
  if (s.includes(",")) {
    // padrão brasileiro: ponto = milhar, vírgula = centavos
    if ((s.match(/,/g) ?? []).length > 1) return Number.NaN;
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    // "1.500" / "12.000.000": pontos de milhar, sem centavos
    s = s.replace(/\./g, "");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    return Number.NaN;
  }
  const v = Number(s);
  return Number.isFinite(v) ? Math.round(v * 100) : Number.NaN;
}

/** Preço alto enquanto a pessoa digita: "45900" vira "45.900" (centavos só depois da vírgula) */
export function typeThousands(input: string): string {
  const [whole, ...cents] = input.replace(/[^\d,]/g, "").split(",");
  const int = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return cents.length ? `${int || "0"},${cents.join("").slice(0, 2)}` : int;
}

export const centsToInput = (cents: number | null | undefined) =>
  cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");

/** Fuso de Rinópolis: o servidor (Vercel) roda em UTC, então todo texto de data fixa o fuso */
export const APP_TIME_ZONE = "America/Sao_Paulo";

export function date(d: Date | string | null | undefined, opts?: Intl.DateTimeFormatOptions) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: APP_TIME_ZONE,
    ...(opts ?? { day: "2-digit", month: "short", year: "numeric" }),
  }).format(new Date(d));
}

export function dateTime(d: Date | string | null | undefined) {
  return date(d, { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function relative(d: Date | string) {
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
  if (Math.abs(diff) < 60) return "agora";
  if (Math.abs(diff) < 3600) return rtf.format(-Math.round(diff / 60), "minute");
  if (Math.abs(diff) < 86400) return rtf.format(-Math.round(diff / 3600), "hour");
  if (Math.abs(diff) < 86400 * 30) return rtf.format(-Math.round(diff / 86400), "day");
  return date(d);
}

/** tempo de espera para frases como "chegou há …": 45 min, 2 h 10 min, 3 dias (antes: "2518 min") */
export function elapsedText(min: number) {
  const m = Math.max(0, Math.floor(min));
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / (24 * 60));
  return d === 1 ? "1 dia" : `${d} dias`;
}

/** "YYYY-MM-DD" do dia em Rinópolis (UTC-3), igual no servidor e no navegador */
export function toDateInput(d: Date | string | null | undefined) {
  if (!d) return "";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  return new Date(x.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** "18991234567" → "(18) 99123-4567"; o que não for telefone volta como veio */
export function phone(digits: string | null | undefined) {
  if (!digits) return digits ?? null;
  return digits.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
}
