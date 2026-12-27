/**
 * Motivos de denúncia (avaliação, item ou loja). Fica fora de lib/reports para o formulário
 * do navegador poder usar a mesma lista que o servidor confere.
 */
export const REPORT_REASONS = [
  { code: "OFFENSIVE", label: "Ofensivo, preconceito ou ameaça" },
  { code: "PERSONAL_DATA", label: "Mostra dados pessoais de alguém" },
  { code: "FAKE", label: "Falso ou enganoso" },
  { code: "SCAM", label: "Golpe ou fraude" },
  { code: "SPAM", label: "Propaganda ou spam" },
  { code: "ILLEGAL", label: "Produto ou serviço proibido" },
  { code: "OTHER", label: "Outro motivo" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["code"];
export type ReportTarget = "REVIEW" | "STORE" | "PRODUCT";

export const REPORT_REASON_CODES = REPORT_REASONS.map((r) => r.code) as [ReportReason, ...ReportReason[]];

export function reportReasonLabel(code: string) {
  return REPORT_REASONS.find((r) => r.code === code)?.label ?? "Outro motivo";
}

/** Texto livre da denúncia (opcional, menos em "Outro motivo") */
export const REPORT_DETAILS_MAX = 500;
