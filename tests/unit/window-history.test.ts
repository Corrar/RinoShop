/** Toda janela aberta segura o Voltar do celular do mesmo jeito: uma entrada por janela, e nenhuma parada vazia depois. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { afterWindows, holdWindow, orphanEntry, pushSheetEntry, sheetEntryDepth, sweepOrphans } from "@/lib/sheet-history";

/** navegador de mentira: o histórico anda depois do código e avisa quem escuta (popstate) */
function browser(...urls: string[]) {
  const entries: { url: string; state: Record<string, unknown> }[] = urls.map((url) => ({ url, state: { __NA: true } }));
  let i = entries.length - 1;
  const queue: (() => void)[] = [];
  const heard = new Set<() => void>();
  const travel = (d: number) => {
    if (!entries[i + d]) return;
    i += d;
    for (const l of [...heard]) l();
  };
  const history = {
    get state() {
      return entries[i].state;
    },
    pushState: (state: Record<string, unknown>) => void entries.splice(++i, entries.length, { url: entries[i - 1].url, state }),
    replaceState: (state: Record<string, unknown>) => void (entries[i] = { ...entries[i], state }),
    back: () => void queue.push(() => travel(-1)),
    forward: () => void queue.push(() => travel(1)),
    go: (d: number) => void queue.push(() => travel(d)),
  };
  const win = {
    history,
    location: {
      get href() {
        return `https://vitraa.teste${entries[i].url}`;
      },
      get pathname() {
        return entries[i].url.split("?")[0];
      },
    },
    addEventListener: (_: string, l: () => void) => heard.add(l),
    removeEventListener: (_: string, l: () => void) => heard.delete(l),
    setTimeout: (f: () => void, ms = 0) => {
      // só o que é "logo em seguida" interessa aqui
      if (!ms) queue.push(f);
      return 0;
    },
    clearTimeout: () => {},
  } as unknown as Window;
  const settle = () => {
    for (let f = queue.shift(); f; f = queue.shift()) f();
  };
  return {
    win,
    settle,
    size: () => entries.length,
    url: () => entries[i].url,
    depth: () => sheetEntryDepth(entries[i].state),
    /** quantas entradas ficaram atrás da atual */
    at: () => i,
    press: () => (travel(-1), settle()),
    /** router.refresh(): o Next reescreve a entrada atual sem a marca da janela */
    refresh: () => history.replaceState({ __NA: true }),
    /** replaceState(history.state, "", url): muda o endereço e guarda a marca */
    navigateHere: (url: string) => void (entries[i] = { ...entries[i], url }),
    /** a página nova, por link ou no lugar da atual */
    navigate: (url: string, how: "push" | "replace" = "push") => {
      if (how === "push") i++;
      entries.splice(i, entries.length, { url, state: { __NA: true } });
    },
  };
}

const open = (b: ReturnType<typeof browser>, busy = () => false) => {
  const closed = vi.fn();
  const release = holdWindow(closed, { busy }, b.win);
  return { closed, release };
};

describe("uma janela", () => {
  it("o Voltar fecha a janela e fica na página; o seguinte sai", () => {
    const b = browser("/", "/loja/x");
    const w = open(b);
    b.press();
    expect(w.closed).toHaveBeenCalledTimes(1);
    w.release(); // o React desmonta a janela: não pode voltar mais uma
    b.settle();
    expect(b.url()).toBe("/loja/x");
    b.press();
    expect(b.url()).toBe("/");
  });

  it("fechar pelo X tira a entrada, também quando a página se atualizou com a janela aberta", () => {
    for (const refreshed of [false, true]) {
      const b = browser("/", "/loja/x");
      const w = open(b);
      if (refreshed) b.refresh();
      w.release();
      b.settle();
      expect(b.at(), String(refreshed)).toBe(1);
      expect(w.closed).not.toHaveBeenCalled();
    }
  });

  it("a página trocou com a janela aberta: não volta, sairia da página nova", () => {
    for (const how of ["push", "replace"] as const) {
      const b = browser("/", "/loja/x");
      const w = open(b);
      b.navigate("/termos", how);
      w.release();
      b.settle();
      expect(b.url()).toBe("/termos");
    }
  });

  it("salvar logo depois de fechar espera a entrada sair: o Voltar no meio cancelaria a ida para a página seguinte", () => {
    const b = browser("/", "/painel/produtos/x");
    const w = open(b);
    const sent = vi.fn(() => expect([b.at(), b.depth()]).toEqual([1, 0]));
    w.release();
    afterWindows(sent, b.win);
    expect(sent).not.toHaveBeenCalled();
    b.settle();
    expect(sent).toHaveBeenCalledTimes(1);
    // o toque fecha a janela e já pede a ida: no React a janela só some depois do toque
    const late = open(b);
    afterWindows(sent, b.win);
    late.release();
    b.settle();
    expect(sent).toHaveBeenCalledTimes(2);
    // sem janela nenhuma, segue na hora
    afterWindows(sent, b.win);
    b.settle();
    expect(sent).toHaveBeenCalledTimes(3);
  });

  it("link tocado dentro dela: não volta (cancelaria a ida) e a página nova fica no lugar da janela", () => {
    const b = browser("/", "/loja/x");
    const w = open(b);
    w.release({ navigating: true });
    b.settle();
    expect(b.at()).toBe(2);
    expect(b.depth()).toBe(0);
    b.navigate("/termos", "replace");
    b.press();
    expect(b.url()).toBe("/loja/x");
    b.press();
    expect(b.url()).toBe("/");
  });

  it("enviando: o Voltar não fecha, quantas vezes for, e depois de enviar volta a fechar", () => {
    const b = browser("/", "/loja/x");
    let busy = true;
    const w = open(b, () => busy);
    // a página pode se atualizar no meio e apagar a marca: segura do mesmo jeito
    b.refresh();
    b.press();
    b.press();
    expect(w.closed).not.toHaveBeenCalled();
    expect(b.at()).toBe(2);
    busy = false;
    b.press();
    expect(w.closed).toHaveBeenCalledTimes(1);
  });

  it("modo estrito do React (abre, fecha e abre de novo): uma entrada só", () => {
    const b = browser("/", "/loja/x");
    open(b).release();
    const w = open(b);
    b.settle();
    expect([b.at(), b.size()]).toEqual([2, 3]);
    b.press();
    expect(w.closed).toHaveBeenCalledTimes(1);
    expect(b.at()).toBe(1);
  });
});

describe("mais de uma janela", () => {
  it("empilhadas: cada Voltar fecha só a de cima", () => {
    const b = browser("/", "/loja/x");
    const product = open(b);
    const info = open(b);
    b.press();
    expect([product.closed.mock.calls.length, info.closed.mock.calls.length]).toEqual([0, 1]);
    info.release();
    b.press();
    expect(product.closed).toHaveBeenCalledTimes(1);
    expect(b.url()).toBe("/loja/x");
  });

  it("a página se atualizou com a de baixo aberta: a de cima ainda é a única que fecha", () => {
    const b = browser("/", "/painel/pedidos");
    const below = open(b);
    b.refresh();
    const top = open(b);
    b.press();
    expect(top.closed).toHaveBeenCalledTimes(1);
    expect(below.closed).not.toHaveBeenCalled();
  });

  it("uma fecha e outra abre no mesmo toque (prévia e recorte da foto): a nova fica aberta, no mesmo lugar", () => {
    const b = browser("/", "/painel/trabalhos/novo");
    const preview = open(b);
    preview.release();
    const crop = open(b);
    b.settle();
    expect(crop.closed).not.toHaveBeenCalled();
    expect(b.at()).toBe(2);
    b.press();
    expect(crop.closed).toHaveBeenCalledTimes(1);
    expect(b.url()).toBe("/painel/trabalhos/novo");
  });

  it("as duas fecham no mesmo toque: não sobra nenhuma parada", () => {
    const b = browser("/", "/loja/x");
    const [a, c] = [open(b), open(b)];
    a.release();
    c.release();
    b.settle();
    expect(b.at()).toBe(1);
  });

  it("a de baixo fecha com a de cima aberta: a de cima continua, e um Voltar a fecha", () => {
    const b = browser("/", "/loja/x");
    const [below, top] = [open(b), open(b)];
    below.release();
    b.settle();
    expect(top.closed).not.toHaveBeenCalled();
    b.press();
    expect(top.closed).toHaveBeenCalledTimes(1);
    expect(b.at()).toBe(1);
  });

  it("abrir outra antes de o navegador terminar de voltar: a nova não é fechada pela volta da primeira", () => {
    const b = browser("/", "/loja/x");
    const steps: (() => void)[] = [];
    // segura o histórico no meio do caminho
    const first = open(b);
    b.win.history.back = () => void steps.push(() => b.press());
    first.release();
    b.settle();
    const second = open(b);
    steps[0]();
    b.settle();
    expect(second.closed).not.toHaveBeenCalled();
    expect([b.at(), b.depth()]).toEqual([2, 1]);
  });
});

describe("entrada que ficou sem janela (recarregou, ou voltou de um link)", () => {
  it("é a que tem a marca e nenhuma janela aberta naquela altura", () => {
    expect(orphanEntry({ vitraaSheet: 1 }, 0)).toBe(true);
    expect(orphanEntry({ vitraaSheet: 1 }, 1)).toBe(false);
    expect(orphanEntry({ vitraaSheet: 2 }, 1)).toBe(true);
    expect(orphanEntry({ __NA: true }, 0)).toBe(false);
    expect(orphanEntry(null, 0)).toBe(false);
  });

  it("a do cadastro por telas não conta: quem recarrega no meio continua nela", () => {
    const b = browser("/", "/cadastro/empresa");
    pushSheetEntry(b.win.history, { steps: true });
    expect(orphanEntry(b.win.history.state, 0)).toBe(false);
  });

  it("recarregou com duas janelas abertas: as duas entradas saem, e o primeiro Voltar já sai da página", () => {
    const b = browser("/", "/loja/x");
    pushSheetEntry(b.win.history);
    pushSheetEntry(b.win.history);
    sweepOrphans(b.win);
    b.settle();
    expect([b.url(), b.at()]).toEqual(["/loja/x", 1]);
    b.press();
    expect(b.url()).toBe("/");
  });

  it("não mexe em quem está aberto, nem na janela que segura o Voltar enquanto envia", () => {
    const b = browser("/", "/loja/x");
    sweepOrphans(b.win);
    b.settle();
    let busy = true;
    const w = open(b, () => busy);
    b.press();
    expect([b.at(), b.depth()]).toEqual([2, 1]);
    busy = false;
    w.release();
    b.settle();
    expect(b.at()).toBe(1);
  });

  it("Avançar para a entrada de uma janela já fechada: volta sozinho", () => {
    const b = browser("/", "/loja/x");
    sweepOrphans(b.win);
    b.settle();
    const w = open(b);
    b.press();
    w.release();
    b.win.history.forward();
    b.settle();
    expect([b.at(), b.depth()]).toEqual([1, 0]);
  });
});

describe("recarregou para uma versão nova com a janela aberta", () => {
  it.each(["sacola=1", "orcamento=1", "produto=p1"])("a entrada com ?%s fica: é ela que pede para abrir de novo", (ask) => {
    const b = browser("/", "/loja/x");
    pushSheetEntry(b.win.history);
    b.navigateHere(`/loja/x?${ask}`);
    sweepOrphans(b.win);
    b.settle();
    expect([b.url(), b.depth()]).toEqual([`/loja/x?${ask}`, 0]);
    // e a janela que ela abre fecha como qualquer outra
    open(b);
    b.press();
    expect([b.url(), b.depth()]).toEqual([`/loja/x?${ask}`, 0]);
  });
});

describe("toda janela do app usa essa regra", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx$/.test(e.name) ? [join(dir, e.name)] : []));
  /** quem segura o Voltar por estas é a tela que as abre */
  const HELD_BY = {
    "src/components/painel/order-dialog.tsx": "src/components/painel/order-board.tsx",
    "src/components/painel/pause-dialog.tsx": "src/components/painel/order-board.tsx",
  } as Record<string, string>;

  it("quem usa useModal também segura o Voltar", () => {
    const modals = files("src").filter((f) => /\buseModal\(/.test(readFileSync(f, "utf8")));
    expect(modals.length).toBeGreaterThan(5);
    expect(modals.filter((f) => !/\buseBackToClose\(|\bholdBack\(/.test(readFileSync(HELD_BY[f] ?? f, "utf8")))).toEqual([]);
  });
});
