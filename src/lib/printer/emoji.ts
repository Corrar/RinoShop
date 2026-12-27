/**
 * Emoji no papel. Ele é colorido e a térmica só tem preto: vermelho numa faixa preta sumiria e "❌ cebola"
 * viraria "cebola". Aqui ele vira figura de um traço só (contorno e partes escuras), que serve em preto ou em branco.
 */

const PART = "\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})*";
const EMOJI = new RegExp(`\\p{RI}{2}|[0-9#*]\\uFE0F?\\u20E3|${PART}(?:\\u200D${PART})*`, "gu");

/** O texto em pedaços, com cada emoji inteiro (cor de pele, família e bandeira juntos) */
export function splitEmoji(text: string): { t: string; emoji?: true }[] {
  const out: { t: string; emoji?: true }[] = [];
  let at = 0;
  for (const m of text.matchAll(EMOJI)) {
    if (m.index > at) out.push({ t: text.slice(at, m.index) });
    out.push({ t: m[0], emoji: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}

/** mais escuro que isto é tinta (vermelho e verde de emoji também) */
const DARK = 150;

/** RGBA do emoji em fundo transparente → 1 = tinta */
export function emojiInk(rgba: ArrayLike<number>, w: number, h: number): Uint8Array {
  const ink = new Uint8Array(w * h);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] >= 128;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      const i = (y * w + x) * 4;
      const edge = !solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1);
      if (edge || rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114 < DARK) ink[y * w + x] = 1;
    }
  return ink;
}
