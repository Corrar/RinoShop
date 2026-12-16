import { edgeColor, edgeTransparent, type CropKind, type FrameHint, type Size } from "@/lib/image-crop";
import { matteFor } from "./messages";

/** o navegador espera a dica da IA no máximo isto; depois segue com o plano B */
export const FRAME_WAIT_MS = 12_000;
const AI_SIDE = 1024;
/** abaixo do limite da rota (2 MB em base64), com folga */
const MAX_DATA_URL = 1_400_000;

/** edge: cor lisa das bordas (ou nada); clear: bordas transparentes */
export type Analysis = { el: HTMLImageElement; img: Size; hint: FrameHint | null; edge: string | null; clear: boolean };

/**
 * Abre a imagem escolhida, mede a cor das bordas e pede à IA a dica de enquadramento.
 * Nunca falha por causa da IA (rede, limite, demora): devolve `hint: null`. Só falha se a
 * própria imagem não abrir.
 */
export async function analyzeImage(src: string, sourceType: string, kind: CropKind, signal: AbortSignal): Promise<Analysis> {
  const el = await loadImage(src);
  const img = { w: el.naturalWidth, h: el.naturalHeight };
  const { edge, clear, matte } = measureEdge(el, img);
  // logo transparente vai à IA sobre uma cor que contrasta (o vazio pode ser lido como preto)
  const hint = await askHint(el, img, sourceType, kind, signal, clear ? matte : null).catch(() => null);
  return { el, img, hint, edge, clear };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const el = new Image();
    el.decoding = "async";
    el.onload = () => (el.naturalWidth && el.naturalHeight ? ok(el) : fail(new Error("imagem vazia")));
    el.onerror = () => fail(new Error("imagem não abriu"));
    el.src = src;
  });
}

function measureEdge(el: HTMLImageElement, img: Size): { edge: string | null; clear: boolean; matte: string } {
  const none = { edge: null, clear: false, matte: "#ffffff" };
  const k = Math.min(1, 96 / Math.max(img.w, img.h));
  const w = Math.max(1, Math.round(img.w * k));
  const h = Math.max(1, Math.round(img.h * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return none;
  ctx.drawImage(el, 0, 0, w, h);
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    return { edge: edgeColor(data, w, h), clear: edgeTransparent(data, w, h), matte: matteFor(data) };
  } catch {
    return none;
  }
}

/**
 * Imagem reduzida para a IA: PNG quando o original não é foto (e coube), senão JPEG. Com `matte`,
 * o vazio transparente é pintado dessa cor antes.
 */
function toDataUrl(el: HTMLImageElement, img: Size, sourceType: string, matte: string | null): string | null {
  const k = Math.min(1, AI_SIDE / Math.max(img.w, img.h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.w * k));
  c.height = Math.max(1, Math.round(img.h * k));
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  if (matte) {
    ctx.fillStyle = matte;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.drawImage(el, 0, 0, c.width, c.height);
  if (sourceType !== "image/jpeg") {
    const png = c.toDataURL("image/png");
    if (png.length <= MAX_DATA_URL) return png;
  }
  // JPEG não tem transparência: fundo branco no lugar do vazio
  const flat = document.createElement("canvas");
  flat.width = c.width;
  flat.height = c.height;
  const f = flat.getContext("2d");
  if (!f) return null;
  f.fillStyle = "#ffffff";
  f.fillRect(0, 0, c.width, c.height);
  f.drawImage(c, 0, 0);
  const jpeg = flat.toDataURL("image/jpeg", 0.85);
  return jpeg.length <= MAX_DATA_URL ? jpeg : null;
}

async function askHint(
  el: HTMLImageElement,
  img: Size,
  sourceType: string,
  kind: CropKind,
  signal: AbortSignal,
  matte: string | null,
): Promise<FrameHint | null> {
  const image = toDataUrl(el, img, sourceType, matte);
  if (!image) return null;
  // tempo-limite próprio, somado ao cancelamento de quem chamou (fechar a janela)
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, FRAME_WAIT_MS);
  signal.addEventListener("abort", stop, { once: true });
  try {
    const res = await fetch("/api/image-frame", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, image }),
      signal: ctl.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { hint?: FrameHint | null };
    return json.hint ?? null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
