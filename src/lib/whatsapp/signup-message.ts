/* Mensagem que a janela do Cadastro Incorporado da Meta manda para a página (postMessage). */

export type SignupSession = { wabaId: string; phoneNumberId: string };

/** mensagem da janela da Meta: só de *.facebook.com e só do tipo do cadastro do WhatsApp */
export function readSignupMessage(origin: string, data: unknown): { done: SignupSession } | { cancelled: true } | { noNumber: true } | null {
  let host = "";
  try {
    host = new URL(origin).hostname;
  } catch {
    return null;
  }
  if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return null;
  let msg: { type?: string; event?: string; data?: { waba_id?: unknown; phone_number_id?: unknown } };
  try {
    msg = typeof data === "string" ? JSON.parse(data) : (data as typeof msg);
  } catch {
    return null;
  }
  if (!msg || msg.type !== "WA_EMBEDDED_SIGNUP") return null;
  if (msg.event === "CANCEL" || msg.event === "ERROR") return { cancelled: true };
  // FINISH, FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING e variações: vale se vier o número
  if (typeof msg.event === "string" && msg.event.startsWith("FINISH")) {
    const wabaId = msg.data?.waba_id;
    const phoneNumberId = msg.data?.phone_number_id;
    if (typeof wabaId === "string" && typeof phoneNumberId === "string") return { done: { wabaId, phoneNumberId } };
    return { noNumber: true };
  }
  return null;
}
