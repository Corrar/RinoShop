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

/** "12,50" | "12.50" | "R$ 1.234,56" -> centavos */
export function parseMoney(input: string | number | null | undefined): number {
  if (typeof input === "number") return Math.round(input * 100);
  if (!input) return 0;
  let s = String(input).replace(/[^\d,.-]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const v = Number.parseFloat(s);
  return Number.isFinite(v) ? Math.round(v * 100) : 0;
}

export const centsToInput = (cents: number | null | undefined) =>
  cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");

export function date(d: Date | string | null | undefined, opts?: Intl.DateTimeFormatOptions) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("pt-BR", opts ?? { day: "2-digit", month: "short", year: "numeric" }).format(
    new Date(d),
  );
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

export function toDateInput(d: Date | string | null | undefined) {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}
