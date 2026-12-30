import "server-only";
import type { Prisma } from "@prisma/client";
import type { OptionGroup } from "./cart";
import { db } from "./db";
import { availableNow } from "./stock-return";
import { variantAxes, type Variant } from "./variants";
import { setVariants } from "./variants-server";

/* "Tamanhos e quantidade" ao salvar a peça (app/painel/produtos/actions.ts). Peça com a grade nunca grava
   Product.stock por fora: quem escreve a soma é setVariants. */

type Tx = Prisma.TransactionClient;

const JSON_MAX = 60_000;
function readList(v: FormDataEntryValue | null): unknown[] | null {
  if (typeof v !== "string" || !v || v.length > JSON_MAX) return null;
  try {
    const list: unknown = JSON.parse(v);
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}
const asVariants = (v: FormDataEntryValue | null) => (readList(v)?.filter((x) => x && typeof x === "object" && typeof (x as Variant).s === "string" && typeof (x as Variant).c === "string") as Variant[] | undefined) ?? null;

/** Os grupos de tamanho e de cor chegam num campo próprio e vão na frente dos outros. Sem ele (aba antiga), as opções como vieram */
export function withSentAxes(fd: FormData): FormDataEntryValue | null {
  const [axes, options] = [readList(fd.get("axes")), readList(fd.get("options"))];
  return axes?.length && options ? JSON.stringify([...axes, ...options]) : fd.get("options");
}

/** A grade que a tela mandou. `sent` null = sem o campo, ou a loja ainda não disse quantas tem: não mexe na que existe */
export type SentGrid = { sent: Variant[] | null; before: Variant[] };
export const readGrid = (fd: FormData): SentGrid => {
  const sent = asVariants(fd.get("variants"));
  return { sent: sent?.length ? sent : null, before: asVariants(fd.get("variantsBefore")) ?? [] };
};

export const IN_COMBO = "Esta peça faz parte de um combo. Tire ela do combo antes de contar por tamanho.";
export const NOT_COMBO = "Peça com quantidade por tamanho não pode ser um combo. Cadastre o combo como outra peça.";
/** Peça com a grade não entra em combo: o pedido do combo não pergunta o tamanho. Devolve por que não dá, ou null */
export async function comboRefusal(id: string, grid: SentGrid, partIds: readonly string[]): Promise<string | null> {
  if (grid.sent || (id && (await db.productVariant.count({ where: { productId: id } })))) return NOT_COMBO;
  const part = await db.productVariant.findFirst({ where: { productId: { in: [...partIds] } }, select: { product: { select: { name: true } } } });
  return part ? `“${part.product.name}” tem quantidade por tamanho e não pode entrar em combo. Tire da lista e salve de novo.` : null;
}

export type GridPlan = {
  /** a grade que a tela mandou, a mesma ("keep") ou nenhuma (null) */
  variants: Variant[] | "keep" | null;
  /** a peça já contava por tamanho */
  had: boolean;
  /** vai sair daqui contando */
  counts: boolean;
  /** os grupos de tamanho ou cor passam a ser marcados agora */
  marks: boolean;
};
export async function gridPlan(tx: Tx, id: string, grid: SentGrid, can: boolean, options: unknown, current: unknown = null): Promise<GridPlan> {
  const had = id ? (await tx.productVariant.count({ where: { productId: id } })) > 0 : false;
  const marked = (o: unknown) => Object.values(variantAxes(o)).some(Boolean);
  const variants = !can || !marked(options) ? null : (grid.sent ?? "keep");
  return { variants, had, counts: variants !== null && (variants !== "keep" || had), marks: marked(options) && !marked(current) };
}
export const plainAxes = (options: readonly OptionGroup[]): OptionGroup[] => options.map((g) => ({ ...g, axis: undefined }));

type Choice = { chosen: boolean; opened: boolean | null };
/** Depois de gravar as opções: a grade, a soma e "À venda" (`was` = a peça como estava no banco) */
export async function saveGrid(tx: Tx, id: string, variants: Variant[] | "keep", grid: SentGrid, choice: Choice, was: { available: boolean; stock: number | null } | null) {
  const stock = await setVariants(tx, id, variants, { before: grid.before });
  await tx.product.update({ where: { id }, data: { available: was ? availableNow(choice, was, { stock }) : choice.chosen && stock !== 0 } });
}
