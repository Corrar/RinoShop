import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { cutText } from "@/lib/cut-text";
import { emojiAssetKey } from "@/lib/emoji-assets";
import { isOwnImage } from "@/lib/images";
import { siteUrl } from "@/lib/site";
import { oneLine } from "@/lib/multiline";

/* ==========================================================================
   Imagens de compartilhamento (prévia do link no WhatsApp, Instagram, etc.)
   Geradas com next/og: Inter da própria pasta, emojis 3D convertidos para PNG
   (o renderizador não lê WebP) e a marca do Vitraa.
   ========================================================================== */

export const OG_SIZE = { width: 1200, height: 630 };
export const RED = "#EB3B25"; // Vermelho Vitraa
export const INK = "#1A1A1A";

/** Lê um arquivo do projeto; na Vercel, se não veio junto da função, busca no site */
async function asset(file: string, publicPath?: string): Promise<Buffer | null> {
  try {
    return await readFile(file);
  } catch {
    if (!publicPath) return null;
    try {
      const res = await fetch(`${siteUrl()}${publicPath}`, { signal: AbortSignal.timeout(3000) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    } catch {
      return null;
    }
  }
}

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 400 | 600 | 800; style: "normal" }[]> | null = null;
function fonts() {
  fontsPromise ??= Promise.all(
    ([400, 600, 800] as const).map(async (weight) => ({
      name: "Inter",
      data: (await readFile(join(process.cwd(), "src", "assets", "og", `inter-${weight}.woff`))) as Buffer,
      weight,
      style: "normal" as const,
    })),
  );
  return fontsPromise;
}

const pngCache = new Map<string, Promise<string | null>>();

async function toPngDataUri(buf: Buffer | null, size?: { width: number; height: number; fit?: "cover" | "contain" }) {
  if (!buf) return null;
  try {
    let img = sharp(buf);
    if (size) img = img.resize(size.width, size.height, { fit: size.fit ?? "cover" });
    const png = await img.png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Emoji 3D (Fluent) como PNG; null se não houver ilustração */
export function emojiPng(char: string, px = 240): Promise<string | null> {
  const key = emojiAssetKey(char);
  if (!key) return Promise.resolve(null);
  const id = `${key}@${px}`;
  if (!pngCache.has(id)) {
    pngCache.set(
      id,
      asset(join(process.cwd(), "public", "emoji", `${key}.webp`), `/emoji/${key}.webp`).then((b) => toPngDataUri(b, { width: px, height: px, fit: "contain" })),
    );
  }
  return pngCache.get(id)!;
}

/** Logotipo "vitraa" em PNG (vermelho para fundo claro, branco para fundo vermelho/escuro, cinza para assinatura discreta) */
export function brandLogoPng(color: "vermelho" | "branco" | "cinza"): Promise<string | null> {
  const id = `logo-${color}`;
  if (!pngCache.has(id)) {
    const file = `vitraa-logo-${color === "cinza" ? "vermelho" : color}.png`;
    pngCache.set(
      id,
      asset(join(process.cwd(), "public", "brand", file), `/brand/${file}`)
        // cinza: a mesma forma, para assinar uma peça sem disputar com a cor da loja
        .then((b) => (b && color === "cinza" ? sharp(b).ensureAlpha().linear([0, 0, 0, 1], [174, 174, 178, 0]).png().toBuffer() : b))
        .then((b) => toPngDataUri(b)),
    );
  }
  return pngCache.get(id)!;
}

/** Foto externa (logo/capa da loja, foto do produto), já recortada; null se falhar */
export async function remotePng(url: string | null | undefined, width: number, height: number): Promise<string | null> {
  return toPngDataUri(await remoteImage(url), { width, height });
}

/** Arquivo de uma foto da loja ou do produto, como veio; null se falhar. Só as nossas: o servidor não busca outro endereço */
export async function remoteImage(url: string | null | undefined): Promise<Buffer | null> {
  if (!url) return null;
  try {
    if (!url.startsWith("/") && !isOwnImage(url)) return null;
    const abs = url.startsWith("/") ? `${siteUrl()}${url}` : url;
    const res = await fetch(abs, { signal: AbortSignal.timeout(3500), redirect: "error" });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** Corta texto longo com reticências (o renderizador não faz line-clamp) */
export function clip(text: string, max: number) {
  const t = oneLine(text).replace(/\s+/g, " ");
  return t.length > max ? `${cutText(t, max - 1).trimEnd()}…` : t;
}

export async function ogResponse(node: ReactNode) {
  return new ImageResponse(node as React.ReactElement, {
    ...OG_SIZE,
    fonts: await fonts(),
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" },
  });
}

/** Imagem PNG em qualquer tamanho, com as mesmas fontes (cartaz e imagem de status do kit de divulgação) */
export async function pngResponse(node: ReactNode, size: { width: number; height: number }, headers: Record<string, string>) {
  return new ImageResponse(node as React.ReactElement, { ...size, fonts: await fonts(), headers });
}

/* ------------------------------- peças comuns ------------------------------ */

/** Rodapé com a marca: logotipo + chamada. `logo` vem de brandLogoPng (branco se dark) */
export function BrandBar({ logo, cta = "Peça pelo WhatsApp", dark = false }: { logo: string | null; cta?: string; dark?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} width={176} height={45} alt="vitraa" />
      ) : (
        <span style={{ fontSize: 30, fontWeight: 800, color: dark ? "#FFFFFF" : RED, letterSpacing: -0.5 }}>vitraa</span>
      )}
      <span style={{ width: 6, height: 6, borderRadius: 3, background: dark ? "rgba(255,255,255,.6)" : "#C4C4C4", margin: "0 4px" }} />
      <span style={{ fontSize: 24, color: dark ? "rgba(255,255,255,.9)" : "#6B6B6B" }}>{cta}</span>
    </div>
  );
}

/** Emoji 3D posicionado (some sem quebrar a imagem se faltar a arte) */
export function Art({ src, size, style }: { src: string | null; size: number; style?: React.CSSProperties }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={size} height={size} alt="" style={{ position: "absolute", ...style }} />;
}
