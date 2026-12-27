/**
 * Logo da loja em preto e branco puro. A térmica só tem ponto preto ou nada: aqui o fundo vira papel,
 * a figura vira tinta e o meio-tom vira pontilhado (difusão de erro). Contas puras, sem canvas.
 */

/** 0 = papel, 1 = tinta */
export type Ink = { w: number; h: number; data: Float32Array };
type Rgb = [number, number, number];

/** cor parecida com a do fundo (0 a 255) */
const NEAR = 30;
/** parte do papel com tinta: foto passa disto e já sai pesada; desenho chapado aguenta mais, e além disso é bloco preto */
const PHOTO_MAX = 0.42;
const SOLID_MAX = 0.66;

const dist = (a: Rgb, b: Rgb) => Math.sqrt(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) / 3);

/** A cor que mais aparece, quando ela sozinha passa de `min` do total */
function mainColor(colors: readonly Rgb[], min: number): Rgb | null {
  if (!colors.length) return null;
  const count = new Map<number, number>();
  for (const [r, g, b] of colors) {
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const top = [...count].sort((a, b) => b[1] - a[1])[0][0];
  const same = colors.filter(([r, g, b]) => (((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)) === top);
  const mean = [0, 1, 2].map((i) => same.reduce((n, c) => n + c[i], 0) / same.length) as Rgb;
  return colors.filter((c) => dist(c, mean) < NEAR).length / colors.length >= min ? mean : null;
}

/** RGBA da imagem → quanta tinta em cada ponto, já recortado em volta da figura. null = não há figura */
export function logoInk(rgba: ArrayLike<number>, w: number, h: number): Ink | null {
  const total = w * h;
  if (!total || rgba.length < total * 4) return null;
  const clear = (i: number) => rgba[i * 4 + 3] < 40;
  const color = (i: number): Rgb => {
    const a = rgba[i * 4 + 3] / 255;
    return [0, 1, 2].map((c) => Math.round(rgba[i * 4 + c] * a + 255 * (1 - a))) as Rgb;
  };

  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const solid = edge.filter((i) => !clear(i));
  const seeThrough = solid.length < edge.length / 2;
  // sem cor única na borda é foto: não há fundo para tirar
  const back = seeThrough ? null : mainColor(solid.map(color), 0.6);
  const photo = !seeThrough && !back;

  // o fundo que encosta na borda vira papel; branco por dentro da figura fica para a conta decidir
  const out = new Uint8Array(total);
  const isBack = (i: number) => clear(i) || (back !== null && dist(color(i), back) < NEAR);
  const todo = edge.filter(isBack);
  todo.forEach((i) => (out[i] = 1));
  while (todo.length) {
    const i = todo.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < total && !out[j] && isBack(j)) {
        out[j] = 1;
        todo.push(j);
      }
  }

  const inside: number[] = [];
  for (let i = 0; i < total; i++) if (!out[i] && !clear(i)) inside.push(i);
  if (inside.length < total * 0.002) return null;
  const colors = inside.map(color);
  const light = (c: Rgb) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;

  /** tinta pela diferença da cor do papel: letra clara em fundo escuro sai preta no branco. `dark`: só o que é mais escuro que ele */
  const against = (paper: Rgb, dark = false) => {
    const d = colors.map((c) => (dark && light(c) >= light(paper) ? 0 : dist(c, paper)));
    const sorted = [...d].sort((a, b) => a - b);
    const top = sorted[Math.floor(d.length * 0.98)];
    // foto sem fundo: o ponto mais claro dela é o papel, mesmo que seja cinza
    const low = photo ? sorted[Math.floor(d.length * 0.02)] : 0;
    return top - low < 12 ? null : d.map((v) => Math.min(1, Math.max(0, (v - low) / (top - low))));
  };
  const share = (ink: readonly number[]) => ink.reduce((n, v) => n + v, 0) / Math.max(1, box.w * box.h);

  let [x0, y0, x1, y1] = [w, h, 0, 0];
  for (const i of inside) {
    x0 = Math.min(x0, i % w);
    x1 = Math.max(x1, i % w);
    y0 = Math.min(y0, Math.floor(i / w));
    y1 = Math.max(y1, Math.floor(i / w));
  }
  const box = { w: x1 - x0 + 1, h: y1 - y0 + 1 };

  // figura toda clara em fundo transparente (feita para tela escura): o claro é que é a figura
  const paper: Rgb = back ?? (seeThrough && colors.reduce((n, c) => n + light(c), 0) / colors.length > 205 ? [0, 0, 0] : [255, 255, 255]);
  // fundo claro e colorido (amarelo, bege): o que é mais claro que ele (miolo branco) também é papel, se sobrar figura
  const darker = back && light(back) > 140 ? against(back, true) : null;
  let ink = darker && share(darker) > 0.02 ? darker : against(paper);
  if (!ink) return null;
  // selo cheio de uma cor só (disco escuro com letra clara): a cor do selo também é fundo
  if (share(ink) > SOLID_MAX) {
    const badge = mainColor(colors, 0.45);
    const letters = badge && against(badge);
    // o contorno do selo mistura com o fundo e viraria poeira em volta
    const rim = (i: number) => [i - 2, i + 2, i - 2 * w, i + 2 * w].some((j) => j < 0 || j >= total || out[j] || clear(j));
    if (letters && share(letters) < share(ink) && share(letters) > 0.02) ink = letters.map((v, n) => (rim(inside[n]) ? 0 : v));
  }
  // quase branco e quase preto ficam puros: contorno nítido, sem poeira em volta
  ink = ink.map((v) => Math.min(1, Math.max(0, (v - 0.1) / 0.75)));
  // ainda pesada: clareia o meio-tom e, se não bastar, tudo
  const max = ink.filter((v) => v > 0 && v < 1).length > ink.length * 0.25 ? PHOTO_MAX : SOLID_MAX;
  for (let i = 0; i < 8 && share(ink) > max; i++) ink = ink.map((v) => v ** 1.25);
  const over = share(ink) / max;
  if (over > 1) ink = ink.map((v) => v / over);

  const data = new Float32Array(box.w * box.h);
  inside.forEach((i, n) => (data[(Math.floor(i / w) - y0) * box.w + ((i % w) - x0)] = ink[n]));
  return { ...box, data };
}

/** Muda o tamanho pela média da área (um traço fino não some ao diminuir) */
export function scaleInk(ink: Ink, w: number, h: number): Ink {
  const data = new Float32Array(w * h);
  const [kx, ky] = [ink.w / w, ink.h / h];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [ax, bx, ay, by] = [x * kx, (x + 1) * kx, y * ky, (y + 1) * ky];
      let sum = 0;
      let area = 0;
      for (let sy = Math.floor(ay); sy < Math.min(ink.h, Math.ceil(by)); sy++)
        for (let sx = Math.floor(ax); sx < Math.min(ink.w, Math.ceil(bx)); sx++) {
          const part = (Math.min(bx, sx + 1) - Math.max(ax, sx)) * (Math.min(by, sy + 1) - Math.max(ay, sy));
          sum += ink.data[sy * ink.w + sx] * part;
          area += part;
        }
      data[y * w + x] = area ? sum / area : 0;
    }
  return { w, h, data };
}

/** Difusão de erro (Floyd-Steinberg, uma linha para cada lado): 1 = ponto preto */
export function dither(ink: Ink): Uint8Array {
  const { w, h } = ink;
  const v = Float32Array.from(ink.data);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const dir = y % 2 ? -1 : 1;
    for (let n = 0; n < w; n++) {
      const x = dir > 0 ? n : w - 1 - n;
      const i = y * w + x;
      const on = v[i] >= 0.5 ? 1 : 0;
      out[i] = on;
      const err = v[i] - on;
      const give = (dx: number, dy: number, part: number) => {
        const nx = x + dx * dir;
        if (nx >= 0 && nx < w && y + dy < h) v[(y + dy) * w + nx] += err * part;
      };
      give(1, 0, 7 / 16);
      give(-1, 1, 3 / 16);
      give(0, 1, 5 / 16);
      give(1, 1, 1 / 16);
    }
  }
  return out;
}
