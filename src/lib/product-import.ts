import { PRODUCT_DESCRIPTION_MAX } from "./multiline";
import { parseMoney } from "@/lib/format";
import type { Measure } from "@/lib/measure";
import { normalize } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";

/** Linha pronta para virar produto (preços em centavos) */
export type ImportRow = {
  line: number;
  name: string;
  price: number;
  promoPrice: number | null;
  /** a planilha tem a coluna de promoção nessa linha; sem ela, a promoção atual fica como está */
  promoGiven: boolean;
  description: string;
  section: string;
  /** só o cadastro por foto preenche daqui para baixo; a planilha não usa. QUOTE = "sob consulta" (price 0) */
  priceType?: "FIXED" | "FROM" | "QUOTE";
  /** serve quantas pessoas */
  serves?: number;
  /** vendido por kg, litro…: `price` é o de 1 unidade da medida */
  measure?: Measure;
  /** prazo de encomenda, em dias */
  leadDays?: number;
};
export type ImportIssue = { line: number; message: string };
export type ImportResult = { rows: ImportRow[]; issues: ImportIssue[]; hasHeader: boolean };

export const IMPORT_MAX_ROWS = 500;

/** Seção das linhas que vieram sem seção; o cliente lê esse nome na página da loja */
export const importSection = (kind: StoreKind) => (catalogWord(kind) === "cardápio" ? "Cardápio" : "Catálogo");

/** "Pronto: 25 itens novos, 1 atualizado e 4 grupos de adicionais." `groups` = nomes dos grupos salvos junto (só a foto) */
export function importText({ created, updated, cut, kept = 0, groups = [] }: { created: number; updated: number; cut: number; kept?: number; groups?: readonly string[] }, max: number | null): string {
  const parts = [
    created && (created === 1 ? "1 item novo" : `${created} itens novos`),
    updated && `${updated}${created ? "" : updated === 1 ? " item" : " itens"} ${updated === 1 ? "atualizado" : "atualizados"}`,
    groups.length && (groups.length === 1 ? `o grupo “${groups[0]}”` : `${groups.length} grupos de adicionais`),
  ].filter((p): p is string => !!p);
  const what = created || updated ? (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : parts[0]) : groups.length ? `${parts[0]} ${groups.length === 1 ? "foi salvo" : "salvos"}` : "nada mudou";
  return [
    `Pronto: ${what}.`,
    cut && `${cut} ${cut === 1 ? "ficou" : "ficaram"} de fora pelo limite do seu plano (${max} produtos).`,
    kept && `${kept} com preço por quantidade, medida ou sabor ${kept === 1 ? "ficou" : "ficaram"} com o preço de antes: mude dentro do item.`,
  ].filter(Boolean).join(" ");
}

type Col = "name" | "price" | "promoPrice" | "description" | "section";
const ALIASES: Record<Col, string[]> = {
  name: ["nome", "produto", "item", "nome do produto", "titulo", "name"],
  price: ["preco", "valor", "preco normal", "preco (r$)", "valor (r$)", "price"],
  promoPrice: ["promocao", "preco promocional", "promo", "preco promo", "preco com desconto", "oferta"],
  description: ["descricao", "detalhes", "ingredientes", "obs", "description"],
  section: ["secao", "categoria", "grupo", "tipo", "section"],
};
/** Ordem usada quando a planilha não tem cabeçalho */
const DEFAULT_ORDER: Col[] = ["name", "price", "description", "section", "promoPrice"];

/**
 * Texto do arquivo na codificação em que foi salvo. O Excel em português grava o CSV em Windows-1252 e o
 * "Texto Unicode" em UTF-16; lidos como UTF-8, os acentos viravam lixo.
 */
export function decodeSheet(file: ArrayBuffer): string {
  const bytes = new Uint8Array(file);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Detecta o separador: tab (colado do Excel/Sheets), ";" (CSV do Excel BR) ou "," */
function delimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 10).join("\n");
  const count = (c: string) => sample.split(c).length - 1;
  if (count("\t") > 0) return "\t";
  return count(";") >= count(",") && count(";") > 0 ? ";" : ",";
}

/** CSV com aspas ("a, b" e "" para aspas dentro do campo) */
export function parseDelimited(text: string, sep = delimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}

function headerMap(cells: string[]): Partial<Record<Col, number>> | null {
  const map: Partial<Record<Col, number>> = {};
  cells.forEach((raw, i) => {
    const h = normalize(raw).replace(/\s+/g, " ").trim();
    for (const col of Object.keys(ALIASES) as Col[])
      if (map[col] == null && ALIASES[col].includes(h)) map[col] = i;
  });
  return map.name != null && map.price != null ? map : null;
}

const money = (v: string) => {
  if (!v) return null;
  const cents = parseMoney(v);
  return Number.isFinite(cents) ? cents : Number.NaN;
};

/**
 * Lê uma planilha colada (ou CSV) e devolve produtos válidos + problemas por linha.
 * Aceita cabeçalho em português em qualquer ordem; sem cabeçalho usa
 * nome, preço, descrição, seção, preço promocional.
 */
export function parseProductSheet(text: string, defaultSection = "Cardápio"): ImportResult {
  const table = parseDelimited(text.replace(/^﻿/, ""));
  const issues: ImportIssue[] = [];
  const rows: ImportRow[] = [];
  if (!table.length) return { rows, issues, hasHeader: false };
  const header = headerMap(table[0]);
  const map = header ?? Object.fromEntries(DEFAULT_ORDER.map((c, i) => [c, i]));
  const body = header ? table.slice(1) : table;
  const offset = header ? 2 : 1;
  const seen = new Set<string>();

  body.forEach((cells, idx) => {
    const line = idx + offset;
    if (rows.length >= IMPORT_MAX_ROWS) {
      if (rows.length === IMPORT_MAX_ROWS && !issues.some((i) => i.line === -1))
        issues.push({ line: -1, message: `Só as primeiras ${IMPORT_MAX_ROWS} linhas são importadas por vez.` });
      return;
    }
    const get = (c: Col) => (map[c] != null ? (cells[map[c]!] ?? "") : "");
    const has = (c: Col) => map[c] != null && map[c]! < cells.length;
    const name = get("name").replace(/\s+/g, " ").slice(0, 80);
    if (!name) return issues.push({ line, message: "Sem nome — linha ignorada." });
    if (name.length < 2) return issues.push({ line, message: `“${name}”: nome curto demais.` });
    const price = money(get("price"));
    if (price == null || Number.isNaN(price) || price <= 0)
      return issues.push({ line, message: `“${name}”: preço inválido (${get("price") || "vazio"}). Use 12,90.` });
    if (price > 10_000_000) return issues.push({ line, message: `“${name}”: preço alto demais.` });
    let promoPrice = money(get("promoPrice"));
    if (promoPrice != null && (Number.isNaN(promoPrice) || promoPrice <= 0 || promoPrice >= price)) {
      issues.push({ line, message: `“${name}”: promoção ignorada (precisa ser menor que o preço).` });
      promoPrice = null;
    }
    const key = normalize(name);
    if (seen.has(key)) return issues.push({ line, message: `“${name}” repetido na planilha — mantida a primeira.` });
    seen.add(key);
    rows.push({
      line,
      name,
      price,
      promoPrice,
      promoGiven: has("promoPrice"),
      description: get("description").slice(0, PRODUCT_DESCRIPTION_MAX),
      section: get("section").replace(/\s+/g, " ").slice(0, 40) || defaultSection,
    });
  });
  return { rows, issues, hasHeader: Boolean(header) };
}
