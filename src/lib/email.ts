import "server-only";

import { getSettings } from "@/lib/settings";

/**
 * E-mail transacional opcional via Resend (RESEND_API_KEY + EMAIL_FROM, ex.:
 * "Vitraa <suporte@vitraa.com.br>"). Sem as variáveis, nada é enviado
 * e quem chamou mostra outra saída (ex.: o admin copia o link e manda no WhatsApp).
 * As respostas vão para o e-mail de suporte das configurações (reply_to), quando houver.
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  if (!emailEnabled()) return false;
  try {
    const support = await getSettings()
      .then((s) => s.supportEmail.trim())
      .catch(() => "");
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text, ...(support ? { reply_to: support } : {}) }),
    });
    if (!r.ok) console.error("[email] falhou", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) {
    console.error("[email] erro", e);
    return false;
  }
}

export { renderEmail as buttonEmail } from "./email-template";
