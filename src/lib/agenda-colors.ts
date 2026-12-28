/**
 * As cores da agenda: 8 tons com nome próprio, definidos em globals.css (`[data-agenda="1"]` a `"8"`), cada um com
 * três variáveis que já trocam no escuro:
 *   --ag       ponto, barra e avatar (3:1 no cartão)
 *   --ag-soft  fundo do bloco
 *   --ag-ink   texto em cima do bloco ou do cartão (4,5:1)
 * Uso: <li data-agenda={tone} className="bg-(--ag-soft) text-(--ag-ink)">. A cor só ajuda a achar: o nome da pessoa ou
 * da loja vai sempre escrito (ou no aria-label).
 */
export const AGENDA_TONES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type AgendaTone = (typeof AGENDA_TONES)[number];
/** grafite: sem cor própria */
export const NEUTRAL_TONE: AgendaTone = 8;

/** coral, mel, folha, água, azul, uva e rosa, pelo matiz (OKLCH) */
const HUES: [AgendaTone, number][] = [
  [1, 32],
  [2, 78],
  [3, 140],
  [4, 195],
  [5, 255],
  [6, 298],
  [7, 355],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Cor de cada profissional pelo id, na ordem do cadastro: quem entra depois não muda a cor de quem já estava. A sacola e
 * o painel recebem a mesma lista na mesma ordem, então Ana tem a mesma cor nos dois.
 */
export function proTones(pros: readonly { id: string }[]): Record<string, AgendaTone> {
  const out: Record<string, AgendaTone> = {};
  const used = new Set<AgendaTone>();
  for (const { id } of pros) {
    const first = hash(id) % HUES.length;
    const order = [...HUES.map((_, i) => HUES[(first + i) % HUES.length][0]), NEUTRAL_TONE];
    out[id] = order.find((t) => !used.has(t)) ?? order[0];
    used.add(out[id]);
  }
  return out;
}

/** Os tons do mais parecido ao menos parecido com a cor da marca ([grafite] se ela não tem matiz) */
function nearest(brandColor: string): AgendaTone[] {
  const hex = /^#([0-9a-f]{6})$/i.exec(brandColor.trim())?.[1];
  if (!hex) return [NEUTRAL_TONE];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  if (Math.hypot(x, y) < 0.035) return [NEUTRAL_TONE];
  const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const far = (h: number) => Math.min(Math.abs(h - hue), 360 - Math.abs(h - hue));
  return [...HUES].sort((p, q) => far(p[1]) - far(q[1])).map(([t]) => t);
}

/** O tom da marca da loja (Store.brandColor) */
export const storeTone = (brandColor: string): AgendaTone => nearest(brandColor)[0];

/** Várias lojas juntas (Minha agenda): cada uma no tom da marca; marca parecida vai para o tom livre mais perto */
export function storeTones(stores: readonly { id: string; brandColor: string }[]): Record<string, AgendaTone> {
  const out: Record<string, AgendaTone> = {};
  const used = new Set<AgendaTone>();
  const list = [...stores].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((s) => ({ id: s.id, order: nearest(s.brandColor) }));
  const give = (id: string, t: AgendaTone) => {
    out[id] = t;
    used.add(t);
  };
  // primeiro quem tem o tom só para si; depois os repetidos
  for (const s of list) if (!(s.id in out) && !used.has(s.order[0])) give(s.id, s.order[0]);
  for (const s of list) if (!(s.id in out)) give(s.id, s.order.find((t) => !used.has(t)) ?? s.order[0]);
  return out;
}

/** A letra do avatar */
export const initialOf = (name: string) => ([...name.trim()][0] ?? "?").toLocaleUpperCase("pt-BR");
