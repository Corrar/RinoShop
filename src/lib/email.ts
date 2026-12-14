import "server-only";

import { siteUrl } from "@/lib/site";

/**
 * E-mail transacional opcional via Resend (RESEND_API_KEY + EMAIL_FROM, ex.:
 * "Vitraa <nao-responda@seudominio.com.br>"). Sem as variáveis, nada é enviado
 * e quem chamou mostra outra saída (ex.: o admin copia o link e manda no WhatsApp).
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function sendEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  if (!emailEnabled()) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text }),
    });
    if (!r.ok) console.error("[email] falhou", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) {
    console.error("[email] erro", e);
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** E-mail simples com um botão */
export function buttonEmail(opts: { title: string; intro: string; button: string; url: string; outro: string }) {
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#2c2b29">
<div style="max-width:480px;margin:0 auto;padding:32px 20px">
<p style="margin:0 0 24px"><img src="${siteUrl()}/brand/vitraa-logo-vermelho.png" width="94" height="24" alt="vitraa" style="display:block;border:0;font-size:20px;font-weight:700;color:#eb3b25"></p>
<div style="background:#fbfbfa;border-radius:20px;padding:28px">
<h1 style="font-size:20px;margin:0 0 12px;color:#121211">${esc(opts.title)}</h1>
<p style="font-size:15px;line-height:1.55;margin:0 0 24px">${esc(opts.intro)}</p>
<a href="${esc(opts.url)}" style="display:inline-block;background:#c8371f;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(opts.button)}</a>
<p style="font-size:13px;line-height:1.5;color:#807e7a;margin:24px 0 0">${esc(opts.outro)}</p>
</div></div></body></html>`;
  const text = `${opts.title}\n\n${opts.intro}\n\n${opts.button}: ${opts.url}\n\n${opts.outro}`;
  return { html, text };
}
