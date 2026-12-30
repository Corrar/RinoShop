/* O que a foto do item pede da ficha: a cor da barra do relógio (a do alto da foto, para o topo parecer contínuo) e o encaixe no computador */

/** Parte de cima da foto que aparece com object-cover: começo (y) e altura, em pixels do arquivo */
export function coverStrip(img: { w: number; h: number }, box: { w: number; h: number }, strip: number) {
  const scale = Math.max(box.w / img.w, box.h / img.h);
  return { x: (img.w - box.w / scale) / 2, y: (img.h - box.h / scale) / 2, w: box.w / scale, h: Math.max(1, strip / scale) };
}

/** alto claro (fundo branco de produto): a sombra vira uma faixa suja */
const LIGHT = 205;

/** computador: a foto vai até um pouco mais alta que larga; coluna mais alta que isso, o pé dela se desfaz */
export const TALL =
  "sm:h-[min(100%,120cqw)]! sm:[mask-image:linear-gradient(to_bottom,#000_calc(100%-90px),transparent)]";

/** a foto que está à vista (não a borrada do computador): numa fila delas, a que está no meio da caixa */
export function photoIn(box: HTMLElement | null) {
  const all = [...(box?.querySelectorAll("img") ?? [])].filter((i) => i.clientWidth > 0 && i.alt);
  if (!box || all.length < 2) return all[0];
  const r = box.getBoundingClientRect();
  const mid = r.left + r.width / 2;
  return all.find((i) => {
    const b = i.getBoundingClientRect();
    return b.left <= mid && mid < b.right;
  });
}

/** a fila de fotos avisa que a foto à vista é outra */
export const SHOWN = "rs:foto";

/** Chama `read` agora, quando uma foto dentro da caixa carregar ("load" não sobe pela árvore: ouve na descida) e quando a foto à vista mudar */
export function onPhoto(box: HTMLElement | null, read: () => void) {
  read();
  box?.addEventListener("load", read, true);
  box?.addEventListener(SHOWN, read);
  return () => {
    box?.removeEventListener("load", read, true);
    box?.removeEventListener(SHOWN, read);
  };
}

export type TopTone = { color: string; light: boolean };

const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** média dos pontos com a sombra de cima da foto (preto com `shade` de força); foto clara não leva sombra */
export function topTone(rgba: ArrayLike<number>, shade: number): TopTone {
  const n = rgba.length / 4;
  const rgb = [0, 1, 2].map((c) => {
    let sum = 0;
    for (let i = c; i < rgba.length; i += 4) sum += rgba[i];
    return sum / n;
  });
  const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] >= LIGHT;
  return { color: hex(light ? rgb : rgb.map((v) => v * (1 - shade))), light };
}

/** `t` de `a` por cima de `b` (cores #rrggbb): o alto da arte de quem não tem foto */
export function mixHex(a: string, b: string, t: number): string {
  const read = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const under = read(b);
  return hex(read(a).map((v, i) => v * t + under[i] * (1 - t)));
}

/** No computador a foto preenche a coluna, que é em pé. Foto em pé ou faixa muito larga aparece inteira */
export const fillsColumn = (w: number, h: number) => w / h >= 0.9 && w / h <= 2;

/** Alto da foto já na tela; null = o navegador não deixa ler (foto de outro endereço) */
export function photoTop(img: HTMLImageElement, shade: number): TopTone | null {
  try {
    if (!img.naturalWidth || !img.clientWidth) return null;
    const s = coverStrip({ w: img.naturalWidth, h: img.naturalHeight }, { w: img.clientWidth, h: img.clientHeight }, 16);
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 2;
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.drawImage(img, s.x, s.y, s.w, s.h, 0, 0, 16, 2);
    return topTone(g.getImageData(0, 0, 16, 2).data, shade);
  } catch {
    return null;
  }
}
