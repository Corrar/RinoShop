/**
 * Janelas de baixo (Sheet) no histórico do navegador: abrir uma janela cria uma entrada, e o
 * Voltar do Android (gesto ou botão) fecha a janela em vez de sair da página. Cada entrada
 * guarda a profundidade da janela (1 = primeira, 2 = uma por cima dela...), então com a
 * sacola e o produto abertos o Voltar fecha só o de cima.
 */

type Hist = {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState?(data: unknown, unused: string): void;
  back(): void;
};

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

/**
 * O que fazer com a janela depois de um Voltar: "stay" = a entrada dela continua valendo,
 * "close" = fecha, "hold" = está ocupada (ex.: enviando o pedido) e fica aberta, então quem
 * chama avança de novo no histórico. Se o Voltar já saiu para outra página, não segura.
 */
export function popOutcome(depth: number, landed: unknown, opts: { busy: boolean; samePage: boolean }): "stay" | "close" | "hold" {
  if (!shouldCloseOnPop(depth, landed)) return "stay";
  return opts.busy && opts.samePage ? "hold" : "close";
}

/**
 * A janela fechou pelo X, arrastando, no fundo ou no Esc: tira a entrada dela, se ainda for a atual.
 * Se fechou porque um link dentro dela foi tocado (`navigating`), não volta no histórico: o Voltar
 * do navegador cancelaria a navegação do link no meio (o Next dá prioridade ao popstate). Só tira a
 * marca da entrada, que passa a valer como a página.
 */
export function releaseSheetEntry(h: Hist, depth: number, opts: { navigating?: boolean } = {}) {
  if (sheetEntryDepth(h.state) !== depth) return;
  if (opts.navigating && h.replaceState) {
    const rest = { ...(h.state as Record<string, unknown>) };
    if (depth > 1) rest[KEY] = depth - 1;
    else delete rest[KEY];
    h.replaceState(rest, "");
    return;
  }
  h.back();
}

/** clique num link que leva para outra página deste site, na mesma aba (o Next navega) */
export function isNavigationClick(e: MouseEvent, a: HTMLAnchorElement, origin: string): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return false;
  try {
    return new URL(a.href, origin).origin === origin;
  } catch {
    return false;
  }
}

/**
 * Segura o Voltar do Android enquanto algo está aberto por cima da página: o que abriu ganha uma
 * entrada no histórico (por cima da folha, se houver uma), e o Voltar chama `onBack` em vez de sair.
 * Devolve como parar de ouvir. `entry` guarda a profundidade, para `releaseSheetEntry` ao fechar.
 */
export function holdBack(entry: { current: number }, onBack: () => void, win: Window = window): () => void {
  // em modo estrito o efeito roda duas vezes: não cria a entrada de novo
  if (!entry.current || sheetEntryDepth(win.history.state) !== entry.current) entry.current = pushSheetEntry(win.history);
  const depth = entry.current;
  const onPop = () => {
    if (popOutcome(depth, win.history.state, { busy: false, samePage: true }) === "stay") return;
    entry.current = 0;
    onBack();
  };
  win.addEventListener("popstate", onPop);
  return () => win.removeEventListener("popstate", onPop);
}

/**
 * Link tocado com uma folha aberta. `closes`: o link é desta mesma página, então a folha precisa fechar
 * na hora (a página não troca). `go`: para onde ir, ou null quando já é o endereço da tela.
 */
export function linkOverSheet(href: string, here: { href: string }): { closes: boolean; go: string | null } {
  const to = new URL(href, here.href);
  const now = new URL(here.href);
  const same = to.pathname === now.pathname && to.search === now.search;
  return { closes: to.pathname === now.pathname, go: same && !to.hash ? null : `${to.pathname}${to.search}${to.hash}` };
}
