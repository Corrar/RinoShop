import { dither, logoInk, scaleInk, type Ink } from "@/lib/printer/logo";

/* Logo da loja no navegador: busca uma vez, converte em preto e branco e guarda em memória */

/** a impressão não espera mais que isto: passou, sai sem logo */
const WAIT_MS = 4000;
/** falhou (sem rede, arquivo ruim): só tenta de novo depois, para não atrasar cada pedido */
const AGAIN_MS = 60_000;

export const within = <T,>(job: Promise<T>, ms: number): Promise<T | null> => Promise.race([job.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

/** Sempre pelo nosso endereço (otimizador): imagem de outro site travaria a leitura do canvas. A largura e a qualidade são as liberadas na config. */
const sources = (url: string) => [`/_next/image?url=${encodeURIComponent(url)}&w=384&q=75`, ...(url.startsWith("/") && !url.startsWith("//") ? [url] : [])];

async function read(src: string): Promise<Ink | null> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(1, 384 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return logoInk(ctx.getImageData(0, 0, w, h).data, w, h);
}

const loaded = new Map<string, { at: number; job: Promise<Ink | null>; ink?: Ink | null }>();

/** Nunca falha: sem a imagem, devolve null e a comanda começa no nome da loja */
export function loadLogo(url: string | null | undefined): Promise<Ink | null> {
  if (!url) return Promise.resolve(null);
  const known = loaded.get(url);
  if (known && (known.ink !== null || Date.now() - known.at < AGAIN_MS)) return known.job;
  const entry: { at: number; job: Promise<Ink | null>; ink?: Ink | null } = { at: Date.now(), job: Promise.resolve(null) };
  entry.job = within(
    (async () => {
      for (const src of sources(url)) {
        try {
          return await read(src);
        } catch {
          /* tenta o próximo caminho */
        }
      }
      return null;
    })(),
    WAIT_MS,
  ).then((ink) => (entry.ink = ink));
  loaded.set(url, entry);
  return entry.job;
}

const drawn = new Map<string, HTMLCanvasElement>();

/** A logo já pontilhada, no tamanho exato em pontos da impressora */
export function logoArt(url: string, w: number, h: number): HTMLCanvasElement | null {
  const ink = loaded.get(url)?.ink;
  if (!ink) return null;
  const key = `${w}x${h}:${url}`;
  const known = drawn.get(key);
  if (known) return known;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const image = ctx.createImageData(w, h);
  dither(scaleInk(ink, w, h)).forEach((dot, i) => image.data.set(dot ? [0, 0, 0, 255] : [255, 255, 255, 255], i * 4));
  ctx.putImageData(image, 0, 0);
  // o papel muda pouco de tamanho: não deixa a prévia acumular medidas
  if (drawn.size > 12) drawn.clear();
  drawn.set(key, canvas);
  return canvas;
}
