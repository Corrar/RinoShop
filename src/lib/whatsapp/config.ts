/* ==========================================================================
   WhatsApp da loja (API oficial da Meta, Cadastro Incorporado + coexistência).
   Desligado sem as variáveis da Meta: nada aparece no painel e o webhook some.
   ========================================================================== */

const env = (k: string) => process.env[k]?.trim() ?? "";

/** toda conexão precisa disto: o segredo confere a assinatura dos avisos e o texto valida o webhook */
const webhookReady = () => Boolean(env("WHATSAPP_APP_SECRET") && env("WHATSAPP_VERIFY_TOKEN"));

/** Cadastro Incorporado (a loja conecta sozinha): a Meta só libera para Provedor de Tecnologia */
export const signupEnabled = () => webhookReady() && Boolean(env("WHATSAPP_APP_ID") && env("WHATSAPP_CONFIG_ID"));

export type TestNumber = { token: string; wabaId: string; phoneNumberId: string };

/** Número de teste que a Meta dá ao app (não pede empresa verificada), com a chave no servidor */
function testNumber(): TestNumber | null {
  const t = { token: env("WHATSAPP_TEST_TOKEN"), wabaId: env("WHATSAPP_TEST_WABA_ID"), phoneNumberId: env("WHATSAPP_TEST_PHONE_ID") };
  return webhookReady() && t.token && t.wabaId && t.phoneNumberId ? t : null;
}

export const whatsappEnabled = () => signupEnabled() || testNumber() !== null;

export function graphVersion(): string {
  const v = process.env.WHATSAPP_GRAPH_VERSION?.trim();
  return v && /^v\d+\.\d+$/.test(v) ? v : "v27.0";
}

export const graphBase = () => `https://graph.facebook.com/${graphVersion()}`;

/** janela de atendimento da Meta (24 h desde a última mensagem do cliente), com 10 min de folga */
export const SERVICE_WINDOW_MS = 24 * 3_600_000 - 10 * 60_000;
/** contato sem mensagem há mais que isto é apagado (só guardamos número, nome e horários) */
export const CONTACT_RETENTION_MS = 90 * 24 * 3_600_000;

const storeList = () =>
  env("WHATSAPP_STORES")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** número de teste para esta loja: só as citadas em WHATSAPP_STORES (nunca todas) */
export const testNumberFor = (slug: string): TestNumber | null => (storeList().includes(slug.toLowerCase()) ? testNumber() : null);

/**
 * Loja que vê e usa o WhatsApp. WHATSAPP_STORES = slugs separados por vírgula (fase de teste);
 * vazio = todas as lojas, desde que o Cadastro Incorporado esteja ligado.
 */
export function whatsappOpenFor(slug: string): boolean {
  if (testNumberFor(slug)) return true;
  if (!signupEnabled()) return false;
  const list = storeList();
  return list.length === 0 || list.includes(slug.toLowerCase());
}
