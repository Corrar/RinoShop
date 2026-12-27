/**
 * Configuração da impressora. Vale para o aparelho (cada tablet ou celular tem a sua impressora),
 * por isso fica no navegador e não no banco. Tudo que vem de lá passa por `cleanConfig`.
 */

/** rolo contínuo (cupom) ou etiqueta adesiva de altura fixa */
export type PaperKind = "roll" | "label";
/** comandos que a impressora entende: ESC/POS (cupom) ou TSPL (etiqueta) */
export type PrinterLang = "escpos" | "tspl";
export type TextSize = "S" | "M" | "L";
/** vias: completa, cozinha (sem preço), entregador (endereço e pagamento) e uma etiqueta por item */
export const COPY_KINDS = ["full", "kitchen", "delivery", "item"] as const;
export type CopyKind = (typeof COPY_KINDS)[number];
export const COPIES_MAX = 3;
export const FOOTER_MAX = 80;

export const SHOW_KEYS = ["logo", "store", "cnpj", "date", "prices", "payment", "phone", "address"] as const;
export type ShowKey = (typeof SHOW_KEYS)[number];

export type PrinterConfig = {
  kind: PaperKind;
  /** largura do papel (mm) */
  width: number;
  /** altura da etiqueta (mm); no rolo não vale */
  height: number;
  /** espaço entre uma etiqueta e outra (mm) */
  gap: number;
  /** margem sem impressão de cada lado (mm) */
  margin: number;
  dpi: 203 | 300;
  lang: PrinterLang;
  text: TextSize;
  copies: Record<CopyKind, number>;
  show: Record<ShowKey, boolean>;
  /** recado no fim da via completa */
  footer: string;
  /** corta o papel no fim (só impressora com guilhotina) */
  cut: boolean;
  /** papel em branco no fim, para rasgar (mm) */
  feed: number;
  /** imprime quando o pedido chega ou só quando a loja aceita */
  when: "new" | "accepted";
  /** impressora da lista para a qual este papel foi acertado (id em models.ts) */
  model: string | null;
};

/** medidas que mais aparecem nas lojas; "Outra medida" aceita o resto */
export const ROLL_PRESETS = [58, 80] as const;
export const LABEL_PRESETS = [
  [40, 30],
  [50, 30],
  [60, 40],
  [80, 50],
  [100, 50],
  [100, 150],
] as const;

export const LIMITS = { width: [30, 112], height: [15, 200], gap: [0, 10], margin: [0, 10], feed: [0, 40] } as const;

/** Margem comum de cada papel: rolo de 58 mm imprime 48; rolo de 80 mm imprime 72 */
export const usualMargin = (kind: PaperKind, width: number) => (kind === "label" ? 2 : width <= 60 ? 5 : 4);

export const DEFAULT_CONFIG: PrinterConfig = {
  kind: "roll",
  width: 58,
  height: 40,
  gap: 2,
  margin: 5,
  dpi: 203,
  lang: "escpos",
  text: "M",
  copies: { full: 1, kitchen: 0, delivery: 0, item: 0 },
  show: { logo: true, store: true, cnpj: true, date: true, prices: true, payment: true, phone: true, address: true },
  footer: "",
  cut: false,
  feed: 12,
  when: "new",
  model: null,
};

/** Troca de papel: acerta sozinho margem, comandos, corte e vias do novo tipo */
export function withPaper(c: PrinterConfig, kind: PaperKind, width: number, height = c.height): PrinterConfig {
  // mesma largura (só a altura mudou): a margem e o corte que a loja ajustou continuam
  if (kind === c.kind && width === c.width) return cleanConfig({ ...c, height });
  const next = cleanConfig({ ...c, kind, width, height, margin: usualMargin(kind, width) });
  if (kind === c.kind) return kind === "roll" ? { ...next, cut: width >= 80 } : next;
  return {
    ...next,
    lang: kind === "label" ? "tspl" : "escpos",
    cut: kind === "roll" && width >= 80,
    // etiqueta costuma ir no pacote: uma por item; no rolo, a comanda completa
    copies: kind === "label" ? { full: 0, kitchen: 0, delivery: 0, item: 1 } : { ...DEFAULT_CONFIG.copies },
  };
}

const num = (v: unknown, [min, max]: readonly [number, number], fallback: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : fallback;
};
const oneOf = <T,>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Qualquer coisa que venha do navegador vira uma configuração válida */
export function cleanConfig(raw: unknown): PrinterConfig {
  const r = obj(raw);
  const d = DEFAULT_CONFIG;
  const copies = obj(r.copies);
  const show = obj(r.show);
  const width = num(r.width, LIMITS.width, d.width);
  return {
    kind: oneOf(r.kind, ["roll", "label"] as const, d.kind),
    width,
    height: num(r.height, LIMITS.height, d.height),
    gap: num(r.gap, LIMITS.gap, d.gap),
    // sobra sempre papel para imprimir, mesmo com margem exagerada em papel estreito
    margin: Math.min(num(r.margin, LIMITS.margin, d.margin), (width - 20) / 2),
    dpi: oneOf(r.dpi, [203, 300] as const, d.dpi),
    lang: oneOf(r.lang, ["escpos", "tspl"] as const, d.lang),
    text: oneOf(r.text, ["S", "M", "L"] as const, d.text),
    copies: Object.fromEntries(COPY_KINDS.map((k) => [k, Math.round(num(copies[k], [0, COPIES_MAX], d.copies[k]))])) as Record<CopyKind, number>,
    show: Object.fromEntries(SHOW_KEYS.map((k) => [k, typeof show[k] === "boolean" ? show[k] : d.show[k]])) as Record<ShowKey, boolean>,
    footer: typeof r.footer === "string" ? r.footer.replace(/\s+/g, " ").slice(0, FOOTER_MAX) : d.footer,
    cut: typeof r.cut === "boolean" ? r.cut : d.cut,
    feed: num(r.feed, LIMITS.feed, d.feed),
    when: oneOf(r.when, ["new", "accepted"] as const, d.when),
    model: typeof r.model === "string" && r.model ? r.model.slice(0, 60) : null,
  };
}

export type PaperDots = {
  /** pontos por mm */
  mm: number;
  /** largura impressa, múltipla de 8 (a impressora recebe 8 pontos por byte) */
  width: number;
  /** altura impressa da etiqueta; null no rolo (cresce com o pedido) */
  height: number | null;
  /** começo da impressão (margem) em pontos */
  left: number;
  top: number;
};

/** Medidas em pontos da impressora: 203 dpi = 8 pontos por mm; 300 dpi = 12 */
export function paperDots(c: Pick<PrinterConfig, "kind" | "width" | "height" | "margin" | "dpi">): PaperDots {
  const mm = c.dpi === 300 ? 12 : 8;
  const width = Math.max(8, Math.floor(((c.width - 2 * c.margin) * mm) / 8) * 8);
  // etiqueta: no alto e embaixo a margem é menor, o papel já é pequeno
  const top = c.kind === "label" ? Math.round(Math.min(c.margin, 1.5) * mm) : 0;
  return { mm, width, height: c.kind === "label" ? Math.max(8, Math.round(c.height * mm) - 2 * top) : null, left: Math.round(c.margin * mm), top };
}

/**
 * Altura do teste de conexão, em pontos: 13 mm. Etiqueta em ESC/POS vai inteira: não há comando de "próxima
 * etiqueta" (encode.ts), e um avanço menor desalinharia todas as seguintes.
 */
export function testHeight(c: Pick<PrinterConfig, "kind" | "width" | "height" | "margin" | "dpi" | "lang">): number {
  const p = paperDots(c);
  return p.height && c.lang === "escpos" ? p.height : Math.min(p.height ?? Infinity, 13 * p.mm);
}

/** "58 mm" ou "60 × 40 mm" */
export const paperLabel = (c: Pick<PrinterConfig, "kind" | "width" | "height">) => {
  const n = (v: number) => String(v).replace(".", ",");
  return c.kind === "label" ? `${n(c.width)} × ${n(c.height)} mm` : `${n(c.width)} mm`;
};
