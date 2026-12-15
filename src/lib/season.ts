/**
 * Tema da época: o mascote e o logotipo ganham a versão de Natal (gorro e neve) de
 * 1º de dezembro a 6 de janeiro (Dia de Reis), no horário de Brasília, e voltam
 * sozinhos ao normal depois. NEXT_PUBLIC_SEASON=natal|off força um dos dois.
 */
export type Season = "natal" | null;

export function seasonAt(date: Date): Season {
  const forced = process.env.NEXT_PUBLIC_SEASON?.trim();
  if (forced === "off") return null;
  if (forced === "natal") return "natal";
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", month: "numeric", day: "numeric" }).formatToParts(date);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return month === 12 || (month === 1 && day <= 6) ? "natal" : null;
}

export function currentSeason(): Season {
  return seasonAt(new Date());
}
