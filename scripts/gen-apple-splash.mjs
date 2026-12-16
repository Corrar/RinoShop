/**
 * Telas de abertura do app instalado no iPhone (apple-touch-startup-image): o iOS não
 * usa a cor do manifesto e, sem elas, mostra uma tela branca ao abrir. Fundo vermelho da
 * marca com o logotipo branco, uma imagem por tamanho de tela.
 *
 *   node scripts/gen-apple-splash.mjs   →  public/splash/*.png + src/lib/apple-splash.ts
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const src = readFileSync(new URL("../src/components/brand/wordmark-path.ts", import.meta.url), "utf8");
const viewBox = src.match(/WORDMARK_VIEWBOX = "([^"]+)"/)[1];
const path = src.match(/WORDMARK_PATH =\s*"([^"]+)"/)[1];
const [, , vw, vh] = viewBox.split(" ").map(Number);

const RED = "#EB3B25";
/** largura, altura (pontos) e densidade de cada iPhone em pé */
const SCREENS = [
  [440, 956, 3], // 16 Pro Max
  [402, 874, 3], // 16 Pro
  [430, 932, 3], // 14 Pro Max, 15 Plus/Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [428, 926, 3], // 12/13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 13, 14, 12/13 Pro
  [375, 812, 3], // X, XS, 11 Pro, 12/13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 6/7/8 Plus
  [375, 667, 2], // SE 2ª/3ª, 6/7/8
];

mkdirSync(new URL("../public/splash/", import.meta.url), { recursive: true });
const list = [];
for (const [w, h, dpr] of SCREENS) {
  const W = w * dpr;
  const H = h * dpr;
  const logoW = Math.round(W * 0.46);
  const logoH = Math.round((logoW * vh) / vw);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="${RED}"/>
  <svg x="${(W - logoW) / 2}" y="${(H - logoH) / 2}" width="${logoW}" height="${logoH}" viewBox="${viewBox}">
    <path d="${path}" fill="#fff"/>
  </svg>
</svg>`;
  const file = `iphone-${W}x${H}.png`;
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile(new URL(`../public/splash/${file}`, import.meta.url).pathname);
  list.push({
    url: `/splash/${file}`,
    media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)`,
  });
}

writeFileSync(
  new URL("../src/lib/apple-splash.ts", import.meta.url),
  `/** Gerado por scripts/gen-apple-splash.mjs: telas de abertura do app no iPhone. Não editar à mão. */
export const APPLE_SPLASH: { url: string; media: string }[] = ${JSON.stringify(list, null, 2)};
`,
);
console.log(`${list.length} telas em public/splash`);
