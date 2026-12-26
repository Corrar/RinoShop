/** Teclado das janelas: Esc e Tab só valem na de cima, e o foco volta a quem abriu mesmo quando uma dá lugar a outra. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trapKeys } from "@/components/ui/use-modal";

class El {
  onPage = true;
  offsetParent = {};
  constructor(
    readonly name: string,
    readonly inside: El[] = [],
  ) {}
  focus() {
    doc.activeElement = this;
  }
  contains(el: unknown) {
    return el === this || this.inside.includes(el as El);
  }
  querySelectorAll() {
    return this.inside;
  }
}
let doc: EventTarget & { activeElement: El | null; contains: (el: El | null) => boolean };

beforeEach(() => {
  doc = Object.assign(new EventTarget(), { activeElement: null as El | null, contains: (el: El | null) => Boolean(el?.onPage) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", El);
  vi.stubGlobal("HTMLOptionElement", class {});
});
afterEach(() => vi.unstubAllGlobals());

const press = (key: string, shiftKey = false) => doc.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key, shiftKey }));
const open = (box: El, onEscape = vi.fn()) => ({ onEscape, close: trapKeys(() => box as unknown as HTMLElement, { focus: box as unknown as HTMLElement, onEscape }) });

describe("trapKeys", () => {
  it("entra na janela, o Tab dá a volta nela, e ao fechar o foco volta ao botão", () => {
    const button = new El("abrir");
    button.focus();
    const [a, b] = [new El("a"), new El("b")];
    const w = open(new El("janela", [a, b]));
    expect(doc.activeElement?.name).toBe("janela");
    press("Tab", true);
    expect(doc.activeElement).toBe(b);
    press("Tab");
    expect(doc.activeElement).toBe(a);
    // o foco escapou para a página: volta para dentro, e o Esc continua valendo
    button.focus();
    press("Tab");
    expect(doc.activeElement).toBe(a);
    button.focus();
    press("Escape");
    expect(w.onEscape).toHaveBeenCalledTimes(1);
    w.close();
    expect(doc.activeElement).toBe(button);
  });

  it("uma sobre a outra: o Esc fecha só a de cima", () => {
    const below = open(new El("produto"));
    const top = open(new El("contatos"));
    press("Escape");
    expect([below.onEscape.mock.calls.length, top.onEscape.mock.calls.length]).toEqual([0, 1]);
    top.close();
    press("Escape");
    expect(below.onEscape).toHaveBeenCalledTimes(1);
    below.close();
  });

  it("a prévia dá lugar ao recorte: ela não rouba o foco, e no fim ele volta ao botão da página", () => {
    const button = new El("escolher foto");
    button.focus();
    const adjust = new El("ajustar");
    const preview = open(new El("prévia", [adjust]));
    adjust.focus();
    const cropBox = new El("recorte");
    const crop = open(cropBox);
    adjust.onPage = false;
    preview.close();
    expect(doc.activeElement).toBe(cropBox);
    crop.close();
    expect(doc.activeElement).toBe(button);
  });
});
