"use server";

import { getCurrentUser } from "@/lib/auth";
import { mailsOrdersTo } from "@/lib/order-status-email";

/** Quem está vendo recebe por e-mail as mudanças dos pedidos da conta? A tela de "pedido enviado" só promete se for verdade */
export async function amIMailed(): Promise<boolean> {
  return mailsOrdersTo((await getCurrentUser())?.id);
}
