/** A busca do Início fechando no histórico do celular: o toque e a rolagem de quem já está na página não se perdem */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepPlace, stayPut } from "@/components/site/keep-place";

/** janela de mentira: `back()` só avisa (popstate) um instante depois, como no navegador */
function browser({ silent = false, scrollY = 0, openedAt = scrollY }: { silent?: boolean; scrollY?: number; openedAt?: number } = {}) {
  const style = { scrollBehavior: "" };
  const win = Object.assign(new EventTarget(), {
    scrollY,
    location: { pathname: "/" },
    document: { documentElement: { style } },
    scrollTo: (o: ScrollToOptions): void => void (win.scrollY = o.top ?? 0),
    requestAnimationFrame: (f: () => void) => setTimeout(f, 16),
    history: {
      back(): void {
        if (silent) return;
        setTimeout(() => {
          win.dispatchEvent(new Event("popstate"));
          // o navegador devolve a rolagem de quando a entrada foi criada
          // com a rolagem suave da página (globals.css), aos poucos: a conferência de logo depois não via
          const arrive = () => void (win.scrollY = openedAt);
          if (style.scrollBehavior === "auto") arrive();
          else setTimeout(arrive, 300);
        }, 10);
      },
    },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (t: number) => clearTimeout(t),
  });
  return win as unknown as Window & { scrollY: number };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("keepPlace: a busca do Início fechou com um toque na página, e a entrada dela ainda vai sair", () => {
  /** link da página: conta quantas vezes abriu (o toque só chega nele se ninguém segurar antes) */
  function link(win: Window) {
    const a = Object.assign(new EventTarget(), { opened: 0 });
    a.addEventListener("click", (e) => void (e.defaultPrevented || a.opened++));
    const click = () => {
      const e = new Event("click", { bubbles: true, cancelable: true });
      let stopped = false;
      e.stopImmediatePropagation = () => void (stopped = true);
      Object.defineProperty(e, "target", { value: a });
      win.dispatchEvent(e); // a janela vê primeiro (captura)
      if (!stopped && !e.defaultPrevented) a.opened++;
    };
    return { a, click };
  }
  beforeEach(() => void vi.stubGlobal("MouseEvent", class extends Event {}));
  /** o toque fecha a busca, e quem segura o Voltar por ela (holdWindow) tira a entrada logo depois */
  const closeWithTap = (win: Window) => {
    keepPlace(win);
    win.history.back();
  };

  it("toque normal: a entrada sai antes do clique, que passa direto", () => {
    const win = browser();
    const { a, click } = link(win);
    closeWithTap(win);
    vi.advanceTimersByTime(60);
    click();
    expect(a.opened).toBe(1);
    vi.advanceTimersByTime(5_000);
    expect(a.opened).toBe(1);
  });

  it("toque rápido em celular lento: o clique chega antes, espera a entrada sair e vale uma vez", () => {
    const win = browser();
    const { a, click } = link(win);
    closeWithTap(win);
    click();
    // abrir agora se perderia: o Voltar larga a página que estava a caminho
    expect(a.opened).toBe(0);
    vi.advanceTimersByTime(10);
    expect(a.opened).toBe(1);
    click();
    expect(a.opened).toBe(2);
  });

  it("era só para rolar a página: nada é aberto, e o próximo toque é normal", () => {
    const win = browser();
    const { a, click } = link(win);
    closeWithTap(win);
    vi.advanceTimersByTime(5_000);
    expect(a.opened).toBe(0);
    click();
    expect(a.opened).toBe(1);
  });

  it("a página tinha sido rolada com a busca aberta: não pula, e o toque cai no cartão certo", () => {
    const win = browser({ scrollY: 420, openedAt: 0 });
    closeWithTap(win);
    vi.advanceTimersByTime(40);
    expect(win.scrollY).toBe(420);
    vi.advanceTimersByTime(1_000);
    expect(win.scrollY).toBe(420);
    // e a rolagem suave da página volta
    expect(win.document.documentElement.style.scrollBehavior).toBe("");
  });

  it("o dedo já começou a rolar a página: não puxa de volta", () => {
    const win = browser({ scrollY: 100, openedAt: 112 });
    closeWithTap(win);
    vi.advanceTimersByTime(40);
    expect(win.scrollY).toBe(112);
  });

  it("o aviso do navegador não veio: o toque não fica preso", () => {
    const win = browser({ silent: true });
    const { a, click } = link(win);
    closeWithTap(win);
    click();
    vi.advanceTimersByTime(3_000);
    expect(a.opened).toBe(1);
    click();
    expect(a.opened).toBe(2);
  });
});

describe("stayPut: a busca do Início fechou pelo Voltar do celular", () => {
  it("a página que rolou com a busca aberta fica onde estava, e em outra página não mexe", () => {
    for (const [page, y] of [["/", 160], ["/loja/x", 0]] as const) {
      const win = browser({ scrollY: 160 });
      stayPut(win);
      // o navegador devolve a rolagem antiga logo depois do aviso
      win.scrollY = 0;
      win.location.pathname = page;
      vi.advanceTimersByTime(40);
      expect(win.scrollY, page).toBe(y);
      expect(win.document.documentElement.style.scrollBehavior).toBe("");
    }
  });
});

describe("ordenar, cidade e busca do Início: o Voltar do Android fecha cada uma", () => {
  const src = (file: string) => readFileSync(`src/components/site/${file}`, "utf8");

  it("ordenar e cidade usam a folha comum, que tem a entrada no histórico", () => {
    for (const file of ["discovery/sort-menu.tsx", "city-picker.tsx"]) {
      expect(src(file), file).toMatch(/<Sheet open=\{/);
      // uma folha própria não teria a entrada
      expect(src(file), file).not.toMatch(/items-end|sheet-up/);
    }
  });

  it("busca do Início: segura o Voltar, o resultado tocado fica no lugar dela e o toque na página não se perde", () => {
    const glass = src("glass-search.tsx");
    for (const call of ["stayPut();\n      close();", "release({ navigating: leaving.current })", "focus ? router.replace : router.push", "keepPlace()"]) {
      expect(glass, call).toContain(call);
    }
  });
});
