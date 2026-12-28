import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Produto que vai para a sacola: remédio com receita e curso não vão */
export const bagWhere = { requiresPrescription: false, course: { equals: Prisma.DbNull } } satisfies Prisma.ProductWhereInput;

/** takesAppOrders para telas que não carregam o cardápio */
export const storeTakesAppOrders = (storeId: string) => db.product.findFirst({ where: { storeId, ...bagWhere }, select: { id: true } }).then(Boolean);

/** Tem agora algo para pôr na sacola? Sem isso nenhum cupom da loja aparece (a regra de activeCouponWhere) */
export const storeHasBagItem = (storeId: string) =>
  db.product.findFirst({ where: { storeId, available: true, ...bagWhere }, select: { id: true } }).then(Boolean);

/** "Produtos sob consulta" sem nada cadastrado: o cliente manda a lista, não monta pedido (com ofertas cadastradas, pede normalmente) */
export const isListOnly = async (store: { id: string; catalogOnRequest: boolean }) =>
  store.catalogOnRequest && !(await db.product.findFirst({ where: { storeId: store.id }, select: { id: true } }));
