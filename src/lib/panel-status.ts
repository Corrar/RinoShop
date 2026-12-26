import { openState } from "./hours";
import { acceptingNow, resumeText, type PauseState } from "./order-pause";
import { panelStatus } from "./store-live";
import { storeZone } from "./store-zone";

type PanelStore = PauseState & { status: string; state: string; openingHours: string };

/**
 * Situação da loja no topo do painel: a pausa dos pedidos vem antes do horário, senão a loja lê "Aberta
 * agora" e esquece que não está recebendo. `takesOrders`: a garagem sem produtos não tem o que pausar.
 */
export function panelStatusNow(store: PanelStore, takesOrders: boolean, now = new Date()) {
  const tz = storeZone(store.state);
  if (store.status !== "ACTIVE" || !takesOrders || acceptingNow(store, now)) return panelStatus(store.status, openState(store.openingHours, now, tz));
  const back = resumeText(store, now, tz);
  return {
    tone: "bg-amber",
    text: "text-amber-deep",
    label: back ? `Pedidos pausados · ${back}` : "Pedidos pausados",
    short: back ? `Pausada · ${back}` : "Pedidos pausados",
  };
}
