import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import type { PhotoReading } from "./agent";
import { nameIndex, withSection } from "./names";
import type { PhotoRow } from "./rows";

/** Lado do navegador do cadastro por foto: reduz as fotos, pede a leitura e confere as linhas. */

const MAX_SIDE = 1568;
/** igual ao MAX_BODY da rota (deixa folga para o JSON) */
const MAX_TOTAL = 3_990_000;
/** cada foto até 2 MB em texto (a rota recusa acima disso) */
const MAX_ONE = 1_990_000;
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
    // foto cheia de detalhe pode passar do limite: baixa a qualidade antes de desistir
    for (const q of [0.85, 0.72, 0.6]) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (url.length <= MAX_ONE) return url;
    }
    throw new Error("Essa foto ficou pesada demais. Tire de novo, um pouco mais de longe.");
  } finally {
    bmp.close();
  }
}

/** pede a leitura; cancelado vira { error: "" } (a tela não mostra mensagem) */
export async function readPhotos(images: string[], signal: AbortSignal): Promise<PhotoReading | { error: string }> {
  const body = JSON.stringify({ images });
  if (body.length > MAX_TOTAL) return { error: TOO_BIG };
  try {
    const res = await fetch("/api/product-photo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal,
    });
    const json = (await res.json().catch(() => null)) as (Partial<PhotoReading> & { error?: string }) | null;
    if (res.ok && Array.isArray(json?.items)) return { items: json.items, unread: Number(json.unread) || 0, cut: Boolean(json.cut) };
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

/** junta uma leitura nova na lista que o lojista já está conferindo (o que ele corrigiu fica) */
export function mergeRows(current: PhotoRow[], incoming: PhotoRow[]): PhotoRow[] {
  const index = nameIndex(current);
  // o número da leitura sai das chaves: a lista pode ter voltado do rascunho
  const batch = 1 + Math.max(0, ...current.map((r) => Number(/^b(\d+)/.exec(r.key)?.[1] ?? 0)));
  const fresh: PhotoRow[] = [];
  for (const r of incoming) {
    const spot = index.place(r);
    // sem a seção de um dos lados, só o preço diferente mostra que é outro: fica na lista para a pessoa conferir
    const another = spot.byNameOnly && r.price !== "" && parseMoney(r.price) !== parseMoney(spot.match!.price);
    if (spot.match && !another) continue;
    fresh.push({ ...r, name: another ? withSection(r.name, r.section) : spot.name, key: `b${batch}${r.key}` });
  }
  return [...current, ...fresh];
}

/** chaves que aparecem mais de uma vez */
export function repeatedKeys(keys: readonly string[]): Set<string> {
  const seen = new Set<string>();
  return new Set(keys.filter((k) => seen.has(k) || !seen.add(k)));
}
