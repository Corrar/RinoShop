import { siteUrl } from "@/lib/site";

/*
 * Modelo único dos e-mails da Vitraa. HTML de e-mail: tabelas e estilos inline, porque
 * Gmail e Outlook ignoram quase todo CSS moderno. Cores da marca (osso, tinta, vermelho);
 * o botão usa o vermelho escurecido da interface (#C8371F), que passa no contraste AA com
 * texto branco. Títulos em Unbounded onde o app de e-mail carrega fontes (Apple Mail, iOS)
 * e Arial Black nos demais.
 */

const C = {
  bone: "#F4F4F2",
  ink: "#121211",
  text: "#2C2B29",
  muted: "#646260",
  line: "#E6E5E1",
  red: "#EB3B25",
  coral: "#C8371F",
  white: "#FFFFFF",
};
const SANS = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DISPLAY = "Unbounded,'Arial Black','Helvetica Neue',Arial,sans-serif";
export const INSTAGRAM = "vitraa.app";

export type EmailContent = {
  title: string;
  intro: string;
  button: string;
  url: string;
  outro: string;
  /** palavra curta acima do título (ex.: "Sua conta") */
  eyebrow?: string;
  /** texto que aparece ao lado do assunto na caixa de entrada */
  preheader?: string;
  /** e-mail de suporte para o rodapé */
  support?: string;
  /** lista curta entre o texto e o botão (itens do pedido, passos que faltam). "\n" no texto quebra a linha */
  list?: { title?: string; items: readonly { text: string; url?: string }[] };
  /** link pequeno no rodapé (ex.: não receber mais) */
  footerLink?: { text: string; url: string };
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const host = (u: string) => u.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

/** E-mail com um botão, no visual da Vitraa. Devolve as versões HTML e texto. */
export function renderEmail(opts: EmailContent): { html: string; text: string } {
  const base = siteUrl();
  const site = host(base);
  const pre = opts.preheader ?? opts.intro;
  const support = opts.support?.trim();
  const list = opts.list?.items.length ? opts.list : null;
  const footerLink = opts.footerLink;
  // espaçadores invisíveis: o app de e-mail não puxa o começo do corpo para a prévia
  const filler = "&#8199;&#847; ".repeat(60);

  const html = `<!doctype html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(opts.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Unbounded:wght@900&display=swap" rel="stylesheet">
<style>
body{margin:0;padding:0;background:${C.bone};-webkit-text-size-adjust:100%}
a{color:${C.coral}}
@media (max-width:520px){.card{padding:32px 24px !important}.h1{font-size:25px !important}.btn a{display:block !important;text-align:center !important}}
</style>
</head>
<body style="margin:0;padding:0;background:${C.bone}">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${esc(pre)} ${filler}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.bone}">
<tr><td align="center" style="padding:36px 16px 44px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">

<tr><td style="padding:0 4px 20px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="vertical-align:middle"><img src="${base}/brand/email-avatar.png" width="44" height="44" alt="Vitraa" style="display:block;width:44px;height:44px;border:0;border-radius:50%;background:${C.red}"></td>
<td style="vertical-align:middle;padding-left:12px;font-family:${SANS}">
<div style="font-size:15px;line-height:20px;font-weight:700;color:${C.ink};letter-spacing:-0.01em">Vitraa</div>
<div style="font-size:13px;line-height:18px;color:${C.muted}"><a href="${base}" style="color:${C.muted};text-decoration:none">${esc(site)}</a></div>
</td>
</tr></table>
</td></tr>

<tr><td class="card" style="background:${C.white};border-radius:24px;padding:44px 40px">
${opts.eyebrow ? `<p style="margin:0 0 16px;font-family:${SANS};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.coral}">${esc(opts.eyebrow)}</p>` : ""}
<h1 class="h1" style="margin:0;font-family:${DISPLAY};font-size:28px;line-height:1.12;font-weight:900;letter-spacing:-0.035em;color:${C.ink}">${esc(opts.title)}</h1>
<p style="margin:18px 0 0;font-family:${SANS};font-size:16px;line-height:26px;color:${C.text}">${esc(opts.intro)}</p>
${list ? `${list.title ? `<p style="margin:24px 0 0;font-family:${SANS};font-size:15px;line-height:22px;font-weight:700;color:${C.ink}">${esc(list.title)}</p>` : ""}
<ul style="margin:${list.title ? 8 : 18}px 0 0;padding:0 0 0 20px;font-family:${SANS};font-size:16px;line-height:24px;color:${C.text}">
${list.items.map((i) => `<li style="margin:0 0 6px">${i.url ? `<a href="${esc(i.url)}" style="color:${C.coral};font-weight:600">${esc(i.text)}</a>` : esc(i.text).replace(/\n/g, "<br>")}</li>`).join("\n")}
</ul>` : ""}
<table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0" style="margin-top:30px"><tr>
<td style="border-radius:999px;background:${C.coral}"><a href="${esc(opts.url)}" style="display:inline-block;padding:16px 30px;font-family:${SANS};font-size:16px;line-height:20px;font-weight:600;color:${C.white};text-decoration:none;border-radius:999px">${esc(opts.button)}&nbsp;&nbsp;&rarr;</a></td>
</tr></table>
<p style="margin:30px 0 0;padding-top:22px;border-top:1px solid ${C.line};font-family:${SANS};font-size:14px;line-height:22px;color:${C.muted}">${esc(opts.outro)}</p>
<p style="margin:14px 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${C.muted}">Se o botão não abrir, copie este endereço no navegador:<br><a href="${esc(opts.url)}" style="color:${C.muted};word-break:break-all">${esc(opts.url)}</a></p>
</td></tr>

<tr><td style="padding:32px 4px 0;font-family:${SANS}">
<img src="${base}/brand/vitraa-logo-vermelho.png" width="76" height="19" alt="vitraa" style="display:block;width:76px;height:19px;border:0;font-size:16px;font-weight:700;color:${C.red}">
<p style="margin:14px 0 0;font-size:13px;line-height:20px;color:${C.muted}">O comércio da Região. Num só lugar.</p>
${support ? `<p style="margin:10px 0 0;font-size:13px;line-height:20px;color:${C.muted}">Dúvidas? Responda este e-mail ou escreva para <a href="mailto:${esc(support)}" style="color:${C.coral};text-decoration:none;font-weight:600">${esc(support)}</a>.</p>` : ""}
<p style="margin:10px 0 0;font-size:13px;line-height:20px;color:${C.muted}"><a href="${base}" style="color:${C.ink};text-decoration:none;font-weight:600">${esc(site)}</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://instagram.com/${INSTAGRAM}" style="color:${C.ink};text-decoration:none;font-weight:600">@${INSTAGRAM}</a></p>
${footerLink ? `<p style="margin:14px 0 0;font-size:13px;line-height:20px"><a href="${esc(footerLink.url)}" style="color:${C.muted};text-decoration:underline">${esc(footerLink.text)}</a></p>` : ""}
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    opts.title,
    "",
    opts.intro,
    "",
    ...(list ? [...(list.title ? [list.title] : []), ...list.items.map((i) => `- ${i.text.replace(/\n/g, "\n  ")}${i.url ? `: ${i.url}` : ""}`), ""] : []),
    `${opts.button}: ${opts.url}`,
    "",
    opts.outro,
    "",
    "—",
    "Vitraa · O comércio da Região. Num só lugar.",
    ...(support ? [`Dúvidas? Responda este e-mail ou escreva para ${support}.`] : []),
    `${site} · @${INSTAGRAM}`,
    ...(footerLink ? ["", `${footerLink.text}: ${footerLink.url}`] : []),
  ].join("\n");

  return { html, text };
}
