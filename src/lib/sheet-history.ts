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
/** parâmetros do endereço que abrem uma janela ao carregar */
const REOPEN = ["sacola", "orcamento", "produto"];
/** entrada do cadastro por telas (lib/step-history): não é de janela, e continua valendo depois de recarregar */
const STEPS = "vitraaSteps";

/** profundidade da janela dona da entrada atual (0 = página, sem janela) */
export function sheetEntryDepth(state: unknown): number {
  const v = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : 0;
  return typeof v === "number" && v > 0 ? v : 0;
}

/** profundidade da entrada atual quando ela é das etapas de um formulário (0 = é a página ou uma janela) */
export function stepsEntryDepth(state: unknown): number {
  return state && typeof state === "object" && (state as Record<string, unknown>)[STEPS] ? sheetEntryDepth(state) : 0;
}

/** cria a entrada da janela que abriu; devolve a profundidade dela */
export function pushSheetEntry(h: Hist, { steps = false }: { steps?: boolean } = {}): number {
  const depth = sheetEntryDepth(h.state) + 1;
  // mantém o estado do Next (árvore da página) na entrada nova; o Next também copia
  const base: Record<string, unknown> = h.state && typeof h.state === "object" ? { ...h.state, [KEY]: depth } : { [KEY]: depth };
  if (steps) base[STEPS] = true;
  else delete base[STEPS];
  h.pushState(base, "");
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
 * `step`: a janela tem passos; volta um e responde true, ou false no primeiro (aí ela fecha).
 */
export function popOutcome(depth: number, landed: unknown, opts: { busy: boolean; samePage: boolean; step?: () => boolean }): "stay" | "close" | "hold" {
  if (!shouldCloseOnPop(depth, landed)) return "stay";
  return opts.samePage && (opts.busy || opts.step?.()) ? "hold" : "close";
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

/** Uma janela aberta: a profundidade da entrada dela (0 = ainda não tem, ou o Voltar já a tirou) */
type Entry = { current: number };

/** As janelas abertas na página e o que falta acertar no histórico por causa das que fecharam */
type Windows = {
  open: Entry[];
  /** entradas de janelas já fechadas, ainda no histórico; `top`: a profundidade da última delas */
  spare: number;
  top: number;
  /** fechou por um link tocado: ninguém volta no histórico nesta hora */
  leaving: boolean;
  /** o navegador está voltando: quem abrir agora espera ele chegar */
  arriving: (() => void)[] | null;
  /** confere se sobrou entrada sem janela (sweepOrphans) */
  sweep?: () => void;
};

const byHistory = new WeakMap<object, Windows>();

function windowsOf(win: Window): Windows {
  let w = byHistory.get(win.history);
  if (!w) byHistory.set(win.history, (w = { open: [], spare: 0, top: 0, leaving: false, arriving: null }));
  return w;
}

const topOf = (w: Windows) => Math.max(0, ...w.open.map((e) => e.current));

/** marca a entrada atual de novo: ao atualizar a página (router.refresh) o Next a reescreve sem a marca */
function remark(h: Hist, depth: number) {
  if (depth && sheetEntryDepth(h.state) !== depth) h.replaceState?.({ ...(h.state as object), [KEY]: depth }, "");
}

function enter(w: Windows, h: Hist): number {
  // outra janela fechou neste mesmo toque: fica com a entrada dela
  if (w.spare) return w.top - --w.spare;
  remark(h, topOf(w));
  return pushSheetEntry(h);
}

/** o navegador avisa em poucos milissegundos; isto só não deixa ninguém esperando se ele não avisar */
const GIVE_UP_MS = 1500;

/** volta `n` entradas; quem abrir no meio do caminho entra quando ele chegar */
function goBack(w: Windows, n: number, win: Window) {
  const waiting: (() => void)[] = (w.arriving = []);
  const arrived = () => {
    win.removeEventListener("popstate", arrived);
    win.clearTimeout(late);
    // depois que todo mundo ouviu este Voltar
    win.setTimeout(() => {
      if (w.arriving === waiting) w.arriving = null;
      waiting.forEach((enterNow) => enterNow());
      w.sweep?.();
    }, 0);
  };
  const late = win.setTimeout(arrived, GIVE_UP_MS);
  win.addEventListener("popstate", arrived);
  if (n === 1) win.history.back();
  else win.history.go(-n);
}

/**
 * Segura o Voltar do Android enquanto algo está aberto por cima da página: o que abriu ganha uma
 * entrada no histórico (por cima da folha, se houver uma), e o Voltar chama `onBack` em vez de sair.
 * Devolve como parar de ouvir; quem chama tira a entrada ao fechar. Numa janela, use useBackToClose
 * (components/ui), que faz tudo.
 */
export function holdBack(entry: Entry, onBack: () => void, win: Window = window, busy: () => boolean = () => false, step?: () => boolean): () => void {
  const w = windowsOf(win);
  const page = win.location?.pathname;
  let stopped = false;
  let coming = false;
  const start = () => {
    if (stopped) return;
    // em modo estrito o efeito roda duas vezes: não cria a entrada de novo
    if (!entry.current || sheetEntryDepth(win.history.state) !== entry.current) entry.current = enter(w, win.history);
    w.open.push(entry);
  };
  const forget = () => void (w.open = w.open.filter((e) => e !== entry));
  if (w.arriving) w.arriving.push(start);
  else start();
  const onPop = () => {
    if (!w.open.includes(entry)) return;
    if (coming) {
      coming = false;
      return remark(win.history, entry.current);
    }
    const outcome = popOutcome(entry.current, win.history.state, { busy: busy(), samePage: win.location?.pathname === page, step });
    if (outcome === "stay") return;
    if (outcome === "hold") {
      // a entrada da janela ainda está logo à frente: volta para ela, sem criar outra
      coming = true;
      return win.history.forward();
    }
    // o próprio Voltar já tirou a entrada
    forget();
    entry.current = 0;
    onBack();
  };
  win.addEventListener("popstate", onPop);
  return () => {
    stopped = true;
    forget();
    win.removeEventListener("popstate", onPop);
  };
}

/**
 * Janela aberta: segura o Voltar. Devolve como avisar que ela fechou, seja por onde for (X, fundo, Esc,
 * arrasto, o próprio Voltar, a página que trocou). A entrada dela só sai logo depois, uma vez para todas
 * as que fecharam juntas: voltar no meio do toque fechava também a janela que estava abrindo.
 * `navigating`: um link foi tocado, e a página nova fica no lugar da janela (o Voltar cancelaria a ida).
 */
export function holdWindow(onBack: () => void, { busy, step }: { busy?: () => boolean; step?: () => boolean } = {}, win: Window = window) {
  const entry: Entry = { current: 0 };
  const from = win.location.href;
  const w = windowsOf(win);
  const stop = holdBack(entry, onBack, win, busy, step);
  /** a página já é outra, e a entrada atual é dela */
  const moved = (depth: number) => win.location.href !== from && sheetEntryDepth(win.history.state) < depth;
  return ({ navigating = false }: { navigating?: boolean } = {}) => {
    const depth = entry.current;
    const top = Math.max(depth, topOf(w));
    stop();
    entry.current = 0;
    if (!depth) return;
    // a de baixo fechou primeiro: as de cima descem um lugar
    for (const e of w.open) if (e.current > depth) e.current--;
    if (moved(depth)) return;
    if (navigating || w.leaving) {
      releaseSheetEntry(win.history, depth, { navigating: true });
      if (!w.leaving) win.setTimeout(() => (w.leaving = false), 0);
      w.leaving = true;
      w.spare = 0;
      return;
    }
    if (w.spare++) return;
    w.top = top;
    win.setTimeout(() => {
      const n = w.spare;
      w.spare = 0;
      if (n && !moved(w.top)) goBack(w, n, win);
    }, 0);
  };
}

/**
 * Faz `go` depois que as janelas que acabaram de fechar tiraram as entradas delas. Para o formulário que salva e troca de
 * página: um Voltar no meio do envio fazia o Next descartar a ida, e a tela ficava parada como se nada tivesse sido salvo.
 */
export function afterWindows(go: () => void, win: Window = window) {
  const w = windowsOf(win);
  const ready = () => void (w.arriving ? w.arriving.push(go) : go());
  // na vez seguinte à de quem fechou, que é quando ele começa a voltar. Fechou no mesmo toque (o React tira a janela só
  // depois dele): a volta ainda está na fila, então espera mais uma vez
  win.setTimeout(() => (w.spare ? win.setTimeout(ready, 0) : ready()), 0);
}

/** Entrada de janela sem janela: `open` é a profundidade da última que está aberta */
export function orphanEntry(state: unknown, open: number): boolean {
  return sheetEntryDepth(state) > open && !(state as Record<string, unknown>)[STEPS];
}

/**
 * Recarregar, ou voltar de um link, cai na entrada de uma janela que não existe mais, e o Voltar seguinte
 * não fazia nada: volta sozinho até a página. Uma vez no app inteiro (NavProgress). Devolve como parar.
 */
export function sweepOrphans(win: Window = window): () => void {
  const w = windowsOf(win);
  // recarregou para uma versão nova com a janela aberta: o pedido de abrir de novo está no endereço desta
  // entrada, então ela vira a página em vez de sair (reloadIfNewVersion)
  if (orphanEntry(win.history.state, topOf(w)) && REOPEN.some((k) => new URL(win.location.href).searchParams.has(k))) {
    const { [KEY]: _, ...page } = win.history.state as Record<string, unknown>;
    win.history.replaceState(page, "");
  }
  // depois das janelas, que ouvem o mesmo Voltar
  const check = () =>
    void win.setTimeout(() => {
      if (!w.spare && !w.arriving && orphanEntry(win.history.state, topOf(w))) goBack(w, 1, win);
    }, 0);
  w.sweep = check;
  check();
  win.addEventListener("popstate", check);
  return () => {
    w.sweep = undefined;
    win.removeEventListener("popstate", check);
  };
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
