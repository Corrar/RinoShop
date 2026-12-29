"use server";

import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";

/** Só esta chave muda, na loja da sessão. As mesmas páginas que o formulário de Minha loja atualiza */
async function setOnRequest(on: boolean): Promise<{ ok: true }> {
  const { store } = await requireMerchant();
  await db.store.update({ where: { id: store.id }, data: { catalogOnRequest: on } });
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  revalidatePath("/");
  return { ok: true };
}

/** "Mostrar só o cardápio", na revisão da loja: desliga "Produtos sob consulta" */
export async function turnOffOnRequest(): Promise<{ ok: true }> {
  return setOnRequest(false);
}

/** "Desfazer": liga de novo */
export async function undoOffOnRequest(): Promise<{ ok: true }> {
  return setOnRequest(true);
}
