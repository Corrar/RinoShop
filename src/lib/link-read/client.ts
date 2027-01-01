import { post } from "@/lib/product-photo/client";
import type { LinkFail, LinkPage } from "./types";

/** Lado do navegador de importar pelo link: limpa o que a pessoa colou e pede a página ao servidor. */

const FAIL = "Não consegui abrir agora. Tente de novo, mande prints ou cole o texto.";
/** um pouco mais que o prazo do servidor (handle.ts) */
const WAIT = 60_000;
/** "minhaloja.com.br/cardapio": sem espaço, com ponto e final de letras */
const ADDRESS = /^[\p{L}\d-]{1,63}(?:\.[\p{L}\d-]{1,63}){1,6}(?::\d{1,5})?(?:[/?#]|$)/u;

/** O primeiro endereço do texto colado, já com https; null = não tem endereço */
export function cleanLink(raw: string): string | null {
  const words = raw.slice(0, 5000).split(/[\s<>"“”]+/).map((w) => w.replace(/^[^\p{L}\d]+/u, "").replace(/[.,;:!?)\]}'’*]+$/, ""));
  for (const typed of [...words.filter((w) => /^https?:\/\//i.test(w)), ...words]) {
    const bare = typed.replace(/^https?:\/\//i, "");
    // "oi@loja.com" é e-mail e "12.50" é preço
    if (!ADDRESS.test(bare) || !/\.\p{L}[\p{L}\d-]+$/u.test(bare.split(/[/?#:]/)[0])) continue;
    try {
      const { href } = new URL(typed === bare ? `https://${bare}` : typed);
      if (href.length <= 2000) return href;
    } catch {
      // parecia endereço e não é: tenta a palavra seguinte
    }
  }
  return null;
}

/** Texto colado -> arquivo para readMenu */
export function textFile(text: string): string {
  const bytes = new TextEncoder().encode(text.trim());
  let raw = "";
  // em pedaços: texto comprido não cabe nos argumentos de uma chamada só
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:text/plain;base64,${btoa(raw)}`;
}

/** Abre a página pelo servidor; cancelado = error "" */
export async function openLink(url: string, signal: AbortSignal): Promise<LinkPage | LinkFail> {
  try {
    const { ok, json } = await post<LinkPage & LinkFail>("/api/ler-link", JSON.stringify({ url }), signal, WAIT);
    if (ok && typeof json?.host === "string" && Array.isArray(json.files) && Array.isArray(json.photos)) return json as LinkPage;
    return { error: json?.error || FAIL, code: json?.code ?? "DOWN" };
  } catch {
    return { error: signal.aborted ? "" : FAIL, code: "DOWN" };
  }
}
