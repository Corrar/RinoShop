/**
 * Conta do número que gira: cada algarismo é um tambor de 0 a 9. O que muda passa pelos números
 * do caminho (130 ms cada), uma casa 90 ms depois da outra; os vizinhos passam menores, claros e
 * desfocados; e o algarismo certo recua, passa um pouco do lugar e assenta. Mudou de novo no
 * meio do giro (arrastar as barras), o tambor segue de onde está.
 *
 * Adaptado de GlassCounter (liquidglass.onemorethink.dev), licença MIT, © 2026 Glass HQ, que por
 * sua vez segue o "Spinning counter" de Jakub Antalik (transitions.dev). Aqui só a conta, sem
 * tela: quem desenha é components/ui/rolling-number.tsx.
 *
 * MIT License. Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in the Software
 * without restriction, including without limitation the rights to use, copy, modify, merge,
 * publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to
 * whom the Software is furnished to do so, subject to the following conditions: the above
 * copyright notice and this permission notice shall be included in all copies or substantial
 * portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
 * EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR
 * A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
 * LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */
export const REEL = {
  /** ms de um número ao seguinte */
  stepDur: 130,
  /** ms entre o começo de uma casa e o da próxima */
  stagger: 90,
  ease: [0.35, -0.02, 0.43, 1],
  /** vizinhos do algarismo do meio: tamanho, distância (em) e força */
  sideScale: 0.7,
  sideOffset: 0.52,
  sideOpacity: 0.17,
  /** algarismo do meio enquanto gira: tamanho e desfoque (em) */
  centerScale: 0.9,
  centerBlur: 0.042,
  /** recuo antes de assentar */
  anticDur: 100,
  anticScale: 0.94,
  anticLift: 0.125,
  /** mola em que assenta */
  landDur: 740,
  landPeak: 1.03,
} as const;

const STEP = (50 * Math.PI) / 180; // ângulo do tambor entre dois algarismos
const ENTER_MS = 120; // do repouso ao giro
const FADE_END = 1.8; // a quantos passos do meio o algarismo some
const LAND_AT = 0.6; // a quantos passos do meio o alvo começa a assentar
const ARRIVE_AT = 0.29; // parte da mola em que ele chega ao meio
const CLEAR_MS = 200; // desfoque e vizinhos sumindo no começo da mola

type Look = { angle: number; scale: number; back: number };
export type Drum = {
  /** para onde vai, e onde está agora (um algarismo e uma fração) */
  digit: number;
  pos: number;
  from: number;
  /** quantos números atravessa, e para que lado (1 = para a frente) */
  total: number;
  dir: 1 | -1;
  start: number;
  /** veio de um tambor que já girava: sem espera nem arranque, velocidade constante */
  carried: boolean;
  landAt?: number;
  landFrom?: Look;
  done: boolean;
};
export type Cell = { y: number; scale: number; blur: number; opacity: number; z: number };
/** as dez posições do tambor; null = escondido */
export type Frame = { running: boolean; cells: (Cell | null)[] };

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const turn = (x: number) => ((x % 10) + 10) % 10;

const ease = (() => {
  const [x1, y1, x2, y2] = REEL.ease;
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const t = (lo + hi) / 2;
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
})();

/** onda que amortece: sai de 1, cruza o zero, fica negativa (o quique) e termina em 0 */
const wave = (s: number) => (s >= 1 ? 0 : Math.exp(-3 * s) * Math.cos(3 * Math.PI * s) * (1 - s));
const TROUGH = -Math.min(...Array.from({ length: 400 }, (_, i) => wave(i / 400)));

export const isDigit = (ch: string) => ch >= "0" && ch <= "9";
const digitsOf = (text: string) => [...text].filter(isDigit).map(Number);

export function restDrums(text: string): Drum[] {
  return digitsOf(text).map((digit) => ({ digit, pos: digit, from: digit, total: 0, dir: 1, start: 0, carried: false, done: true }));
}

/** Os tambores do texto novo, cada um saindo de onde o antigo estava (alinhados pela direita) */
export function turnDrums(before: Drum[], oldText: string, text: string, now: number): Drum[] {
  const old = digitsOf(oldText);
  return restDrums(text).map((d, i, all) => {
    const fromEnd = all.length - 1 - i;
    const was = before[before.length - 1 - fromEnd];
    const carried = !!was && !was.done;
    // já ia para esse algarismo (mudou outra casa): segue igual
    if (carried && was.digit === d.digit && was.start <= now) return { ...was };
    const from = carried ? turn(was.pos) : (old[old.length - 1 - fromEnd] ?? 0);
    let dir: 1 | -1 = 1;
    let total = turn(d.digit - from);
    // pego um fio depois do algarismo: volta, em vez de dar a volta inteira
    if (carried && total > 9.5) {
      dir = -1;
      total = 10 - total;
    }
    return { ...d, from, pos: from, dir, total, carried, start: carried ? now : now + i * REEL.stagger, done: !carried && total === 0 };
  });
}

function look(dist: number, middle: number): Look {
  const angle = Math.min(dist * STEP, Math.PI / 2);
  // 1 no meio, 0 a um passo dele, negativo mais atrás
  const face = (Math.cos(angle) - Math.cos(STEP)) / (1 - Math.cos(STEP));
  return {
    angle,
    scale: REEL.sideScale + (middle - REEL.sideScale) * face,
    back: dist <= 1 ? 1 + (REEL.sideOpacity - 1) * dist : REEL.sideOpacity * (1 - (dist - 1) / (FADE_END - 1)),
  };
}

const still = (digit: number): Frame => ({
  running: false,
  cells: Array.from({ length: 10 }, (_, d) => (d === digit ? { y: 0, scale: 1, blur: 0, opacity: 1, z: 0 } : null)),
});

/** Um quadro de um tambor no instante `t`, com a letra em `em` px. Anota no tambor onde ele está. */
export function advance(c: Drum, t: number, em: number): Frame {
  if (c.done) return still(c.digit);
  const local = t - c.start;
  if (local <= 0 && !c.carried) return { ...still(c.from), running: true };

  const share = c.total > 0 ? local / (c.total * REEL.stepDur) : 1;
  const left = c.total * (1 - (c.carried ? clamp(share) : ease(share)));
  c.pos = c.from + c.dir * (c.total - left);
  const enter = c.carried ? 1 : Math.min(1, local / ENTER_MS);
  if (c.landAt === undefined && left < LAND_AT) c.landAt = t;
  const since = c.landAt === undefined ? -1 : t - c.landAt;
  if (since >= REEL.anticDur + REEL.landDur) {
    c.pos = c.digit;
    c.done = true;
    return still(c.digit);
  }

  const middle = 1 + (REEL.centerScale - 1) * enter;
  let spread = enter;
  let land: { scale: number; lift: number; opacity: number; arrive: number } | null = null;
  if (since >= 0) {
    // parte de como o alvo está agora, para nada pular
    const at = (c.landFrom ??= look(left, middle));
    const arrive = 1 - smooth(since / (REEL.anticDur + REEL.landDur * ARRIVE_AT));
    const lift = REEL.anticLift * em;
    if (since < REEL.anticDur) {
      const a = smooth(since / REEL.anticDur);
      land = { scale: at.scale + (REEL.anticScale - at.scale) * a, lift: -lift * a, opacity: at.back + (1 - at.back) * a, arrive };
    } else {
      const sn = (since - REEL.anticDur) / REEL.landDur;
      const w = wave(sn);
      land = {
        scale: sn < 1 / 6 ? 1 + (REEL.anticScale - 1) * w : 1 - ((REEL.landPeak - 1) * w) / TROUGH,
        lift: -lift * w,
        opacity: 1,
        arrive,
      };
      spread = 1 - clamp((since - REEL.anticDur) / CLEAR_MS);
    }
  }

  const radius = (REEL.sideOffset * em) / Math.sin(STEP);
  const centerBlur = REEL.centerBlur * em;
  const sideBlur = Math.max(0.067 * em, 0.171 * em - 2.1);
  const cells = Array.from({ length: 10 }, (_, d): Cell | null => {
    let p = turn(d - c.pos);
    if (p > 5) p -= 10;
    const dist = Math.abs(p);
    if (dist >= FADE_END) return null;
    const l = look(dist, middle);
    // os próximos ficam em cima: o tambor gira para baixo
    const y = (p < 0 ? 1 : -1) * radius * Math.sin(l.angle);
    const blur = (centerBlur + (sideBlur - centerBlur) * Math.min(dist, 1)) * spread;
    if (land && d === c.digit) return { y: y * land.arrive + land.lift, scale: land.scale, blur, opacity: land.opacity, z: 200 };
    return { y, scale: l.scale, blur, opacity: l.back * (1 - (1 - spread) * clamp((dist - 0.3) / 0.5)), z: 100 - Math.round(dist * 10) };
  });
  return { running: true, cells };
}
