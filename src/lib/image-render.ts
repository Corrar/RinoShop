import { MAX_UPLOAD_BYTES, SHRINK_SIDE } from "@/lib/upload-limits";
import { CROP_PRESETS, cropRect, drawPlan, fallbackType, frameOf, outputSize, type CropKind, type CropState, type Fill, type Size } from "@/lib/image-crop";

/**
 * Desenha o arquivo final de logo, capa ou banner: completa o fundo (cor, a própria foto desfocada
 * ou nada) e põe a foto no enquadramento escolhido. Usado pela prévia e pela janela de ajuste,
 * para o que o lojista vê ser o que sobe.
 */
export async function renderFramed(
  el: HTMLImageElement,
  img: Size,
  kind: CropKind,
  state: CropState,
  fill: Fill,
  sourceType: string,
): Promise<Blob> {
  const frame = frameOf(kind);
  const out = outputSize(cropRect(img, frame, state), CROP_PRESETS[kind].out);
  const canvas = document.createElement("canvas");
  canvas.width = out.w;
  canvas.height = out.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("sem canvas");
  ctx.imageSmoothingQuality = "high";

  const plan = drawPlan(img, frame, state, out);
  const covers = plan.dx <= 0.5 && plan.dy <= 0.5 && plan.dw >= out.w - 0.5 && plan.dh >= out.h - 0.5;
  if (!covers && fill.kind === "color") {
    ctx.fillStyle = fill.color;
    ctx.fillRect(0, 0, out.w, out.h);
  } else if (!covers && fill.kind === "blur") {
    paintBlur(ctx, el, img, out);
  }
  ctx.drawImage(el, plan.sx, plan.sy, plan.sw, plan.sh, plan.dx, plan.dy, plan.dw, plan.dh);

  const encode = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.9));
  let blob = await encode("image/webp");
  // navegador sem WebP (Safari) devolve PNG calado: foto vira JPEG; borda transparente fica PNG
  const transparent = !covers && fill.kind === "none";
  if (!blob || blob.type !== "image/webp") blob = (await encode(transparent ? "image/png" : fallbackType(sourceType))) ?? blob;
  if (!blob) throw new Error("sem imagem");
  return blob;
}

/** largura da miniatura que vira o fundo desfocado (poucos pixels, ampliados de volta) */
const BLUR_W = 24;

/**
 * Desenha a foto cobrindo uma miniatura de poucos pixels; ampliada, ela vira o fundo desfocado.
 * A janela de ajuste mostra esta mesma miniatura, para o fundo de lá ser o do arquivo.
 */
export function paintBlurThumb(tiny: HTMLCanvasElement, el: HTMLImageElement, img: Size, aspect: number) {
  tiny.width = BLUR_W;
  tiny.height = Math.max(1, Math.round(BLUR_W / aspect));
  const t = tiny.getContext("2d");
  if (!t) return;
  const k = Math.max(tiny.width / img.w, tiny.height / img.h);
  t.drawImage(el, (tiny.width - img.w * k) / 2, (tiny.height - img.h * k) / 2, img.w * k, img.h * k);
}

/** escurecimento leve sobre o fundo desfocado */
export const BLUR_SHADE = "rgba(0,0,0,.12)";

/**
 * Fundo desfocado: a foto cobrindo tudo, reduzida a poucos pixels e ampliada de volta (funciona
 * em todo navegador, inclusive onde o canvas não tem filtro de desfoque), com leve escurecimento.
 */
function paintBlur(ctx: CanvasRenderingContext2D, el: HTMLImageElement, img: Size, out: Size) {
  const tiny = document.createElement("canvas");
  paintBlurThumb(tiny, el, img, out.w / out.h);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tiny, 0, 0, out.w, out.h);
  ctx.fillStyle = BLUR_SHADE;
  ctx.fillRect(0, 0, out.w, out.h);
  ctx.restore();
}

/**
 * Reduz uma foto grande (sem recorte) para no máximo SHRINK_SIDE px antes de subir, para caber
 * no limite do envio. WebP mantém a transparência; sem WebP (Safari), foto vira JPEG e PNG fica PNG.
 */
export async function shrinkForUpload(file: Blob, maxBytes = MAX_UPLOAD_BYTES): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const s = Math.min(1, SHRINK_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * s);
    canvas.height = Math.round(bmp.height * s);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("sem canvas");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const encode = (type: string, q: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, q));
    for (const q of [0.88, 0.75, 0.6]) {
      let blob = await encode("image/webp", q);
      if (!blob || blob.type !== "image/webp") blob = await encode(fallbackType(file.type), q);
      if (blob && blob.size <= maxBytes) return blob;
    }
    throw new Error("pesada demais");
  } finally {
    bmp.close();
  }
}
