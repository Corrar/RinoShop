import "server-only";
import { after } from "next/server";
import { disconnectStore, removeOrdersFromGoogle, syncOrderToGoogle } from "./google-calendar-sync";
import { revokeApple } from "./oauth";
import { notifyOrderStatus } from "./push";
import type { EraseResult } from "./account-deletion";

/** O que vai para fora do banco depois de apagar a conta (roda depois da resposta). */
export function afterErase(res: Extract<EraseResult, { ok: true }>) {
  // o lojista que usa o Google Agenda tinha nome, telefone e endereço no evento: sai de lá também
  if (res.anonymizedOrders.length) after(() => removeOrdersFromGoogle(res.anonymizedOrders));
  // loja fechada: o cliente do pedido cancelado fica sabendo, o atendimento sai da agenda e
  // o acesso do Vitraa à conta Google da loja é desfeito
  if (res.cancelledOrders.length) after(() => Promise.all(res.cancelledOrders.map((id) => notifyOrderStatus(id))).then(() => undefined));
  if (res.closedStores.length || res.cancelledOrders.length)
    after(async () => {
      for (const id of res.cancelledOrders) await syncOrderToGoogle(id);
      for (const id of res.closedStores) await disconnectStore(id);
    });
  // exigência da Apple: revogar o "Entrar com a Apple" de quem apagou a conta
  if (res.appleTokens.length) after(() => Promise.all(res.appleTokens.map((t) => revokeApple(t))).then(() => undefined));
}
