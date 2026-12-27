/** Alterações não salvas e um link do app: Cancelar fica na página, sem a tela de carregamento. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askBeforeLeaving } from "@/components/ui/use-unsaved-guard";

class Anchor {
  target = "";
  constructor(public href: string) {}
  hasAttribute() {
    return false;
  }
  closest() {
    return this;
  }
}
const click = (href: string, o: Partial<MouseEvent> = {}) =>
  ({ button: 0, defaultPrevented: false, target: new Anchor(href), preventDefault: vi.fn(), stopImmediatePropagation: vi.fn(), ...o }) as unknown as MouseEvent & {
    preventDefault: ReturnType<typeof vi.fn>;
    stopImmediatePropagation: ReturnType<typeof vi.fn>;
  };

describe("alterações não salvas", () => {
  const sent: string[] = [];
  const confirm = vi.fn();
  beforeEach(() => {
    sent.length = 0;
    confirm.mockReset();
    vi.stubGlobal("HTMLAnchorElement", Anchor);
    vi.stubGlobal("location", new URL("https://vitraa.teste/painel/produtos/novo"));
    vi.stubGlobal("window", { confirm, dispatchEvent: (e: Event) => sent.push(e.type) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("Cancelar: o clique para ali e a navegação anunciada é cancelada", () => {
    confirm.mockReturnValue(false);
    const e = click("https://vitraa.teste/painel/pedidos");
    askBeforeLeaving(e, false);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopImmediatePropagation).toHaveBeenCalled();
    expect(sent).toEqual(["vitraa:nav-cancel"]);
  });

  it("OK: o link segue normalmente", () => {
    confirm.mockReturnValue(true);
    const e = click("https://vitraa.teste/painel/pedidos");
    askBeforeLeaving(e, false);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it("não pergunta para âncora da mesma página, outro site ou nova aba", () => {
    askBeforeLeaving(click("https://vitraa.teste/painel/produtos/novo#fotos"), false);
    askBeforeLeaving(click("https://wa.me/5518"), false);
    askBeforeLeaving(click("https://vitraa.teste/painel/pedidos", { ctrlKey: true }), false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a tela pode dizer com as palavras dela o que se perde", () => {
    confirm.mockReturnValue(true);
    askBeforeLeaving(click("https://vitraa.teste/painel/pedidos"), false, "Ainda estou lendo.");
    askBeforeLeaving(click("https://vitraa.teste/painel/pedidos"), false);
    expect(confirm.mock.calls.map(([text]) => text)).toEqual(["Ainda estou lendo.", expect.stringContaining("alterações não salvas")]);
  });

  it("samePage: outro assunto da mesma tela não pergunta", () => {
    askBeforeLeaving(click("https://vitraa.teste/painel/produtos/novo?secao=fotos"), true);
    expect(confirm).not.toHaveBeenCalled();
    askBeforeLeaving(click("https://vitraa.teste/painel/produtos/novo?secao=fotos"), false);
    expect(confirm).toHaveBeenCalled();
  });
});
