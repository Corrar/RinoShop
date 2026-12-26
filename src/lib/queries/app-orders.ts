import "server-only";
import { db } from "@/lib/db";
import { takesAppOrders } from "@/lib/app-orders";

/** takesAppOrders para telas que não carregam o cardápio */
export async function storeTakesAppOrders(storeId: string): Promise<boolean> {
  return takesAppOrders(await db.product.findMany({ where: { storeId }, distinct: ["requiresPrescription"], select: { requiresPrescription: true } }));
}

/** Tem agora algo para pôr na sacola? Sem isso nenhum cupom da loja aparece (a regra de activeCouponWhere) */
export const storeHasBagItem = (storeId: string) =>
  db.product.findFirst({ where: { storeId, available: true, requiresPrescription: false }, select: { id: true } }).then(Boolean);

/** "Produtos sob consulta" sem nada cadastrado: o cliente manda a lista, não monta pedido (com ofertas cadastradas, pede normalmente) */
export const isListOnly = async (store: { id: string; catalogOnRequest: boolean }) =>
  store.catalogOnRequest && !(await db.product.findFirst({ where: { storeId: store.id }, select: { id: true } }));
