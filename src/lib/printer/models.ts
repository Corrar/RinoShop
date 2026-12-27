import { normalize } from "@/lib/utils";
import { DEFAULT_CONFIG, LABEL_PRESETS, cleanConfig, paperLabel, usualMargin, withPaper, type PaperKind, type PrinterConfig, type PrinterLang } from "./config";
import type { Setup } from "./fix";
import { PRINTER_MODELS } from "./models-list";

/**
 * Impressoras que a loja procura na tela "Escolha sua impressora". O navegador não deixa o painel ver o que
 * está ligado por perto: a lista é nossa, e quem mostra os aparelhos pareados é ele, depois do toque.
 * Os dados vêm da ficha do fabricante (docs/IMPRESSORA.md diz como incluir um modelo).
 */
export type PrinterModel = {
  id: string;
  brand: string;
  name: string;
  /** uma linha: o que é, papel e corte (até 80 letras) */
  about: string;
  kind: PaperKind;
  /** papel mais largo que ela aceita (mm) */
  width: number;
  dpi: 203 | 300;
  /** margem de cada lado (mm), quando a cabeça é mais estreita que a comum deste papel */
  margin?: number;
  lang: PrinterLang;
  /** corta o papel sozinha */
  cut: boolean;
  /** spp: Bluetooth comum, pareado no Android · ble: aparece só na lista do navegador · com: porta serial do computador · usb: só o cabo USB */
  link: "spp" | "ble" | "com" | "usb" | null;
  /** também imprime pelo cabo USB comum (classe de impressora), sem porta serial */
  usb?: boolean;
  /** android: conecta no celular e no computador · pc: só no computador · no: não conecta */
  ok: "android" | "pc" | "no";
  /** só uma versão dela conecta: "Só a versão com Bluetooth" */
  only?: string;
  /** o que ligar nela antes de conectar */
  setup?: string;
  /** a ficha diz que serve, mas ninguém imprimiu com o app ainda */
  untested?: boolean;
  /** por que não conecta */
  why?: string;
  /** outros jeitos de escrever */
  also: readonly string[];
};

export { PRINTER_MODELS };
export const modelById = (id: string | null | undefined): PrinterModel | null => PRINTER_MODELS.find((m) => m.id === id) ?? null;
export const fullName = (m: PrinterModel) => `${m.brand} ${m.name}`;
export const imageOf = (m: PrinterModel) => `/impressoras/${m.id}.webp`;

/** Onde o painel está aberto. none: navegador que não conecta em impressora (iPhone, Firefox) */
export type PrinterHost = "android" | "pc" | "none";
/** Por onde se imprime: porta serial (com fio ou Bluetooth comum), BLE, cabo USB direto, o Vitraa Impressora no Windows, ou a janela de impressão do computador */
export type PrinterVia = "serial" | "ble" | "usb" | "windows" | "system";
/** Os caminhos de um modelo neste aparelho, o melhor primeiro (null = impressora fora da lista). `windows`: lá o navegador não fala com o cabo, e quem imprime é o programa */
export function waysFor(m: Pick<PrinterModel, "link" | "usb" | "kind"> | null, host: PrinterHost, windows = false): PrinterVia[] {
  if (host === "none" || (m && !m.link)) return [];
  const cable: PrinterVia[] = windows ? ["windows", "system"] : ["usb"];
  const wired = !m || m.usb || m.link === "usb" ? cable : [];
  if (m?.link === "usb") return wired;
  // fora da lista, no Windows: o programa acha pelo cabo e também o que já está instalado
  if (!m && windows) return ["windows", "serial", "ble", "system"];
  // no Windows o programa vem antes da porta serial, que pede driver e ajuste na impressora. As de etiqueta também têm o
  // cabo USB comum, e lá os comandos vão direto
  if (m?.link === "com" && windows) return wired.length || m.kind === "label" ? ["windows", "serial", "system"] : ["serial"];
  if (m?.link === "com") return host === "pc" ? ["serial", ...wired] : wired;
  return [...(m?.link === "ble" ? (["ble", "serial"] as const) : (["serial", "ble"] as const)), ...wired];
}
/** yes: conecta aqui · elsewhere: conecta, mas em outro aparelho · no: não conecta */
export const fitFor = (m: PrinterModel, host: PrinterHost): "yes" | "elsewhere" | "no" => (m.ok === "no" ? "no" : host === "none" || (m.ok === "pc" && host !== "pc" && !m.usb) ? "elsewhere" : "yes");

const KIND_WORDS: Record<PaperKind, string> = { roll: "cupom comanda recibo rolo bobina termica", label: "etiqueta adesiva termica" };
const RANK = { android: 0, pc: 1, no: 2 } as const;
/** palavras que todo mundo escreve e não dizem qual é a impressora */
const FILLER = new Set(["impressora", "impressoras", "de", "da", "do", "para", "com", "por", "a", "o"]);
/** "etiquetas" acha "etiqueta" */
const singular = (w: string) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w);
/** medidas da descrição: "Cupom de 58 ou 80 mm" → 58mm 80mm */
const sizes = (m: PrinterModel) => (/\d\s*mm/.test(m.about) ? (m.about.match(/\d{2,}/g) ?? []) : []).map((n) => `${n}mm`).join(" ");
/** etiquetas prontas que cabem nela */
export const labelSizes = (m: PrinterModel): (readonly [number, number])[] => LABEL_PRESETS.filter(([w]) => w <= m.width);
const LINK_WORDS = { spp: "bluetooth", ble: "bluetooth", com: "usb serial cabo computador", usb: "usb cabo" } as const;
/** "58 mm" e "100 × 150" viram uma palavra; "XP-80" também, para o 80 dela não ser lido como papel de 80 mm */
const tidy = (q: string) => normalize(q.replace(/(\d+)\s*mm\b/gi, "$1mm").replace(/(\d+)\s*[x×]\s*(\d+)/gi, "$1x$2").replace(/([a-z])-(\d)/gi, "$1$2"));
const squash = (s: string) => s.replace(/ /g, "");

/** Cada palavra digitada tem de começar uma palavra do modelo; "mp4200" também acha "MP-4200 TH" */
export function searchModels(q: string, list: readonly PrinterModel[] = PRINTER_MODELS): PrinterModel[] {
  const words = tidy(q)
    .split(" ")
    .filter((w) => w && !FILLER.has(w))
    .map(singular);
  const all = words.join("");
  const found = list.filter((m) => {
    if (!words.length) return true;
    const names = [m.name, fullName(m), ...m.also].map(normalize);
    if (all.length > 1 && names.some((n) => squash(n).startsWith(all))) return true;
    const parts = [...names, ...[m.name, ...m.also].map(tidy), KIND_WORDS[m.kind], sizes(m), m.link ? LINK_WORDS[m.link] : /USB/.test(m.why ?? "") ? "usb" : "", m.ok !== "no" && m.kind === "label" ? labelSizes(m).map((x) => x.join("x")).join(" ") : ""].join(" ").split(" ");
    const joined = names.map(squash);
    return words.every((w) => parts.some((p) => p.startsWith(w)) || (w.length > 2 && joined.some((n) => n.startsWith(w))));
  });
  return found.sort((a, b) => RANK[a.ok] - RANK[b.ok]);
}

/** Papel, comandos e corte do modelo escolhido. `size`: a etiqueta que a loja usa. O resto (vias, recado, o que aparece) fica */
export function configFor(c: PrinterConfig, m: PrinterModel, size?: readonly [number, number]): PrinterConfig {
  const keep = m.kind === "label" && c.kind === "label" && c.width <= m.width;
  const [width, height] = m.kind === "roll" ? [m.width, c.height] : (size ?? (keep ? [c.width, c.height] : m.width >= 60 ? [60, 40] : m.width >= 50 ? [50, 30] : [40, 30]));
  return cleanConfig({ ...withPaper(c, m.kind, width, height), margin: m.margin ?? usualMargin(m.kind, width), lang: m.lang, dpi: m.dpi, cut: m.cut && m.kind === "roll", model: m.id });
}

/** O que perguntar de uma impressora fora da lista */
export const OTHER_PAPERS = [
  { label: "Cupom 58 mm", kind: "roll", width: 58 },
  { label: "Cupom 80 mm", kind: "roll", width: 80 },
  { label: "Etiqueta", kind: "label", width: 60 },
] as const;
export const configForOther = (c: PrinterConfig, p: (typeof OTHER_PAPERS)[number]): PrinterConfig =>
  cleanConfig({ ...(p.kind === "label" && c.kind === "label" ? c : withPaper(c, p.kind, p.width, p.kind === "label" ? 40 : c.height)), margin: usualMargin(p.kind, p.width), cut: p.kind === "roll" && p.width >= 80, lang: p.kind === "label" ? "tspl" : "escpos", dpi: DEFAULT_CONFIG.dpi, model: null });

/** O teste não acertou: o suporte já recebe o que aconteceu e o que foi tentado */
export function testMessage(m: PrinterModel | null, problem: string, tried: readonly Setup[]): string {
  const how = tried.map(({ config: c, baud }) => `${c.lang === "tspl" ? "TSPL" : "ESC/POS"}, ${paperLabel(c)}, margem ${String(c.margin).replace(".", ",")}, ${c.dpi} dpi, porta ${baud}`);
  return `Olá! Conectei a impressora ${m ? fullName(m) : "(fora da lista)"} no Vitraa e o teste não saiu certo: ${problem.toLowerCase()}. Já tentei: ${[...new Set(how)].join("; ")}.`;
}

/** Mensagem pronta para o WhatsApp do suporte. `m`: o modelo, ou o que a pessoa digitou e não achou */
export function devMessage(m: PrinterModel | string): string {
  if (typeof m !== "string") return `Olá! Quero usar a impressora ${fullName(m)} no Vitraa. Dá para deixar compatível?`;
  const q = m.replace(/\s+/g, " ").trim().slice(0, 60);
  return `Olá! Não achei a minha impressora na lista do Vitraa${q ? `: ${q}` : ""}. Dá para conectar?`;
}
