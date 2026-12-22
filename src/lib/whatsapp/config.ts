/* ==========================================================================
   WhatsApp da loja (API oficial da Meta, Cadastro Incorporado + coexistência).
   Desligado sem as variáveis da Meta: nada aparece no painel e o webhook some.
   ========================================================================== */

export function whatsappEnabled(): boolean {
  return Boolean(
    process.env.WHATSAPP_APP_ID?.trim() &&
      process.env.WHATSAPP_APP_SECRET?.trim() &&
      process.env.WHATSAPP_CONFIG_ID?.trim() &&
      process.env.WHATSAPP_VERIFY_TOKEN?.trim(),
  );
}

export function graphVersion(): string {
  const v = process.env.WHATSAPP_GRAPH_VERSION?.trim();
  return v && /^v\d+\.\d+$/.test(v) ? v : "v27.0";
}

export const graphBase = () => `https://graph.facebook.com/${graphVersion()}`;

/** janela de atendimento da Meta (24 h desde a última mensagem do cliente), com 10 min de folga */
export const SERVICE_WINDOW_MS = 24 * 3_600_000 - 10 * 60_000;
/** contato sem mensagem há mais que isto é apagado (só guardamos número, nome e horários) */
export const CONTACT_RETENTION_MS = 90 * 24 * 3_600_000;

/**
 * Fase de teste (antes da verificação da empresa na Meta, só quem administra o app consegue
 * terminar o cadastro): WHATSAPP_STORES = slugs separados por vírgula. Vazio = todas as lojas.
 */
export function whatsappOpenFor(slug: string): boolean {
  if (!whatsappEnabled()) return false;
  const list = (process.env.WHATSAPP_STORES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.length === 0 || list.includes(slug.toLowerCase());
}
