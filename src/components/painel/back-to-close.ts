/**
 * Tira o ?pedido= do endereço (aberto pelo aviso). Antes de a janela ganhar a entrada dela no histórico:
 * assim nem voltar, nem recarregar, nem a resposta de uma ação abrem o pedido de novo.
 */
export function dropOpenParam(win: Window = window) {
  const url = new URL(win.location.href);
  if (!url.searchParams.has("pedido")) return;
  url.searchParams.delete("pedido");
  // null, e não o estado atual: só assim o Next fica sabendo do endereço novo
  win.history.replaceState(null, "", url.pathname + url.search + url.hash);
}
