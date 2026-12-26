/*
 * Aviso tocado com o papel saindo: recarregar a página cortaria a impressão no meio. Por isso o service
 * worker (public/sw.js) pede para a própria página abrir o endereço, e só recarrega se ela não responder.
 */

/** Quadros na tela, pelo endereço de cada um */
const boards = new Map<string, (orderId: string) => void>();

/** O quadro já está aberto: a janela do pedido abre nele */
export function onOpenOrder(home: string, open: (orderId: string) => void): () => void {
  boards.set(home, open);
  return () => {
    if (boards.get(home) === open) boards.delete(home);
  };
}

/** Atende os pedidos do service worker. `go` troca de tela sem recarregar */
export function openHere(go: (path: string) => void, sw: EventTarget = navigator.serviceWorker): () => void {
  const listen = (e: Event) => {
    const { data, ports } = e as MessageEvent<{ type?: string; path?: string } | null>;
    if (data?.type !== "vitraa:abrir" || !data.path) return;
    ports[0]?.postMessage(true);
    const to = new URL(data.path, "https://vitraa.invalid");
    const orderId = to.searchParams.get("pedido");
    const open = boards.get(to.pathname);
    if (orderId && open) open(orderId);
    else go(data.path);
  };
  sw.addEventListener("message", listen);
  return () => sw.removeEventListener("message", listen);
}
