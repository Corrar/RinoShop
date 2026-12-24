import "server-only";
import { after } from "next/server";
import { removeOrdersFromGoogle } from "./google-calendar-sync";
import { revokeApple } from "./oauth";
import { finishStoreRemoval } from "./store-removal";
import type { EraseResult } from "./account-deletion";

/** O que vai para fora do banco depois de apagar a conta (roda depois da resposta). */
export function afterErase(res: Extract<EraseResult, { ok: true }>) {
  // o lojista que usa o Google Agenda tinha nome, telefone e endereço no evento: sai de lá também
  if (res.anonymizedOrders.length) after(() => removeOrdersFromGoogle(res.anonymizedOrders));
  // tinha loja: o cliente do pedido cancelado fica sabendo e as contas ligadas a ela (Google,
  // WhatsApp, Instagram) são desconectadas. Todas as lojas da pessoa, não só as fechadas agora
  if (res.storeIds.length) after(() => finishStoreRemoval(res.storeIds, res.cancelledOrders));
  // exigência da Apple: revogar o "Entrar com a Apple" de quem apagou a conta
  if (res.appleTokens.length) after(() => Promise.all(res.appleTokens.map((t) => revokeApple(t))).then(() => undefined));
}
