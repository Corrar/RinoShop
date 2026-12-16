/**
 * Janelas de baixo (Sheet) no histórico do navegador: abrir uma janela cria uma entrada, e o
 * Voltar do Android (gesto ou botão) fecha a janela em vez de sair da página. Cada entrada
 * guarda a profundidade da janela (1 = primeira, 2 = uma por cima dela...), então com a
 * sacola e o produto abertos o Voltar fecha só o de cima.
 */

type Hist = { readonly state: unknown; pushState(data: unknown, unused: string): void; back(): void };

const KEY = "vitraaSheet";

/** profundidade da janela dona da entrada atual (0 = página, sem janela) */
export function sheetEntryDepth(state: unknown): number {
  const v = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : 0;
  return typeof v === "number" && v > 0 ? v : 0;
}

/** cria a entrada da janela que abriu; devolve a profundidade dela */
export function pushSheetEntry(h: Hist): number {
  const depth = sheetEntryDepth(h.state) + 1;
  // mantém o estado do Next (árvore da página) na entrada nova; o Next também copia
  const base = h.state && typeof h.state === "object" ? h.state : {};
  h.pushState({ ...base, [KEY]: depth }, "");
  return depth;
}

/** Voltar (popstate): a janela fecha se a entrada dela saiu do topo */
export function shouldCloseOnPop(depth: number, landed: unknown): boolean {
  return sheetEntryDepth(landed) < depth;
}

/** a janela fechou pelo X, arrastando, no fundo ou no Esc: tira a entrada dela, se ainda for a atual */
export function releaseSheetEntry(h: Hist, depth: number) {
  if (sheetEntryDepth(h.state) === depth) h.back();
}
