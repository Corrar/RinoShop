import "server-only";

import { getSettings } from "@/lib/settings";

/**
 * E-mail transacional opcional via Resend (RESEND_API_KEY + EMAIL_FROM, ex.:
 * "Vitraa <suporte@vitraa.com.br>"). Sem as variáveis, nada é enviado
 * e quem chamou mostra outra saída (ex.: o admin copia o link e manda no WhatsApp).
 * As respostas vão para o e-mail de suporte das configurações (reply_to), quando houver.
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** o provedor que não responde não pode prender quem chamou (cron, pedido) */
const SEND_TIMEOUT_MS = 10_000;

/**
 * `idempotencyKey` (até 256 letras): com a mesma chave, o Resend não manda de novo por 24 h. Para quem tenta
 * outra vez quando a resposta é false: no tempo esgotado, o e-mail pode ter saído mesmo assim.
 */
export async function sendEmail(to: string, subject: string, html: string, text: string, idempotencyKey?: string): Promise<boolean> {
  if (!emailEnabled()) return false;
  try {
    const support = await getSettings()
      .then((s) => s.supportEmail.trim())
      .catch(() => "");
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text, ...(support ? { reply_to: support } : {}) }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (r.ok) return true;
    const detail = (await r.text()).slice(0, 300);
    // a chave já foi usada com outro texto (ex.: a loja mudou de nome entre as tentativas): o aviso já saiu
    if (idempotencyKey && r.status === 409 && detail.includes("invalid_idempotent_request")) return true;
    console.error("[email] falhou", r.status, detail);
    return false;
  } catch (e) {
    console.error("[email] erro", e);
    return false;
  }
}

export { renderEmail as buttonEmail } from "./email-template";
