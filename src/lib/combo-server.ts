import "server-only";
import { db } from "./db";
import { comboEligible, saleRowSelect } from "./combo";
import { unitPrice } from "./cart";

/** Produtos da loja que podem entrar num combo (para o formulário do produto) */
export async function listComboChoices(storeId: string, exceptId?: string) {
  const rows = await db.product.findMany({
    where: { storeId, ...(exceptId ? { id: { not: exceptId } } : {}) },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...saleRowSelect, section: true },
  });
  return rows.filter(comboEligible).map((p) => ({ id: p.id, name: p.name, price: unitPrice(p), section: p.section }));
}
