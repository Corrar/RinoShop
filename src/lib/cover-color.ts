import "server-only";
import { cache } from "react";
import { after } from "next/server";
import sharp from "sharp";
import { promoBg } from "@/components/site/promo-banner";
import { db } from "./db";
import { isOwnImage } from "./images";
import { storeIsVisible } from "./queries/public";
import { readUpload } from "./storage";
import { THEME_BAR } from "./theme";
import { MAX_UPLOAD_BYTES } from "./upload-limits";

/*
 * Cor da barra do sistema na página da loja: a média da faixa de cima da capa, como ela aparece no
 * celular (store-header.tsx), para o topo parecer contínuo.
 *
 * No servidor, e não por canvas no navegador, porque a cor já sai no HTML (sem piscar), a foto não
 * é baixada de novo e não depende de CORS: o <img> da capa não pede CORS, e a cópia guardada pelo
 * navegador não poderia ser lida pelo canvas. A conta é feita uma vez por foto (o nome do arquivo
 * é único) e fica no banco; se demorar, a página sai com a cor da marca e a próxima usa a guardada.
 * No banco, e não no cache do Next: lá, qualquer revalidatePath da loja jogaria a cor fora.
 */

type Rgb = [number, number, number];
type StoreColors = { coverUrl: string | null; logoUrl: string | null; brandColor: string };
type Kind = "capa" | "logo";

/** a capa no celular (411 x ~140), reduzida 4 vezes: basta para uma média */
const VIEW = { width: 103, height: 35 };
/** ~16 px do alto da capa */
const STRIP = 4;
/** sombra da capa (black/35 no alto, some em 80 px): média nos 16 px da faixa */
const SHADE = 0.35 * (1 - 8 / 80);

const clamp = (n: number) => Math.min(255, Math.max(0, n));
const toHex = (c: Rgb) => `#${c.map((n) => Math.round(clamp(n)).toString(16).padStart(2, "0")).join("")}`;
/** `amount` de `a` por cima de `b` */
const mix = (a: Rgb, b: Rgb, amount: number) => a.map((n, i) => n * amount + b[i] * (1 - amount)) as Rgb;

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/** a cor viva da marca que os banners e a capa sem foto usam (promoBg), em RGB */
function brandRgb(brandColor: string): Rgb {
  const css = promoBg(brandColor);
  const hsl = /^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(css);
  return hsl ? hslToRgb(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100) : hexToRgb(css);
}

/** sem conta de foto: a cor da marca; com logo no lugar da capa, o fundo claro que o cabeçalho pinta */
export function plainBarColor(s: StoreColors): string {
  const brand = brandRgb(s.brandColor);
  return toHex(!s.coverUrl && s.logoUrl ? mix(brand, [255, 255, 255], 0.3) : brand);
}

/** a foto como o object-cover a mostra na capa, em RGBA */
const viewOf = (bytes: Uint8Array) =>
  sharp(bytes, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ ...VIEW, fit: "cover" })
    .toColourspace("srgb")
    .ensureAlpha()
    .timeout({ seconds: 3 })
    .raw()
    .toBuffer();

/** média das linhas (peso por linha) entre duas colunas; `alpha` é quanto da média é foto de verdade */
function average(px: Buffer, weight: (y: number) => number, x0 = 0, x1 = VIEW.width): { rgb: Rgb; alpha: number } {
  const sum: Rgb = [0, 0, 0];
  let seen = 0;
  for (let y = 0; y < VIEW.height; y++) {
    const w = weight(y);
    if (!w) continue;
    for (let x = x0; x < x1; x++) {
      const i = (y * VIEW.width + x) * 4;
      const a = (px[i + 3] / 255) * w;
      seen += a;
      for (let c = 0; c < 3; c++) sum[c] += px[i + c] * a;
    }
  }
  return { rgb: (seen ? sum.map((n) => n / seen) : sum) as Rgb, alpha: seen / (x1 - x0) };
}

/** capa com foto: a faixa de cima, com a sombra que ela tem por cima */
export async function coverTopColor(bytes: Uint8Array): Promise<string> {
  const { rgb, alpha } = average(await viewOf(bytes), (y) => (y < STRIP ? 1 / STRIP : 0));
  return toHex(mix([0, 0, 0], mix(rgb, hexToRgb(THEME_BAR.light), alpha), SHADE));
}

/**
 * Sem capa: o logo ampliado (1,6x), desfocado (22 px), mais saturado (1,5) e a 80% sobre o fundo
 * claro da marca. O alto da tela cai em 26 px do logo; o desfoque mistura as linhas em volta.
 */
export async function logoTopColor(bytes: Uint8Array, base: string): Promise<string> {
  const top = (VIEW.height / 2) * (1 - 1 / 1.6);
  const side = Math.round((VIEW.width / 2) * (1 - 1 / 1.6));
  const sigma = 22 / 4;
  const gauss = (y: number) => Math.exp(-((y + 0.5 - top) ** 2) / (2 * sigma ** 2)) / (sigma * Math.sqrt(2 * Math.PI));
  const { rgb, alpha } = average(await viewOf(bytes), gauss, side, VIEW.width - side);
  // saturate(1.5) do CSS
  const gray = 0.213 * rgb[0] + 0.715 * rgb[1] + 0.072 * rgb[2];
  const vivid = rgb.map((n) => clamp(gray + (n - gray) * 1.5)) as Rgb;
  return toHex(mix(vivid, hexToRgb(base), 0.8 * Math.min(1, alpha)));
}

/** só arquivo que o próprio app guardou (Upload/disco ou o nosso Blob); outro endereço nunca é buscado */
export async function readOwnImage(url: string): Promise<Uint8Array | null> {
  if (!isOwnImage(url)) return null;
  if (url.startsWith("/")) return (await readUpload(url.slice("/api/uploads/".length)))?.data ?? null;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store", redirect: "error" });
  if (!res.ok || Number(res.headers.get("content-length")) > MAX_UPLOAD_BYTES) return null;
  return new Uint8Array(await res.arrayBuffer());
}

/** a cor guardada desta foto; na primeira vez, faz a conta e guarda. Erro não é guardado */
async function photoColor(key: string): Promise<string> {
  const kept = await db.coverTone.findUnique({ where: { key }, select: { color: true } });
  if (kept) return kept.color;
  const [kind, url, base] = JSON.parse(key) as [Kind, string, string];
  const bytes = await readOwnImage(url);
  if (!bytes) throw new Error("imagem não encontrada");
  const color = kind === "capa" ? await coverTopColor(bytes) : await logoTopColor(bytes, base);
  // não conseguir guardar não muda a cor desta vez (dois servidores juntos: fica a de um deles)
  await db.coverTone.createMany({ data: { key, color }, skipDuplicates: true }).catch(() => {});
  return color;
}

const MAX_KEPT = 500;
const RETRY_MS = 5 * 60_000;
const SLICES = 4;
const sleep = (ms: number) => new Promise<undefined>((ok) => setTimeout(ok, ms));

/**
 * Memória do servidor por cima do banco: uma conta por foto, mesmo com vários acessos juntos.
 * Responde em até `waitMs`; passou disso (ou falhou há pouco), devolve null e a conta segue.
 */
export function rememberSlow(run: (key: string) => Promise<string>) {
  const kept = new Map<string, { value?: string; failedAt?: number; work?: Promise<string | null> }>();
  return async (key: string, waitMs: number, keepAlive: (work: Promise<unknown>) => void = () => {}): Promise<string | null> => {
    let e = kept.get(key);
    if (e?.value) return e.value;
    if (!e || (e.failedAt && Date.now() - e.failedAt > RETRY_MS)) {
      const entry: NonNullable<typeof e> = {};
      entry.work = run(key).then(
        (v) => (entry.value = v),
        () => {
          entry.failedAt = Date.now();
          return null;
        },
      );
      if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value!);
      kept.set(key, (e = entry));
    }
    if (e.failedAt || !e.work) return null;
    // em fatias: o servidor acabando de ligar trava por um instante, e um prazo só venceria antes
    // de a cor guardada ser lida
    let got: string | null | undefined;
    for (let i = 0; i < SLICES && got === undefined; i++) got = await Promise.race([e.work, sleep(waitMs / SLICES)]);
    if (got === undefined) keepAlive(e.work);
    return got ?? null;
  };
}

const lookup = rememberSlow(photoColor);

/** cor da barra para esta loja; espera a conta da foto no máximo `waitMs` */
export async function storeBarColor(s: StoreColors, waitMs = 120): Promise<string> {
  const plain = plainBarColor(s);
  const url = s.coverUrl || s.logoUrl;
  if (!url || !isOwnImage(url)) return plain;
  const key = JSON.stringify([s.coverUrl ? "capa" : "logo", url, s.coverUrl ? "" : plain]);
  // na Vercel, a função só termina depois de guardar a cor
  return (await lookup(key, waitMs, (work) => after(() => work))) ?? plain;
}

/**
 * A cor que vai no <head> (generateViewport). O head segura o começo da página, então a consulta é
 * leve e a mesma nas duas chamadas do acesso (head e página). Loja de teste tem um aviso acima da
 * capa: a barra fica no fundo do app.
 */
export const servedBarColor = cache(async (slug: string): Promise<string | null> => {
  try {
    const [visible, store] = await Promise.all([
      storeIsVisible(slug),
      db.store.findUnique({ where: { slug }, select: { coverUrl: true, logoUrl: true, brandColor: true, isTest: true } }),
    ]);
    return visible && store && !store.isTest ? await storeBarColor(store) : null;
  } catch {
    return null; // cor da barra nunca derruba a página
  }
});
