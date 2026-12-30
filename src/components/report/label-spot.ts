/** Onde escrever o número de um ponto para a linha do gráfico não passar por cima. Puro. */

/** x em % da largura, y em px */
export type Dot = { x: number; y: number };
export type Spot = { side: "above" | "below"; /** px para o lado */ dx: number; /** px da linha dentro do número */ hits: number };

/** o caso mais apertado: celular pequeno ou meia folha */
const WIDTH = 300;
/** metade da largura de "102,4" */
const HALF = 17;
/** o número vai de 10 a 25 px do ponto */
const [NEAR, FAR] = [10, 25];
const SHIFT = 14;
const STEPS = 24;

/** O primeiro lugar livre: em cima, embaixo ou um pouco para o lado; no ponto mais baixo que os vizinhos, embaixo vem antes. Sem nenhum, o que a linha menos cruza */
export function labelSpot(dots: readonly Dot[], i: number): Spot {
  const px = dots.map((d) => ({ x: (d.x * WIDTH) / 100, y: d.y }));
  const at = px[i];
  const near = [px[i - 1], px[i + 1]].filter((p) => p !== undefined);
  const low = near.length > 0 && near.every((p) => p.y < at.y);
  const tries = [0, -SHIFT, SHIFT].flatMap((dx) => (low ? (["below", "above"] as const) : (["above", "below"] as const)).map((side) => ({ side, dx })));
  const spots = tries.map(({ side, dx }): Spot => {
    const [top, bottom] = side === "above" ? [at.y - FAR, at.y - NEAR] : [at.y + NEAR, at.y + FAR];
    let hits = 0;
    for (const [k, b] of px.entries()) {
      const a = px[k - 1];
      if (!a) continue;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = 0; s <= STEPS; s++) {
        const [x, y] = [a.x + ((b.x - a.x) * s) / STEPS, a.y + ((b.y - a.y) * s) / STEPS];
        if (Math.abs(x - at.x - dx) < HALF && y > top && y < bottom) hits += length / STEPS;
      }
    }
    return { side, dx, hits };
  });
  return spots.reduce((best, s) => (s.hits < best.hits ? s : best));
}
