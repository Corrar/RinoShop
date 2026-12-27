import type { PushActions } from "@/components/site/push-toggle";
import { amIWatching, unwatchMyOrder, watchMyOrder } from "./actions";

/** Avisos do pedido: a página dele e a tela de "pedido enviado" usam as mesmas ações */
export const ORDER_PUSH: PushActions = { watching: amIWatching, watch: watchMyOrder, unwatch: unwatchMyOrder, offText: "Avisos deste pedido desligados." };
