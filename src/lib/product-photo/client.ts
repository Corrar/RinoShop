import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import type { PhotoRow } from "./rows";

/** Lado do navegador do cadastro por foto: reduz as fotos, pede a leitura e confere as linhas. */

const MAX_SIDE = 1568;
/** igual ao MAX_BODY da rota (deixa folga para o JSON) */
const MAX_TOTAL = 3_990_000;
const TOO_BIG = "Fotos grandes demais. Envie menos fotos por vez.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";

export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s) };
}

/** foto escolhida -> data URL JPEG de até 1568 px */
export async function shrinkPhoto(file: File): Promise<string> {
  const fail = new Error("Não consegui abrir essa foto. Tire de novo ou envie em JPG ou PNG.");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw fail;
  });
  try {
    const { w, h } = fitSize(bmp.width, bmp.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw fail;
    // fundo branco: PNG transparente vira JPEG sem fundo preto
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bmp.close();
  }
}

/** pede a leitura; cancelado vira { error: "" } (a tela não mostra mensagem) */
export async function readPhotos(images: string[], signal: AbortSignal): Promise<{ items: PhotoRow[] } | { error: string }> {
  const body = JSON.stringify({ images });
  if (body.length > MAX_TOTAL) return { error: TOO_BIG };
  try {
    const res = await fetch("/api/product-photo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal,
    });
    const json = (await res.json().catch(() => null)) as { items?: PhotoRow[]; error?: string } | null;
    if (res.ok && Array.isArray(json?.items)) return { items: json.items };
    return { error: json?.error || FAIL };
  } catch {
    return { error: signal.aborted ? "" : FAIL };
  }
}

/** problema que impede salvar a linha, ou null */
export function rowIssue(row: PhotoRow): string | null {
  if (row.name.replace(/\s+/g, " ").trim().length < 2) return "Nome curto";
  if (!row.price.trim()) return "Falta o preço";
  const v = parseMoney(row.price);
  if (!Number.isFinite(v) || v <= 0 || v > MAX_MONEY_CENTS) return "Preço inválido";
  return null;
}
