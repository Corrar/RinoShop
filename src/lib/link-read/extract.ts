import { hasPrice, photoMark } from "@/lib/product-photo/text";
import { normalize } from "@/lib/utils";
import { jsonItems, type JsonItem } from "./json";
import { decodeText, oneLine } from "./letters";
import type { LinkPhoto } from "./types";

/**
 * Página da internet -> texto na ordem em que aparece, com a marca da foto junto do item, mais as fotos e os endereços
 * que valem abrir. Puro e sem confiar na página: uma passada só, sem voltar atrás, com teto em tudo.
 */

export type PageParts = {
  title: string;
  /** uma linha por item, título ou parágrafo */
  lines: string[];
  /** quantas linhas têm preço */
  priced: number;
  /** tem o que cadastrar: preço, item nos dados da página ou lista de serviços sem preço */
  list: boolean;
  /** PDF e imagem que, pelo nome, são o próprio cardápio */
  pdfs: string[];
  menus: string[];
  /** páginas do mesmo site com cardápio, produtos, serviços ou trabalhos, a melhor primeiro */
  links: string[];
};

const MAX_LINES = 20_000;
const MAX_PICTURES = 200;
const MAX_OPEN = 300;
/** linha maior que isso é fechada: olhar o fim dela a cada pedaço custaria a página inteira de novo */
const MAX_LINE = 4_000;
/** um item com foto, nome, descrição e até 3 tamanhos */
const CARD = { lines: 14, chars: 700, prices: 3, photos: 3 };

/** Fotos de todas as páginas abertas: a mesma foto tem um número só */
export class PhotoBook {
  readonly list: LinkPhoto[] = [];
  private readonly at = new Map<string, number>();
  /** o número da foto; 0 = não cabe mais */
  add(url: string, label = ""): number {
    const known = this.at.get(url);
    if (known) return known;
    if (this.list.length >= MAX_PICTURES) return 0;
    this.list.push({ n: this.list.length + 1, url, label });
    this.at.set(url, this.list.length);
    return this.list.length;
  }
}

/* ------------------------------ etiquetas ------------------------------ */

type Tag = { name: string; close: boolean; attrs: Record<string, string>; /** termina em "/>" */ empty: boolean };
const isSpace = (c: string | undefined) => c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";

/** A etiqueta que começa em `at` (no "<") e onde ela acaba; null = é só um "<" no texto */
function readTag(html: string, at: number): { tag: Tag; end: number } | null {
  let i = at + 1;
  const close = html[i] === "/";
  if (close) i++;
  if (!/[a-zA-Z]/.test(html[i] ?? "")) return null;
  const stop = (c: string) => c === ">" || c === "/" || isSpace(c);
  const from = i;
  while (i < html.length && !stop(html[i])) i++;
  const tag: Tag = { name: html.slice(from, Math.min(i, from + 30)).toLowerCase(), close, attrs: {}, empty: false };
  let many = 0;
  while (i < html.length && html[i] !== ">") {
    if (html[i] === "/" || isSpace(html[i])) {
      i++;
      continue;
    }
    const start = i++;
    while (i < html.length && html[i] !== "=" && !stop(html[i])) i++;
    const name = html.slice(start, Math.min(i, start + 60)).toLowerCase();
    while (isSpace(html[i])) i++;
    let value = "";
    if (html[i] === "=") {
      i++;
      while (isSpace(html[i])) i++;
      const quote = html[i] === '"' || html[i] === "'" ? html[i++] : "";
      const first = i;
      if (quote) {
        const end = html.indexOf(quote, i);
        i = end < 0 ? html.length : end;
      } else while (i < html.length && html[i] !== ">" && !isSpace(html[i])) i++;
      value = html.slice(first, i);
      if (quote) i++;
    }
    if (++many <= 60 && !Object.hasOwn(tag.attrs, name)) tag.attrs[name] = value;
  }
  tag.empty = html[i - 1] === "/";
  return { tag, end: Math.min(i + 1, html.length) };
}

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
/** o que vem dentro não é página */
const RAW = new Set("script style title textarea iframe noembed noframes xmp".split(" "));
const BLOCK = new Set("address article aside blockquote body button center dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr label legend li main nav ol option p pre section select summary table tbody tfoot thead tr ul".split(" "));
/** pedaços que ficam lado a lado na tela, mesmo sem espaço entre eles na página */
const PIECE = new Set("a button label small span sup td th".split(" "));
/** podem vir sem fechar: o próximo igual fecha */
const LOOSE = new Set("dd dt li option p td th tr".split(" "));
/** linha de lista: o que está dentro é de um item só, mesmo sem foto */
const ROW = new Set("article dd li tr".split(" "));
const HEAD = /^h[1-6]$/;

/* ------------------------------ fotos ------------------------------ */

/** pelo nome do arquivo, da classe ou da legenda: não é foto de produto nem de trabalho */
const NOT_PHOTO = /logo|icon|ícone|favicon|sprite|pixel|avatar|placeholder|loader|loading|spinner|blank|badge|selo|whatsapp|facebook|instagram|tiktok|youtube|bandeira|captcha|pagamento|payment|spacer|transparent|sem[-_ ]?(foto|imagem)|no[-_ ]?(image|photo)|google|qr[-_ ]?code/i;
/** o nome diz que é o próprio cardápio */
const MENU = /card[aá]pio|\bmenu\b|cat[aá]logo|tabela|pre[cç]os?\b/i;

function unescape(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const fileName = (url: string) => unescape(new URL(url).pathname.split("/").pop() ?? "");

/** Endereço inteiro, só da internet, sem usuário nem "#parte" */
function absolute(raw: string | undefined, base: string): string | null {
  const text = raw && raw.length <= 4_000 ? decodeText(raw).trim() : "";
  if (!text || !URL.canParse(text, base)) return null;
  const url = new URL(text, base);
  url.hash = "";
  return (url.protocol === "https:" || url.protocol === "http:") && !url.username && url.href.length <= 2_000 ? url.href : null;
}

/** A maior da lista até o tamanho que guardamos (1600 px); se todas passam, a menor */
export function bestOfSrcset(set: string | undefined): string | undefined {
  // vírgula também aparece dentro do endereço: só separa com espaço depois ou logo após o tamanho
  const all = (set ?? "").slice(0, 20_000).split(/(?<=\s\d{1,5}(?:\.\d{1,3})?[wx]),|,(?=\s)/).flatMap((one) => {
    const [url, size = "1x"] = one.trim().split(/\s+/);
    const width = parseFloat(size) * (size.endsWith("x") ? 800 : 1);
    return url && Number.isFinite(width) ? [{ url, width }] : [];
  });
  all.sort((a, b) => b.width - a.width);
  return (all.find((x) => x.width <= 1600) ?? all.at(-1))?.url;
}

const isPhoto = (url: string) => !/\.(svg|gif|ico)$/i.test(new URL(url).pathname) && !NOT_PHOTO.test(fileName(url)) && !/\/(tr|pixel|collect)$/i.test(new URL(url).pathname);

/** O endereço da foto de um <img>; null = ícone, logo, pixel ou nada */
function photoOf(a: Record<string, string>, base: string): string | null {
  const small = [a.width, a.height].some((v) => v && /^\d{1,4}(px)?$/.test(v) && parseInt(v, 10) < 60);
  if (small || NOT_PHOTO.test(`${a.class ?? ""} ${a.id ?? ""} ${a.alt ?? ""}`.slice(0, 500))) return null;
  for (const raw of [bestOfSrcset(a["data-srcset"] ?? a["data-lazy-srcset"] ?? a.srcset), a["data-src"], a["data-lazy-src"], a["data-original"], a["data-lazy"], a.src]) {
    const url = absolute(raw, base);
    if (url && isPhoto(url)) return url;
  }
  return null;
}
/** foto de fundo: style="background-image:url(...)" */
function backgroundOf(style: string, base: string): string | null {
  const at = style.indexOf("url(");
  const url = absolute(/^url\(\s{0,5}(?:&quot;|["'])?([^"')]{1,2000}?)(?:&quot;|["')])/.exec(style.slice(at, at + 2_100))?.[1], base);
  return url && isPhoto(url) ? url : null;
}

/* ------------------------------ páginas do mesmo site ------------------------------ */

const PAGES: [RegExp, number][] = [
  [/\b(cardapio|menu)\b/, 5],
  [/\b(catalogo|produtos|servicos|tabela|precos?|valores|procedimentos|tratamentos)\b/, 4],
  [/\b(portfolio|galeria|trabalhos|projetos|encomendas)\b/, 3],
  [/\b(loja|shop|delivery|categorias?|colecoes)\b/, 2],
];
const NOT_PAGE = /login|entrar|\bconta\b|account|carrinho|\bcart\b|checkout|politica|termos|privacidade|blog|contato|wp-admin|feed|\.(jpe?g|png|webp|gif|zip|docx?|xlsx?|mp4)$/;
const plainHost = (host: string) => host.replace(/^www\./, "");

function pageScore(url: URL, text: string): number {
  const path = unescape(url.pathname).toLowerCase();
  if (NOT_PAGE.test(path)) return 0;
  // "/produto/bolo" é um item só: a palavra da lista está no plural, ou no texto do botão
  const words = `${normalize(path)} ${text.length <= 60 ? normalize(text) : ""}`;
  return PAGES.find(([re]) => re.test(words))?.[1] ?? 0;
}

/* ------------------------------ a página ------------------------------ */

/** sem "|" nem espaço nas pontas (célula vazia de tabela) */
function trimBars(s: string): string {
  let [from, to] = [0, s.length];
  while (from < to && (s[from] === " " || s[from] === "|")) from++;
  while (to > from && (s[to - 1] === " " || s[to - 1] === "|")) to--;
  return s.slice(from, to);
}

type Open = { name: string; line: number; photos: number; prices: number; cards: number };
type Walked = Omit<PageParts, "list" | "priced"> & { scripts: string[]; cover: string | null };

/** `skipNav` pula o menu do site. Se ele não fecha, a página inteira ficaria de fora: null */
function walk(html: string, pageUrl: string, book: PhotoBook, skipNav: boolean): Walked | null {
  const lines: string[] = [];
  const scripts: string[] = [];
  const pages = new Map<string, number>();
  const pdfs = new Map<string, boolean>();
  const menus = new Set<string>();
  const here = new URL(pageUrl);
  let [title, base, cover]: [string, string, string | null] = ["", pageUrl, null];

  const stack: Open[] = [];
  const opened = new Map<string, number>();
  const open = (name: string) => opened.get(name) ?? 0;
  const muted = () => open("svg") > 0 || open("template") > 0 || (skipNav && open("nav") > 0);
  let heads = 0;

  let [photos, prices, cards] = [0, 0, 0];
  /** a linha que está sendo montada; `gap` = acabou um pedaço; `raised` = dentro de <sup>; `old` = preço riscado */
  let [line, gap, raised, old] = ["", false, false, false];
  let anchor: { href: string; text: string } | null = null;
  /** o último <img> não tinha endereço: a cópia dele no <noscript> tem */
  let missed = true;

  const say = (raw: string) => {
    if (muted() || open("noscript")) return;
    let text = decodeText(raw).replace(/\s+/g, " ");
    if (!text.trim()) {
      if (text && line && !line.endsWith(" ")) line += " ";
      return;
    }
    if (anchor && anchor.text.length < 200) anchor.text += ` ${text}`;
    // "R$ 18" com os centavos pequenos ao lado
    if (raised && /\d$/.test(line) && /^\d{2}\s*$/.test(text)) text = `,${text}`;
    else if (gap && /[\p{L}\d)%]$/u.test(line) && /^(R\$|[\p{L}\d(])/u.test(text)) line += " ";
    if (old && /\d/.test(text)) {
      line += " de ";
      old = false;
    }
    line += text;
    [gap, raised] = [false, false];
    if (line.length > MAX_LINE) flush();
  };
  const flush = () => {
    const text = trimBars(line.replace(/\s+/g, " "));
    [line, gap, raised, old] = ["", false, false, false];
    if (!text || lines.length >= MAX_LINES) return;
    const price = hasPrice(text);
    if (price) prices++;
    // título com preço é o nome de um item, não de uma seção
    lines.push(heads && !price ? `# ${text}` : text);
  };
  const mark = (url: string | null, label = "") => {
    const n = url && !muted() ? book.add(url, oneLine(label).slice(0, 80)) : 0;
    if (!n) return;
    photos++;
    line += ` ${photoMark(n)} `;
  };
  /** O que estava dentro de um cartão vira uma linha só, com a foto na frente: a divisão em leituras não o separa */
  const join = (o: Open) => {
    const count = lines.length - o.line;
    const [pics, tags] = [photos - o.photos, prices - o.prices];
    if (count < 1 || count > CARD.lines || cards !== o.cards) return;
    const product = pics >= 1 && pics <= CARD.photos && tags >= 1 && tags <= CARD.prices;
    if (!product && !(ROW.has(o.name) && pics <= 1)) return;
    const inner = lines.slice(o.line);
    if (inner.reduce((n, l) => n + l.length, 0) > CARD.chars) return;
    if (pics || tags) cards++;
    const pic = /\[foto \d{1,3}\]/.exec(inner.join(" "))?.[0];
    const texts = [...new Set(inner.map((l) => l.replace(/^# /, "").replace(/\[foto \d{1,3}\]/g, "").trim()))].filter(Boolean);
    lines.length = o.line;
    lines.push([pic, texts.join(" | ")].filter(Boolean).join(" "));
  };
  const shut = (o: Open) => {
    if (BLOCK.has(o.name)) {
      flush();
      join(o);
    }
    if (HEAD.test(o.name)) heads--;
    opened.set(o.name, open(o.name) - 1);
  };
  const leave = (link: { href: string; text: string }) => {
    const url = absolute(link.href, base);
    if (!url) return;
    const to = new URL(url);
    const text = link.text.trim();
    if (/\.pdf$/i.test(to.pathname)) pdfs.set(url, pdfs.get(url) || MENU.test(`${fileName(url)} ${text}`) || /servi[cç]os/i.test(text));
    else if (plainHost(to.hostname) === plainHost(here.hostname) && `${to.pathname}${to.search}` !== `${here.pathname}${here.search}`) {
      const score = pageScore(to, text);
      if (score) pages.set(url, Math.max(score, pages.get(url) ?? 0));
    }
  };

  for (let at = 0; at < html.length; ) {
    const lt = html.indexOf("<", at);
    if (lt !== at) say(html.slice(at, lt < 0 ? html.length : lt));
    if (lt < 0) break;
    const next = html[lt + 1];
    if (next === "!" || next === "?") {
      const [mark, size] = html.startsWith("<!--", lt) ? ["-->", 4] : [">", 2];
      const end = html.indexOf(mark as string, lt + (size as number));
      if (end < 0) break;
      at = end + (mark as string).length;
      continue;
    }
    const read = readTag(html, lt);
    if (!read) {
      say("<");
      at = lt + 1;
      continue;
    }
    at = read.end;
    const { name, close, attrs, empty } = read.tag;

    if (close) {
      if (!open(name)) {
        if (BLOCK.has(name)) flush();
        continue;
      }
      if (name === "a" && anchor) {
        leave(anchor);
        anchor = null;
      }
      // o que ficou aberto dentro dele fecha junto
      for (let o = stack.pop(); o; o = stack.pop()) {
        shut(o);
        if (o.name === name) break;
      }
      if (PIECE.has(name)) gap = true;
      continue;
    }
    if (RAW.has(name) && !empty) {
      const ends = new RegExp(`</${name}[\\s>/]`, "gi");
      ends.lastIndex = at;
      const end = ends.exec(html)?.index ?? html.length;
      if (name === "title" && !title && !open("svg")) title = oneLine(html.slice(at, end)).slice(0, 120);
      if (name === "script") scripts.push(html.slice(at, end));
      const after = html.indexOf(">", end);
      at = after < 0 ? html.length : after + 1;
      continue;
    }
    for (const v of [attrs["data-page"], attrs["data-props"], attrs["data-state"]]) if (v && v.length > 100) scripts.push(decodeText(v));
    if (name === "base" && attrs.href) base = absolute(attrs.href, pageUrl) ?? base;
    else if (name === "meta" && !cover && (attrs.property ?? attrs.name) === "og:image") cover = absolute(attrs.content, base);
    else if (name === "img") {
      const url = photoOf(attrs, base);
      if (url && MENU.test(`${fileName(url)} ${attrs.alt ?? ""}`)) menus.add(url);
      if (!open("noscript")) missed = !url;
      if (!open("noscript") || missed) mark(url, attrs.alt);
    } else if (attrs.style?.includes("url(") && !NOT_PHOTO.test(attrs.class ?? "")) mark(backgroundOf(attrs.style, base));
    else if (name === "a") anchor = { href: attrs.href ?? "", text: attrs.title ?? "" };
    else if (name === "sup") raised = true;
    else if (name === "del" || name === "s" || name === "strike") old = true;
    else if (name === "ins" && /\d\s*$/.test(line)) line += " por ";

    if (BLOCK.has(name) || name === "br") {
      // <br> dentro do título não o divide em dois
      if (name === "br" && heads) line += " ";
      else flush();
    } else if (PIECE.has(name)) gap = true;
    // em SVG e em componente, "/>" fecha de verdade
    if (VOID.has(name) || (empty && (name === "svg" || name.includes("-") || open("svg")))) continue;
    if (LOOSE.has(name) && stack.at(-1)?.name === name) shut(stack.pop()!);
    if ((name === "td" || name === "th") && line && !line.endsWith("| ")) line += " | ";
    if (stack.length >= MAX_OPEN) continue;
    stack.push({ name, line: lines.length, photos, prices, cards });
    opened.set(name, open(name) + 1);
    if (HEAD.test(name)) heads++;
  }
  if (skipNav && open("nav")) return null;
  while (stack.length) shut(stack.pop()!);
  flush();
  return {
    title,
    lines,
    scripts,
    cover,
    pdfs: [...pdfs].sort((a, b) => Number(b[1]) - Number(a[1])).map(([u]) => u).slice(0, 3),
    menus: [...menus],
    links: [...pages].sort((a, b) => b[1] - a[1]).map(([u]) => u),
  };
}

/* ------------------------------ juntar ------------------------------ */

/** Lista de serviços sem preço: depois do título vêm pelo menos 3 linhas (6 para cardápio) */
const SERVICES = /servi[cç]os|procedimentos|tratamentos|especialidades/i;
const unpriced = (lines: readonly string[]) => lines.some((l, i) => l.length <= 80 && ((SERVICES.test(l) && lines.length - i > 3) || (l.startsWith("# ") && /card[aá]pio/i.test(l) && lines.length - i > 6)));

/** Os dados da página como o texto dela: título da seção, uma linha por item e as escolhas embaixo */
function itemLines(items: readonly JsonItem[], pageUrl: string, book: PhotoBook): string[] {
  let section = "";
  return items.flatMap((x) => {
    const url = absolute(x.photo, pageUrl);
    const n = url && isPhoto(url) ? book.add(url, x.name.slice(0, 80)) : 0;
    const head = x.section && x.section !== section ? [`# ${(section = x.section)}`] : [];
    return [...head, `${n ? `${photoMark(n)} ` : ""}${[x.name, x.about, x.price].filter(Boolean).join(" | ")}`, ...x.options.map((o) => `opção: ${o}`)];
  });
}

/** "IMG_2031.jpg" não diz nada a ninguém */
const emptyLabel = (s: string) => !/\p{L}{3}/u.test(s.replace(/\b(img|dsc|image|imagem|foto|photo|whatsapp|jpe?g|png|webp)\b/gi, "").replace(/_/g, " "));

/** "Carne R$ 9,00" -> "Carne" */
const beforePrice = (t: string) => t.split(/R\$|\d{1,5}[.,]\d{2}/, 1)[0].trim();

/** Nome perto de cada foto: o do cartão, depois a legenda, depois a linha ao lado */
function namePhotos(lines: readonly string[], photos: readonly LinkPhoto[]) {
  const byMark = new Map(photos.map((p) => [photoMark(p.n), p]));
  lines.forEach((l, i) => {
    for (const [m] of l.matchAll(/\[foto \d{1,3}\]/g)) {
      const photo = byMark.get(m);
      if (!photo) continue;
      byMark.delete(m);
      const clean = (s = "") => s.replace(/\[foto \d{1,3}\]/g, "").replace(/^# /, "").split(" | ").map(beforePrice).find((t) => /\p{L}{2}/u.test(t) && !/^(a partir( de)?|de|por|pre[cç]o|valor|apenas|s[oó])$/i.test(t)) ?? "";
      const near = [clean(l), emptyLabel(photo.label) ? "" : photo.label, clean(lines[i + 1]), clean(lines[i - 1])].find((t) => t.length > 1 && t.length <= 120);
      photo.label = (near ?? "").slice(0, 80);
    }
  });
}

/** `book` guarda as fotos de todas as páginas do mesmo link, com números que não se repetem */
export function extractPage(html: string, pageUrl: string, book: PhotoBook): PageParts {
  const had = book.list.length;
  const { scripts, cover, ...page } = (walk(html, pageUrl, book, true) ?? walk(html, pageUrl, book, false))!;
  const items = jsonItems(scripts);
  const shown = page.lines.filter(hasPrice).length;
  // o que aparece na tela é melhor (tem a ordem e a foto do lado); os dados valem quando trazem mais itens que ela
  const lines = items.length > shown ? itemLines(items, pageUrl, book) : page.lines;
  const priced = lines.filter(hasPrice).length;
  const list = priced > 0 || items.length > 0 || unpriced(lines);
  namePhotos(lines, book.list.slice(had));
  // a capa do site só interessa em página que já tem o que mostrar
  if (cover && isPhoto(cover) && (list || book.list.length > had)) book.add(cover, page.title.slice(0, 80));
  return { ...page, lines, priced, list };
}
