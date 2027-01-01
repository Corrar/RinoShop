import "server-only";
import sharp from "sharp";
import { readSources } from "@/lib/product-photo/files";
import { MAX_BODY, MAX_IMAGE_TEXT, MAX_PDF_TEXT, MAX_PHOTOS } from "@/lib/product-photo/limits";
import { hasPrice, splitText } from "@/lib/product-photo/text";
import { sniffImageType } from "@/lib/storage";
import { extractPage, PhotoBook, type PageParts } from "./extract";
import { BAD, BLOCKED, DOWN, fetchPublic, gate, type Fetched, type Gate } from "./fetch";
import { pageText } from "./letters";
import type { LinkFail, LinkPage } from "./types";

/** Link -> arquivos prontos para o leitor do cardápio: abre a página, as outras dela que interessam, e escolhe o que cabe. */

/** outras páginas do mesmo site, além da que a pessoa colou */
const MAX_PAGES = 4;
const MAX_HTML = 5_000_000;
/** o maior PDF que o leitor aceita, em bytes */
const MAX_FILE = Math.floor((MAX_PDF_TEXT * 3) / 4) - 100;
/** todos os arquivos juntos, com folga para o pedido da leitura */
const MAX_FILES_TEXT = MAX_BODY - 20_000;
/** uma página lenta não gasta o tempo das outras */
const PAGE_MS = 15_000;
const PAGE = "text/html,application/xhtml+xml,application/pdf,image/*;q=0.8";

const EMPTY: LinkFail = { code: "EMPTY", error: "Essa página só mostra a lista no aparelho de quem abre. Mande prints ou cole o texto." };
/** o arquivo abriu, mas o leitor não aceita (páginas demais, senha) */
const failOf = (error: string): LinkFail => ({ code: "BAD", error });

const isPdf = (b: Buffer) => b.toString("latin1", 0, 5) === "%PDF-";
const isImage = (b: Buffer) => sniffImageType(b) !== null;
const dataUrl = (type: string, b: Buffer) => `data:${type};base64,${b.toString("base64")}`;

/** Imagem de cardápio no tamanho que o leitor enxerga; null = não abre */
async function menuImage(bytes: Buffer): Promise<string | null> {
  for (const side of [2576, 1568]) {
    const out = await sharp(bytes, { limitInputPixels: 50_000_000 }).rotate().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer().catch(() => null);
    if (!out) return null;
    const url = dataUrl("image/jpeg", out);
    if (url.length < MAX_IMAGE_TEXT) return url;
  }
  return null;
}

/** PDF ou imagem baixados -> arquivo do leitor e quantas leituras gasta */
async function readable(bytes: Buffer): Promise<{ url: string; units: number } | { error: string }> {
  const url = isPdf(bytes) ? dataUrl("application/pdf", bytes) : await menuImage(bytes);
  if (!url) return { error: "Não consegui abrir essa imagem. Mande um print." };
  const r = readSources([url]);
  return r.ok ? { url, units: r.units } : { error: r.error };
}

/** As páginas num texto só. Linha de item que aparece em duas páginas entra uma vez */
function joinPages(pages: readonly PageParts[]): string[] {
  const seen = new Set<string>();
  return pages.flatMap((p, i) => [
    ...(i && p.title ? [`# ${p.title}`] : []),
    ...p.lines.filter((l) => {
      const key = l.replace(/\[foto \d{1,3}\] ?/g, "");
      if (!hasPrice(l)) return true;
      return seen.has(key) ? false : Boolean(seen.add(key));
    }),
  ]);
}

export async function openPage(raw: string, { signal, via = gate }: { signal: AbortSignal; via?: Gate }): Promise<LinkPage | LinkFail> {
  const get = (url: string, accept: string, max: number) => fetchPublic(url, { accept, max, signal: AbortSignal.any([signal, AbortSignal.timeout(PAGE_MS)]), via });
  let first = await get(raw, PAGE, MAX_HTML);
  // site antigo sem https: quem digitou só o nome não tem como saber
  if (first === DOWN && /^https:/i.test(raw) && !signal.aborted) first = await get(raw.replace(/^https:/i, "http:"), PAGE, MAX_HTML);
  if ("code" in first) return first;
  const host = first.url.hostname.replace(/^www\./, "");

  if (isPdf(first.bytes) || isImage(first.bytes)) {
    const file = await readable(first.bytes);
    return "url" in file ? { host, files: [file.url], photos: [] } : failOf(file.error);
  }
  if (first.type && !/html|xml|text\/plain/.test(first.type)) return BAD;

  const book = new PhotoBook();
  const parts = (got: Fetched) => extractPage(pageText(got.bytes, got.type), got.url.href, book);
  const home = parts(first);
  const isFile = (url: string) => /\.pdf$/i.test(new URL(url).pathname);
  // uma de cada vez: o site é de alguém
  const pages = [home];
  for (const url of home.links.slice(0, MAX_PAGES)) {
    if (signal.aborted) break;
    const got = await get(url, PAGE, MAX_HTML);
    if ("code" in got) {
      // recusou uma página: não insiste nas outras
      if (got === BLOCKED) break;
      continue;
    }
    if (isPdf(got.bytes)) home.pdfs.unshift(got.url.href);
    else if (/html/.test(got.type) && !isImage(got.bytes)) pages.push(parts(got));
  }

  const useful = pages.filter((p) => p.list);
  const priced = useful.reduce((n, p) => n + p.priced, 0);
  const files: string[] = [];
  let [units, size, cut] = [0, 0, false];
  const put = (url: string, n: number) => {
    if (units + n > MAX_PHOTOS || size + url.length > MAX_FILES_TEXT) return void (cut = true);
    files.push(url);
    units += n;
    size += url.length;
  };
  // com preços no texto, PDF e imagem só repetiriam o cardápio
  if (!priced) {
    const found = [...new Set(pages.flatMap((p) => [...p.pdfs, ...p.menus]))].slice(0, 4);
    for (const url of found) {
      if (signal.aborted) break;
      const got = await get(url, isFile(url) ? "application/pdf" : "image/jpeg,image/png,image/webp", MAX_FILE);
      if ("code" in got || !(isPdf(got.bytes) || isImage(got.bytes))) continue;
      const file = await readable(got.bytes);
      if ("url" in file) put(file.url, file.units);
    }
  }
  if (useful.length && units < MAX_PHOTOS) {
    const all = splitText(joinPages(useful).join("\n"));
    const fit = all.slice(0, MAX_PHOTOS - units);
    if (fit.length) put(dataUrl("text/plain", Buffer.from(fit.join("\n"))), fit.length);
    cut ||= fit.length < all.length;
  }
  if (signal.aborted) return DOWN;
  // sem lista, mas com trabalhos para mostrar: as fotos bastam
  if (!files.length && book.list.length < 3) return EMPTY;
  return { host, files, photos: book.list, ...(cut ? { cut } : {}) };
}
