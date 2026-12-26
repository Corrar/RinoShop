/**
 * Parâmetro que pede uma ação ao abrir a página (?pedido=, ?sacola=1): devolve o valor e tira do endereço, para
 * voltar, avançar ou recarregar não repetirem a ação. Chame num toque ou num timer: no primeiro efeito da página o
 * Next ainda não escuta o histórico.
 */
export function takeUrlParam(name: string, win: Window = window): string | null {
  const url = new URL(win.location.href);
  const value = url.searchParams.get(name);
  if (value === null) return null;
  url.searchParams.delete(name);
  const state = { ...(win.history.state as Record<string, unknown> | null) };
  // com as chaves do Next, o roteador não fica sabendo do endereço novo e escreve o antigo de volta na próxima ação
  delete state.__NA;
  delete state.__PRIVATE_NEXTJS_INTERNALS_TREE;
  win.history.replaceState(state, "", url.pathname + url.search + url.hash);
  return value;
}

/**
 * Âncora que a página já usou (#p-<id>, #avaliacoes): devolve e tira do endereço. Se ela ficasse, fechar a
 * primeira janela com o Voltar fazia o navegador correr de novo até o lugar dela.
 */
export function takeHash(win: Window = window): string {
  const id = decodeHash(win.location.hash.slice(1));
  if (id) win.history.replaceState(null, "", win.location.pathname + win.location.search);
  return id;
}

/** endereço escrito à mão pode ter um % solto */
function decodeHash(hash: string): string {
  try {
    return decodeURIComponent(hash);
  } catch {
    return "";
  }
}
