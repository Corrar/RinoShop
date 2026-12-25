/** Formulário "Pedir orçamento": textos, conferência no aparelho e montagem do envio. Puro (sem tela). */
import { closedByHours } from "@/lib/hours";
import { QUOTE_TEXT_MAX, QUOTE_TEXT_MIN } from "@/lib/quote";
import { cleanServiceKind, type ServiceKind } from "@/lib/service-kinds";
import { uploadPlan } from "@/lib/upload-limits";
import type { StoreKind } from "@/lib/verticals";

/** /loja/<slug>?orcamento=1 abre o formulário */
export const QUOTE_OPEN_PARAM = "orcamento";

export const WISH_SHORTCUTS = ["O quanto antes", "Esta semana", "Sem pressa"] as const;

const BY_SERVICE: Record<ServiceKind, string> = {
  beauty: "Ex.: penteado e maquiagem para um casamento, duas pessoas",
  pet: "Ex.: banho e tosa para um poodle de 6 kg, pelo comprido",
  auto: "Ex.: polimento em um Gol 2015 prata, com risco na porta",
  install: "Ex.: instalar um ar-condicionado de 12.000 BTUs no quarto, no térreo",
  project: "Ex.: projeto de uma cozinha de 12 m², casa térrea",
  health: "Ex.: o que você precisa e para quem é",
  other: "Ex.: fotos de um aniversário para 40 pessoas, sábado à tarde",
};

/** Exemplo do campo "O que você precisa?", conforme o ramo */
export function quotePlaceholder(kind: StoreKind, serviceKind?: string | null): string {
  if (kind === "service") return BY_SERVICE[cleanServiceKind(serviceKind) ?? "other"];
  if (kind === "food") return "Ex.: 100 salgados e um bolo de 2 kg para sábado";
  if (kind === "fashion") return "Ex.: 10 camisetas brancas, tamanhos M e G";
  return "Ex.: o produto, a marca ou o modelo e a quantidade";
}

/** Aviso de loja fechada pelo horário (null = aberta, ou sem horário informado) */
export function quoteClosedText(s: { open: boolean; openLabel: string }): string | null {
  if (!closedByHours(s)) return null;
  const when = s.openLabel.startsWith("Abre ") ? ` e a${s.openLabel.slice(1)}` : "";
  return `A loja está fechada agora${when}. Pode enviar: a resposta pode vir só quando ela abrir.`;
}

export const QUOTE_FIELDS = ["text", "wishDate", "name", "phone"] as const;
export type QuoteField = (typeof QUOTE_FIELDS)[number];
export type QuoteErrors = Partial<Record<QuoteField, string>>;
export type QuoteFields = Record<QuoteField, string>;

/** As mesmas regras e frases de quoteInputSchema (quotes.ts), que confere de novo no servidor */
export function quoteErrors(f: QuoteFields): QuoteErrors {
  const errors: QuoteErrors = {};
  const text = f.text.trim();
  if (text.length < QUOTE_TEXT_MIN) errors.text = "Conte o que você precisa.";
  else if (text.length > QUOTE_TEXT_MAX) errors.text = `Resuma em até ${QUOTE_TEXT_MAX} letras.`;
  if (f.name.trim().length < 2) errors.name = "Informe seu nome.";
  let phone = f.phone.replace(/\D/g, "");
  if (phone.startsWith("55") && phone.length > 11) phone = phone.slice(2);
  if (phone.length < 10 || phone.length > 11) errors.phone = "Informe seu WhatsApp com DDD.";
  return errors;
}

export const firstQuoteError = (e: QuoteErrors): QuoteField | null => QUOTE_FIELDS.find((k) => e[k]) ?? null;

export const QUOTE_PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

/** Por que esta foto não serve (null = serve) */
export function quotePhotoProblem(f: { type: string; size: number }): string | null {
  if (f.type === "image/gif") return "GIF não é aceito aqui. Envie a foto em JPG, PNG ou WEBP.";
  if (uploadPlan(f, false).kind !== "error") return null;
  return f.type.startsWith("image/") && uploadPlan({ type: f.type, size: 0 }, false).kind !== "error"
    ? "Foto grande demais. O limite é 25 MB."
    : "Formato não aceito. Envie a foto em JPG, PNG ou WEBP.";
}

export function quoteFormData(storeId: string, idemKey: string, f: QuoteFields, photos: readonly Blob[]): FormData {
  const fd = new FormData();
  fd.set("storeId", storeId);
  fd.set("idemKey", idemKey);
  for (const k of QUOTE_FIELDS) fd.set(k, f[k]);
  for (const p of photos) fd.append("photo", p, "foto");
  return fd;
}
