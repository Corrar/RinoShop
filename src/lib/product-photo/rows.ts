import { z } from "zod";
import { centsToInput, MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import type { ImportRow } from "@/lib/product-import";
import { normalize } from "@/lib/utils";
import { DEFAULT_SECTION, withSection } from "./names";

/**
 * Linhas do cadastro por foto: o que a IA leu vira uma lista editável (preço em texto,
 * do jeito que o lojista digita) e, na confirmação, o servidor confere tudo de novo.
 */

export const PHOTO_MAX_ROWS = 300;
export type PhotoPriceType = "FIXED" | "FROM";
export type PhotoRow = {
  key: string;
  name: string;
  /** "12,90"; vazio quando a foto não mostra preço */
  price: string;
  priceType: PhotoPriceType;
  description: string;
  section: string;
  /** a IA não teve certeza da leitura: o lojista confere */
  unsure: boolean;
};

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
const cents = (s: string) => {
  const v = parseMoney(s);
  return Number.isFinite(v) && v > 0 && v <= MAX_MONEY_CENTS ? v : null;
};

const aiItem = z.object({
  name: z.string(),
  price: z.string(),
  priceType: z.enum(["FIXED", "FROM", "NONE"]),
  description: z.string(),
  section: z.string(),
  unsure: z.boolean(),
});

/** resposta da ferramenta (lista de produtos) -> linhas editáveis; itens sem sentido saem. `noSection`: ver importSection */
export function cleanPhotoItems(raw: unknown, noSection = DEFAULT_SECTION): PhotoRow[] {
  if (!Array.isArray(raw)) return [];
  /** nome normalizado -> seção normalizada */
  const seen = new Map<string, string>();
  const rows: PhotoRow[] = [];
  for (const it of raw) {
    if (rows.length >= PHOTO_MAX_ROWS) break;
    const p = aiItem.safeParse(it);
    if (!p.success) continue;
    let name = clean(p.data.name, 80);
    const section = clean(p.data.section, 40) || noSection;
    if (name.length < 2) continue;
    // mesmo nome em outra seção (Calabresa da pizza e da esfiha) é outro produto: leva a seção no nome
    const first = seen.get(normalize(name));
    if (first != null && first !== normalize(section)) name = withSection(name, section);
    const key = normalize(name);
    if (seen.has(key)) continue;
    seen.set(key, normalize(section));
    const none = p.data.priceType === "NONE";
    const value = none ? null : cents(p.data.price);
    rows.push({
      key: `r${rows.length}`,
      name,
      price: value == null ? "" : centsToInput(value),
      priceType: p.data.priceType === "FROM" ? "FROM" : "FIXED",
      description: p.data.description.trim().slice(0, 400),
      section,
      // tinha preço escrito, mas não deu para entender: conferir
      unsure: p.data.unsure || (!none && value == null),
    });
  }
  return rows;
}

const sentRows = z
  .array(
    z.object({
      name: z.string(),
      price: z.string(),
      priceType: z.enum(["FIXED", "FROM"]),
      description: z.string(),
      section: z.string(),
    }),
  )
  .max(PHOTO_MAX_ROWS * 2);

/** confere de novo, no servidor, a lista que o navegador mandou para salvar */
export function validatePhotoRows(input: unknown, noSection = DEFAULT_SECTION): { ok: true; rows: ImportRow[] } | { ok: false; message: string } {
  const p = sentRows.safeParse(input);
  if (!p.success) return { ok: false, message: "Lista inválida. Leia as fotos de novo." };
  if (!p.data.length) return { ok: false, message: "Nenhum produto para salvar." };
  if (p.data.length > PHOTO_MAX_ROWS) return { ok: false, message: `Salve no máximo ${PHOTO_MAX_ROWS} produtos por vez.` };
  const seen = new Set<string>();
  const rows: ImportRow[] = [];
  for (const r of p.data) {
    const name = clean(r.name, 80);
    if (name.length < 2) return { ok: false, message: `“${name || "sem nome"}”: nome curto demais.` };
    const price = cents(r.price);
    if (price == null) {
      const v = parseMoney(r.price);
      return {
        ok: false,
        message: Number.isFinite(v) && v > MAX_MONEY_CENTS ? `“${name}”: preço alto demais.` : `“${name}”: falta o preço.`,
      };
    }
    const section = clean(r.section, 40) || noSection;
    // o mesmo nome em outra seção pode ser outro produto: a gravação decide
    const key = `${normalize(name)}|${normalize(section)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      line: rows.length + 1,
      name,
      price,
      promoPrice: null,
      promoGiven: false,
      description: r.description.trim().slice(0, 400),
      section,
      priceType: r.priceType,
    });
  }
  return { ok: true, rows };
}
