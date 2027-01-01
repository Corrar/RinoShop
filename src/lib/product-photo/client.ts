import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import type { StoreKind } from "@/lib/verticals";
import type { PhotoReading } from "./agent";
import type { PhotoCheck } from "./check";
import { MAX_QUESTIONS, openQuestions, photoDoubts, type PhotoEffect, type PhotoLook, type PhotoQuestion } from "./doubts";
import { MAX_BODY, MAX_CHECK_BODY, MAX_IMAGE_TEXT, MAX_PDF_TEXT, MAX_PHOTOS } from "./limits";
import { MAX_OPTION_GROUPS } from "@/lib/cart";
import { TOO_MANY_GROUPS, pricedGroup, type PhotoAddons, type PhotoGroup } from "./groups";
import { nameIndex, withSection } from "./names";
import type { PhotoList, PhotoRow } from "./rows";
import { normalize } from "@/lib/utils";

/** Lado do navegador do cadastro por foto ou PDF: prepara os arquivos, pede a leitura e a conferência e junta as linhas. */

/** o maior que o modelo vê sem reduzir por conta própria: lado de 2576 px e 4784 quadros de 28 px */
const MAX_SIDE = 2576;
const MAX_BLOCKS = 4784;
const BLOCK = 28;
/** tamanho de reserva, para a foto que não cabe no envio nem com qualidade menor */
const SMALL_SIDE = 1568;
/** os limites da rota, com folga para o JSON */
const MAX_TOTAL = MAX_BODY - 10_000;
const MAX_ONE = MAX_IMAGE_TEXT - 10_000;
/** a parte de cada foto, para o máximo delas caber num pedido */
const SHARE = Math.floor(MAX_TOTAL / MAX_PHOTOS) - 100;
const TOO_BIG = "Fotos grandes demais. Envie menos fotos por vez.";
const FAIL = "Não consegui ler agora. Tente de novo ou use a planilha.";

export function fitSize(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const at = (s: number) => ({ w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) });
  const blocks = (r: { w: number; h: number }) => Math.ceil(r.w / BLOCK) * Math.ceil(r.h / BLOCK);
  let s = Math.min(1, max / Math.max(w, h));
  if (blocks(at(s)) > MAX_BLOCKS) s = Math.min(s, Math.sqrt((MAX_BLOCKS * BLOCK * BLOCK) / (w * h)));
  // o quadro da beirada conta inteiro
  while (blocks(at(s)) > MAX_BLOCKS) s *= 0.995;
  return at(s);
}

/** foto escolhida -> data URL JPEG, no tamanho que o modelo consegue ver */
export async function shrinkPhoto(file: File): Promise<string> {
  const fail = new Error("Não consegui abrir essa foto. Tire de novo ou envie em JPG ou PNG.");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw fail;
  });
  try {
    const canvas = document.createElement("canvas");
    // foto cheia de detalhe pode passar do limite: baixa a qualidade e depois o tamanho antes de desistir
    for (const [side, room] of [[MAX_SIDE, SHARE], [SMALL_SIDE, MAX_ONE]]) {
      const { w, h } = fitSize(bmp.width, bmp.height, side);
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw fail;
      // fundo branco: PNG transparente vira JPEG sem fundo preto
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      for (const q of [0.85, 0.72, 0.6]) {
        const url = canvas.toDataURL("image/jpeg", q);
        if (url.length <= room) return url;
      }
    }
    throw new Error("Essa foto ficou pesada demais. Tire de novo, um pouco mais de longe.");
  } finally {
    bmp.close();
  }
}

/** Foto ou PDF escolhido -> data URL pronto para enviar. O tipo vem do começo do arquivo, não do nome */
export async function prepareFile(file: File): Promise<string> {
  const start = new TextDecoder("latin1").decode(await file.slice(0, 5).arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (start !== "%PDF-") return shrinkPhoto(file);
  // em base64 cada 3 bytes viram 4 letras
  if (Math.ceil(file.size / 3) * 4 > MAX_PDF_TEXT - 100) throw new Error("Esse PDF é pesado demais. Envie em partes ou mande fotos das páginas.");
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(new Error("Não consegui abrir esse PDF. Mande fotos das páginas."));
    r.readAsDataURL(new Blob([file], { type: "application/pdf" }));
  });
}
export const isPdfFile = (dataUrl: string) => dataUrl.startsWith("data:application/pdf");

/** `ticket` = direito a uma conferência destes arquivos; `units` = quantas leituras eles gastaram */
export type ReadAnswer = PhotoReading & { ticket?: string; units: number };

/** pede a leitura; cancelado vira { error: "" } (a tela não mostra mensagem) */
export async function readPhotos(images: string[], signal: AbortSignal): Promise<ReadAnswer | { error: string }> {
  const body = JSON.stringify({ images });
  if (body.length > MAX_TOTAL) return { error: TOO_BIG };
  try {
    const { ok, json } = await post<ReadAnswer>("/api/product-photo", body, signal, READ_WAIT);
    if (ok && Array.isArray(json?.items))
      return {
        items: json.items,
        groups: Array.isArray(json.groups) ? json.groups : [],
        unread: Number(json.unread) || 0,
        cut: Boolean(json.cut),
        units: Number(json.units) || images.length,
        ...(typeof json.ticket === "string" ? { ticket: json.ticket } : {}),
      };
    return { error: json?.error || FAIL };
  } catch {
    return { error: signal.aborted ? "" : FAIL };
  }
}

/** um pouco mais que o tempo de cada rota: internet que caiu no meio não deixa a tela esperando para sempre */
const READ_WAIT = 100_000;
const CHECK_WAIT = 130_000;

export async function post<T>(url: string, body: string, signal: AbortSignal, wait: number): Promise<{ ok: boolean; json: (Partial<T> & { error?: string }) | null }> {
  // AbortSignal.any ainda falta em celular de loja: junta à mão o cancelar e o tempo
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  if (signal.aborted) stop();
  signal.addEventListener("abort", stop);
  const timer = setTimeout(stop, wait);
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, signal: ctrl.signal });
    const json = await res.json().catch((e) => {
      // cortado no meio da resposta não é "resposta vazia"
      if (ctrl.signal.aborted) throw e;
      return null;
    });
    return { ok: res.ok, json };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

/** Os arquivos já lidos nesta tela, para a próxima conferência ver todos juntos. Fica só na memória */
export type MenuSession = { files: string[]; tickets: string[]; units: number };
export type MenuReading = PhotoList & {
  /** no máximo 5, com resposta pronta (applyEffect em doubts.ts) */
  questions: PhotoQuestion[];
  /** linhas e grupos para a pessoa olhar */
  look: PhotoLook[];
  /** false = a conferência não respondeu; a lista é a da leitura */
  checked: boolean;
  /** a conferência queria tirar coisa demais: ficou a leitura */
  guarded: boolean;
  /** partes (fotos ou trechos do PDF) que não deu para ler */
  unread: number;
  /** passou do limite de itens: ler o resto em outra foto */
  cut: boolean;
  /** guarde e mande na próxima leitura; null = não cabe conferir tudo junto de novo */
  session: MenuSession | null;
};
export type MenuOptions = {
  signal: AbortSignal;
  onStep?: (step: "reading" | "checking") => void;
  /** a lista que já está na tela */
  current?: PhotoList;
  session?: MenuSession | null;
  /** chaves das linhas e grupos que a pessoa corrigiu: a conferência não mexe */
  kept?: readonly string[];
  /** nomes dos itens que a pessoa tirou da lista: não voltam */
  gone?: readonly string[];
  kind?: StoreKind;
};

/** Lê e depois confere, em dois pedidos (cada um cabe no tempo da função). Só a leitura pode dar erro */
export async function readMenu(files: string[], { signal, onStep, current, session, kept = [], gone = [], kind = "food" }: MenuOptions): Promise<MenuReading | { error: string }> {
  onStep?.("reading");
  const read = await readPhotos(files, signal);
  if ("error" in read) return read;
  const fresh: PhotoList = { items: read.items, groups: read.groups };
  const mine: MenuSession = { files, tickets: read.ticket ? [read.ticket] : [], units: read.units };
  const before = current && (current.items.length || current.groups.length) ? current : null;
  // com as fotos de antes na mão, confere tudo junto; sem elas, só o que acabou de ler
  const all: MenuSession | null = session ? { files: [...session.files, ...files], tickets: [...session.tickets, ...mine.tickets], units: session.units + mine.units } : before ? null : mine;
  const whole = before ? mergeReading(before, fresh, kept) : fresh;
  const bodyOf = (s: MenuSession, draft: PhotoList, own: readonly string[]) => JSON.stringify({ images: s.files, tickets: s.tickets, draft, kept: own });
  const fits = (s: MenuSession, body: string) => s.tickets.length > 0 && s.units <= MAX_PHOTOS && body.length <= MAX_CHECK_BODY - 10_000;

  let together = all != null;
  let body = all ? bodyOf(all, whole, kept) : "";
  if (!all || !fits(all, body)) {
    together = !before;
    body = bodyOf(mine, fresh, []);
  }
  const base = { unread: read.unread, cut: read.cut, session: together ? all : null };
  const nothing = !fresh.items.length && !fresh.groups.length;
  let checked: PhotoCheck | null = null;
  if (!nothing && (together || fits(mine, body))) {
    onStep?.("checking");
    checked = await checkReading(body, signal);
    if (signal.aborted) return { error: "" };
  }
  if (!checked) return { ...whole, ...photoDoubts(whole, { kind }), checked: false, guarded: false, ...base };
  const { questions, guarded } = checked;
  if (together || !before) {
    // o que a pessoa já tinha tirado a conferência acha de novo na foto
    const known = new Set(whole.items.map((r) => r.key));
    const out = new Set(gone.map(normalize));
    const list = { items: checked.items.filter((r) => known.has(r.key) || !out.has(normalize(r.name))), groups: checked.groups };
    return { ...list, questions: openQuestions(list, questions), look: checked.look, checked: true, guarded, ...base };
  }
  const { list, at, all: every } = joinReading(before, checked, kept);
  // a conferência só viu as fotos novas: o segundo preço de um item antigo se pergunta aqui
  const had = new Map(before.items.map((r) => [r.key, r]));
  const twoPrices = list.items.filter((r) => r.alt && had.has(r.key) && had.get(r.key)!.alt !== r.alt);
  const older = photoDoubts({ items: twoPrices, groups: [] }, { hints: [], kind }).questions.filter((q) => q.kind === "price").slice(0, 2);
  return { ...list, questions: [...older, ...openQuestions(list, questions.flatMap((q) => moveQuestion(q, at, every) ?? []))].slice(0, MAX_QUESTIONS), look: photoDoubts(list, { kind }).look, checked: true, guarded, ...base };
}

async function checkReading(body: string, signal: AbortSignal): Promise<PhotoCheck | null> {
  try {
    const { ok, json } = await post<PhotoCheck>("/api/product-photo/conferir", body, signal, CHECK_WAIT);
    return ok && Array.isArray(json?.items) && Array.isArray(json.groups) && Array.isArray(json.questions) && Array.isArray(json.look) ? (json as PhotoCheck) : null;
  } catch {
    return null;
  }
}

/** A pergunta com as chaves que a lista juntada usa; null = fala de um item que a pessoa já tinha. `at` = só o que é novo; `all` = tudo */
function moveQuestion(q: PhotoQuestion, at: ReadonlyMap<string, string>, all: ReadonlyMap<string, string>): PhotoQuestion | null {
  const to = (k: string) => all.get(k) ?? k;
  if ([q.about.row, q.about.group].some((k) => k != null && !at.has(k))) return null;
  const effect = (e: PhotoEffect): PhotoEffect => {
    const next: Record<string, unknown> = { ...e };
    for (const k of ["row", "other", "group"]) if (typeof next[k] === "string") next[k] = to(next[k] as string);
    if (Array.isArray(next.rows)) next.rows = (next.rows as string[]).map(to);
    // o grupo que a lista já tinha fica como a pessoa deixou
    if (Array.isArray(next.also)) next.also = (next.also as string[]).flatMap((k) => at.get(k) ?? []);
    return next as PhotoEffect;
  };
  const about = { ...q.about, ...(q.about.row ? { row: to(q.about.row) } : {}), ...(q.about.group ? { group: to(q.about.group) } : {}) };
  return { ...q, id: `${q.id}:${about.row ?? about.group ?? ""}`, about, answers: q.answers.map((a) => ({ ...a, effect: effect(a.effect) })) };
}

/** problema que impede salvar a linha, ou null */
export function rowIssue(row: PhotoRow): string | null {
  if (row.name.replace(/\s+/g, " ").trim().length < 2) return "Nome curto";
  // sob consulta entra sem preço
  if (row.priceType !== "QUOTE") {
    if (!row.price.trim()) return "Falta o preço";
    const v = parseMoney(row.price);
    if (!Number.isFinite(v) || v <= 0 || v > MAX_MONEY_CENTS) return "Preço inválido";
    const promo = row.promo?.trim() ? parseMoney(row.promo) : null;
    if (promo != null && (!Number.isFinite(promo) || promo <= 0)) return "Promoção inválida";
    if (promo != null && promo >= v) return "Promoção maior que o preço";
  }
  if ((row.groups?.length ?? 0) > MAX_OPTION_GROUPS) return `${TOO_MANY_GROUPS}: tire ${row.groups!.length - MAX_OPTION_GROUPS}`;
  return null;
}

/** número da próxima leitura: sai das chaves, porque a lista pode ter voltado do rascunho */
const nextBatch = (keys: readonly string[]) => 1 + Math.max(0, ...keys.map((k) => Number(/^b(\d+)/.exec(k)?.[1] ?? 0)));

/** junta uma leitura nova na lista que o lojista já está conferindo (o que ele corrigiu fica) */
export function mergeRows(current: PhotoRow[], incoming: PhotoRow[]): PhotoRow[] {
  return placeRows(current, incoming, nextBatch(current.map((r) => r.key))).rows;
}

/** `at` = chave da linha lida -> chave da linha da lista que é o mesmo produto */
function placeRows(current: PhotoRow[], incoming: PhotoRow[], batch: number): { rows: PhotoRow[]; at: Map<string, string> } {
  const index = nameIndex(current);
  const at = new Map<string, string>();
  const fresh: PhotoRow[] = [];
  for (const r of incoming) {
    const spot = index.place(r);
    // sem a seção de um dos lados, só o preço diferente mostra que é outro: fica na lista para a pessoa conferir
    const other = spot.match != null && r.price !== "" && parseMoney(r.price) !== parseMoney(spot.match.price);
    // o da lista já espera a loja escolher entre dois preços: o terceiro fica numa linha dele
    const another = other && (spot.byNameOnly || (spot.match!.alt != null && spot.match!.alt !== r.price));
    // linha sem nome (cortado na foto) nunca é a mesma que outra
    if (spot.match && normalize(r.name) && !another) {
      at.set(r.key, spot.match.key);
      continue;
    }
    fresh.push({ ...r, name: another ? withSection(r.name, r.section) : spot.name, key: `b${batch}${r.key}` });
  }
  return { rows: [...current, ...fresh], at };
}

/**
 * O mesmo, com os grupos de adicionais. Grupo igual ao da lista vira um só; o de mesmo nome e mesmas escolhas nos mesmos
 * produtos é o que o lojista já corrigiu (vale o da lista). Grupo novo entra também nos produtos que já estavam nela.
 * Preço novo de um item da lista vira o segundo preço, para a loja escolher; em `kept` (o que ela já corrigiu) não.
 */
export function mergeReading(current: PhotoList, incoming: PhotoList, kept: readonly string[] = []): PhotoList {
  return joinReading(current, incoming, kept).list;
}

/** `at` = chave do que entrou como novo (linha ou grupo) -> chave dele na lista; `all` = também do que já estava nela */
function joinReading(current: PhotoList, incoming: PhotoList, kept: readonly string[] = []): { list: PhotoList; at: Map<string, string>; all: Map<string, string> } {
  const batch = nextBatch([...current.items, ...current.groups].map((x) => x.key));
  const { rows, at } = placeRows(current.items, incoming.items, batch);
  const byKey = new Map(current.items.map((r) => [r.key, r]));
  const to = new Map<string, string>();
  const fresh: PhotoGroup[] = [];
  for (const g of incoming.groups) {
    const matched = incoming.items.filter((r) => r.groups?.includes(g.key)).flatMap((r) => byKey.get(at.get(r.key) ?? "") ?? []);
    const twin = current.groups.find((c) => sameList(c, g, true) || (sameList(c, g, false) && matched.some((r) => r.groups?.includes(c.key))));
    to.set(g.key, twin?.key ?? `b${batch}${g.key}`);
    if (!twin) fresh.push({ ...g, key: `b${batch}${g.key}` });
  }
  const mine = new Set(fresh.map((g) => g.key));
  const keys = (r: PhotoRow) => [...new Set((r.groups ?? []).flatMap((k) => to.get(k) ?? []))];
  const extra = new Map<string, string[]>();
  for (const r of incoming.items) if (at.has(r.key)) extra.set(at.get(r.key)!, [...(extra.get(at.get(r.key)!) ?? []), ...keys(r).filter((k) => mine.has(k))]);
  const priced = (r: PhotoRow): PhotoRow => {
    const price = kept.includes(r.key) ? undefined : incoming.items.find((o) => at.get(o.key) === r.key && o.price && ![r.price, r.promo, r.alt].includes(o.price))?.price;
    if (!price) return r;
    if (r.priceType === "QUOTE") return { ...r, unsure: true };
    return r.price ? { ...r, alt: price, unsure: true } : { ...r, price, unsure: true };
  };
  /** item que já estava na lista sem foto ganha a da página */
  const shown = (r: PhotoRow): PhotoRow => {
    const photo = r.photo ?? incoming.items.find((o) => o.photo && at.get(o.key) === r.key)?.photo;
    return photo ? { ...r, photo } : r;
  };
  const items = rows.map((r) => {
    // linha da lista: o que a pessoa tirou dela não volta, só entra grupo que ela ainda não viu
    if (byKey.has(r.key)) return extra.get(r.key)?.length ? { ...priced(shown(r)), groups: [...new Set([...(r.groups ?? []), ...extra.get(r.key)!])] } : priced(shown(r));
    const { groups: _groups, ...rest } = r;
    void _groups;
    const own = keys(r);
    return own.length ? { ...rest, groups: own } : rest;
  });
  const have = new Set(items.map((r) => r.key));
  const news = incoming.items.filter((r) => !at.has(r.key) && have.has(`b${batch}${r.key}`)).map((r) => [r.key, `b${batch}${r.key}`] as const);
  return { list: { items, groups: [...current.groups, ...fresh] }, at: new Map([...news, ...[...to].filter(([, k]) => mine.has(k))]), all: new Map([...at, ...news, ...to]) };
}

function sameList(a: PhotoGroup, b: PhotoGroup, prices: boolean): boolean {
  if (normalize(a.name) !== normalize(b.name) || a.choices.length !== b.choices.length) return false;
  const list = (g: PhotoGroup) => pricedGroup(g).choices.map((c) => `${normalize(c.name)}${prices ? `:${c.price}` : ""}`).sort().join("|");
  return list(a) === list(b) && (!prices || (a.min === b.min && a.max === b.max));
}

/** O que mandar para salvar, junto das linhas. `answers` = resposta de cada grupo perguntado (matchGroups) */
export function photoAddons(groups: readonly PhotoGroup[], answers: Readonly<Record<string, { into: string; rev?: number } | undefined>> = {}, extra: Pick<PhotoAddons, "remove" | "sure"> = {}): PhotoAddons {
  return { groups: groups.map(({ key, name, min, max, choices }) => ({ key, name, min, max, choices, ...(answers[key] ?? {}) })), ...extra };
}

/** chaves que aparecem mais de uma vez */
export function repeatedKeys(keys: readonly string[]): Set<string> {
  const seen = new Set<string>();
  return new Set(keys.filter((k) => seen.has(k) || !seen.add(k)));
}
