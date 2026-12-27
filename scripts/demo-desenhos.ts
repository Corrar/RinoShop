/** Desenhos da demonstração: rostos simples de gente que não existe e papéis com "EXEMPLO" atravessado. Nada é foto. */
import sharp from "sharp";

export type Face = {
  back: string; skin: string; hair: string; shirt: string;
  style: "curto" | "topete" | "cacheado" | "ondulado" | "raspado" | "bone";
  beard?: "cheia" | "bigode" | "rala"; glasses?: boolean;
};

const SIZE = 640;
const jpeg = (svg: string) => sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
const sheet = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** o mesmo tom, mais escuro: sombra do pescoço, orelha e nariz */
const darker = (hex: string, by = 0.82) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * by).toString(16).padStart(2, "0")).join("")}`;

const HAIR: Record<Face["style"], (c: string) => string> = {
  curto: (c) => `<path d="M196 286c-10-96 40-160 124-160s134 64 124 160c-10-40-24-66-40-80-50 14-120 14-168 0-16 14-30 40-40 80z" fill="${c}"/>`,
  topete: (c) => `<path d="M196 284c-14-70 2-126 48-152 20-30 104-42 150-4 48 20 64 90 50 156-8-34-18-54-30-68-20-22-60-20-92-32-34 14-70 14-92 34-14 14-26 34-34 66z" fill="${c}"/>`,
  cacheado: (c) => `<g fill="${c}">${[[214, 236, 34], [212, 190, 38], [244, 152, 42], [290, 128, 42], [340, 126, 42], [388, 146, 42], [424, 184, 40], [428, 232, 34], [320, 164, 60]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join("")}</g>`,
  ondulado: (c) => `<path d="M190 330c-26-110 20-208 130-208s156 98 130 208c-2 20-24 18-26-2-4-54-18-88-40-114-36 22-96 30-150 14-14 26-20 58-20 100-2 20-20 22-24 2z" fill="${c}"/>`,
  raspado: (c) => `<path d="M202 262c-2-84 44-130 118-130s120 46 118 130c-14-44-40-72-118-72s-104 28-118 72z" fill="${c}" opacity=".75"/>`,
  bone: (c) => `<path d="M200 300c-6-30-6-50-2-70h244c4 20 4 40-2 70l-14-46H214z" fill="${c}"/>`,
};
const CAP = `<path d="M196 232c0-74 50-116 124-116s124 42 124 116c-80-20-168-20-248 0z" fill="#33415c"/><path d="M190 236c80-28 180-28 264 2 26 10 30 28 6 28-90-22-180-22-264-6-18 0-20-16-6-24z" fill="#26324a"/>`;
const BEARD: Record<NonNullable<Face["beard"]>, (c: string) => string> = {
  cheia: (c) => `<path d="M204 306c10 28 22 40 40 42 20-22 130-22 152 0 18-2 30-14 40-42 0 96-46 150-116 150s-116-54-116-150z" fill="${c}"/>`,
  rala: (c) => `<path d="M208 326c14 26 26 34 44 34 24-16 112-16 136 0 18 0 30-8 44-34-8 78-50 122-112 122s-104-44-112-122z" fill="${c}" opacity=".32"/>`,
  bigode: (c) => `<path d="M270 352c18-18 38-18 50-8 12-10 32-10 50 8-18 8-36 8-50 2-14 6-32 6-50-2z" fill="${c}"/>`,
};

function person(f: Face): string {
  const shade = darker(f.skin);
  const mouthOnBeard = f.beard === "cheia" ? `<ellipse cx="320" cy="376" rx="52" ry="24" fill="${f.skin}"/>` : "";
  return `
    <path d="M92 660c0-120 74-178 228-178s228 58 228 178z" fill="${f.shirt}"/>
    <path d="M262 484c14 40 102 40 116 0l22 8c-20 66-140 66-160 0z" fill="${darker(f.shirt)}"/>
    <path d="M268 400h104v92c-20 34-84 34-104 0z" fill="${shade}"/>
    <ellipse cx="200" cy="304" rx="22" ry="32" fill="${shade}"/><ellipse cx="440" cy="304" rx="22" ry="32" fill="${shade}"/>
    <path d="M204 262c0-78 46-122 116-122s116 44 116 122v56c0 78-48 134-116 134s-116-56-116-134z" fill="${f.skin}"/>
    ${f.beard ? BEARD[f.beard](f.hair) : ""}${mouthOnBeard}
    ${HAIR[f.style](f.hair)}${f.style === "bone" ? CAP : ""}
    <g stroke="${darker(f.hair, 0.9)}" stroke-width="9" stroke-linecap="round" fill="none"><path d="M246 270c14-10 32-10 46-2"/><path d="M348 268c14-8 32-8 46 2"/></g>
    <g fill="#fff"><ellipse cx="270" cy="300" rx="17" ry="13"/><ellipse cx="370" cy="300" rx="17" ry="13"/></g>
    <g fill="#2b211d"><circle cx="271" cy="300" r="9.5"/><circle cx="369" cy="300" r="9.5"/></g>
    <g fill="#fff"><circle cx="274" cy="297" r="3"/><circle cx="372" cy="297" r="3"/></g>
    <path d="M320 306c-4 18-14 28-8 34 6 4 14 4 20 0" stroke="${shade}" stroke-width="8" stroke-linecap="round" fill="none"/>
    <path d="M280 372c22 24 58 24 80 0-22 6-58 6-80 0z" fill="#fff" stroke="#8d3f35" stroke-width="6" stroke-linejoin="round"/>
    ${f.glasses ? `<g fill="none" stroke="#2f3542" stroke-width="7"><rect x="236" y="276" width="70" height="50" rx="18"/><rect x="334" y="276" width="70" height="50" rx="18"/><path d="M306 296c8-8 20-8 28 0M236 292l-30-6M404 292l30-6"/></g>` : ""}`;
}

export const portrait = (f: Face) => jpeg(sheet(SIZE, SIZE, `<rect width="640" height="640" fill="${f.back}"/><circle cx="320" cy="310" r="270" fill="#fff" opacity=".16"/>${person(f)}`));

const stamp = (x: number, y: number, size: number, turn = -18) =>
  `<text x="${x}" y="${y}" transform="rotate(${turn} ${x} ${y})" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="${size}" letter-spacing="6" fill="#c62828" opacity=".78">EXEMPLO</text>`;
const bars = (x: number, y: number, widths: number[], step = 46) => widths.map((w, i) => `<rect x="${x}" y="${y + i * step}" width="${w}" height="16" rx="8" fill="#9aa5a0" opacity=".65"/>`).join("");

/** um papel qualquer, com o nome do que ele representa e EXEMPLO por cima. Não imita documento nenhum de verdade */
export const paper = (title: string, tone: string, f?: Face) =>
  jpeg(
    sheet(1000, 640, `
      <rect width="1000" height="640" fill="#d9dcd7"/><rect x="40" y="40" width="920" height="560" rx="28" fill="#fbfaf5"/>
      <rect x="40" y="40" width="920" height="92" rx="28" fill="${tone}"/><rect x="40" y="100" width="920" height="32" fill="${tone}"/>
      <text x="80" y="102" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="36" fill="#fff">${title}</text>
      ${f ? `<svg x="80" y="170" width="260" height="320" viewBox="60 60 520 640"><rect width="640" height="700" fill="${f.back}"/>${person(f)}</svg>${bars(380, 190, [480, 360, 420, 300, 440, 260, 380])}` : bars(80, 190, [780, 640, 720, 560, 760, 480, 620])}
      ${stamp(500, 400, 128)}`),
  );

/** a pessoa segurando um papel ao lado do rosto */
export const selfie = (f: Face) =>
  jpeg(
    sheet(SIZE, SIZE, `<rect width="640" height="640" fill="${darker(f.back, 0.92)}"/>${person(f)}
      <g transform="rotate(-6 470 520)"><rect x="350" y="440" width="250" height="156" rx="12" fill="#fbfaf5" stroke="#c9c9bd" stroke-width="3"/><rect x="350" y="440" width="250" height="30" rx="12" fill="#5b8c6e"/>${bars(372, 490, [170, 130, 200], 28)}${stamp(475, 540, 40, -12)}</g>
      <g fill="${f.skin}"><rect x="334" y="520" width="58" height="26" rx="13"/><rect x="330" y="548" width="60" height="26" rx="13"/><rect x="336" y="576" width="54" height="24" rx="12"/></g>`),
  );
