/**
 * Ícones do Vitraa Entrega: moto branca com a etiqueta da marca no lugar do baú, em fundo escuro. O app do
 * cliente é a etiqueta branca no vermelho: os dois lado a lado na tela inicial não se confundem.
 *
 *   node scripts/gen-motoboy-icons.mjs   →  public/icons/motoboy/*.png + src/app/motoboy/{icon,apple-icon}.png
 */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const src = readFileSync(new URL("../src/components/brand/wordmark-path.ts", import.meta.url), "utf8");
const TAG = src.match(/WORDMARK_TAG_PATH =\s*"([^"]+)"/)[1];
const DARK = "#1C1B19";
const RED = "#EB3B25";

// desenhada em 512; `scale` encolhe em volta do centro (o maskable só garante o círculo do meio, de 80%)
const art = (scale) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -262)">
    <g transform="translate(152 198) rotate(30) scale(4.1) translate(-96.4 -17.8)"><path d="${TAG}" fill="${RED}" fill-rule="evenodd"/></g>
    <g fill="none" stroke="#fff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="146" cy="374" r="35"/>
      <circle cx="392" cy="374" r="35"/>
      <path d="M302 148h38l52 226"/>
    </g>
    <path fill="#fff" d="M84 344c2-46 34-76 80-76h98c13 0 21 10 18 22l-9 34h42c7 0 12-4 14-11l20-78h22l20 88c-8 18-24 27-46 27H206c-4-34-28-56-60-56-22 0-40 11-50 30z"/>
  </g>`;
const svg = (scale, radius = 0) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="${DARK}"/>${art(scale)}</svg>`);
const save = (buffer, size, to) => sharp(buffer, { density: 288 }).resize(size, size).png({ compressionLevel: 9 }).toFile(fileURLToPath(new URL(`../${to}`, import.meta.url)));

mkdirSync(new URL("../public/icons/motoboy/", import.meta.url), { recursive: true });
await save(svg(0.98, 112), 192, "public/icons/motoboy/icon-192.png");
await save(svg(0.98, 112), 512, "public/icons/motoboy/icon-512.png");
await save(svg(0.78), 512, "public/icons/motoboy/icon-maskable-512.png");
// o iPhone corta os cantos sozinho
await save(svg(0.92), 180, "src/app/motoboy/apple-icon.png");
await save(svg(0.98, 112), 96, "src/app/motoboy/icon.png");
