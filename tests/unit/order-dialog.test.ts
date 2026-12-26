import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dropOpenParam } from "@/components/painel/back-to-close";
import { reveal } from "@/components/painel/order-dialog";
import { holdWindow } from "@/lib/sheet-history";
import { FOCUSABLE, wrapFocus } from "@/components/ui/use-modal";

const source = readFileSync(join(__dirname, "../../src/components/painel/order-dialog.tsx"), "utf8");

describe("perguntas de cancelar e de apagar dentro do pedido", () => {
  it("nascem abaixo da área visível: a tela rola até elas e o foco vai junto", () => {
    const calls: unknown[] = [];
    const box = { focus: (o: unknown) => calls.push(["foco", o]), scrollIntoView: (o: unknown) => calls.push(["rola", o]) };
    reveal(box as unknown as HTMLElement);
    expect(calls).toEqual([
      ["foco", { preventScroll: true }],
      ["rola", { block: "nearest", behavior: "smooth" }],
    ]);
    // o React chama com null quando a pergunta fecha
    expect(() => reveal(null)).not.toThrow();
  });
  it("só ao aparecer: ref criada a cada render puxava a tela de volta a cada 5 segundos", () => {
    expect(source.match(/ref=\{reveal\}/g)).toHaveLength(2);
    expect(source).not.toMatch(/ref=\{\(?\w*\)?\s*=>/);
  });
});

/** janela de mentira: o Voltar tira a entrada do topo e avisa, como no navegador */
function browser(address = "/painel/pedidos") {
  const entries: { state: unknown; url: string }[] = [
    { state: null, url: "/painel" },
    { state: { __NA: true }, url: address },
  ];
  const top = () => entries[entries.length - 1];
  const win = Object.assign(new EventTarget(), {
    location: {
      get href() {
        return `https://vitraa.com.br${top().url}`;
      },
    },
    history: {
      get state() {
        return top().state;
      },
      pushState: (state: unknown) => void entries.push({ state, url: top().url }),
      // como o do Next: sem o __NA de quem chama, ele aprende o endereço novo e completa o estado
      replaceState: (state: object | null, _: string, url: string) => {
        if (state && "__NA" in state) throw new Error("o roteador não fica sabendo do endereço novo");
        entries[entries.length - 1] = { state: { ...state, __NA: true }, url };
      },
      back: () => {
        entries.pop();
        win.dispatchEvent(new Event("popstate"));
      },
    },
  });
  return { win: win as unknown as Window, url: () => top().url };
}

describe("o Voltar do celular no quadro de pedidos", () => {
  it("aberto pelo aviso (?pedido=): o endereço fica limpo antes, e voltar ou recarregar não abre de novo", () => {
    const { win, url } = browser("/painel/pedidos?aba=NEW&pedido=abc");
    dropOpenParam(win);
    holdWindow(() => {}, {}, win);
    expect(url()).toBe("/painel/pedidos?aba=NEW");
    win.history.back();
    expect(url()).toBe("/painel/pedidos?aba=NEW");
    // sem o parâmetro, nada a fazer
    dropOpenParam(win);
    expect(url()).toBe("/painel/pedidos?aba=NEW");
  });
});

describe("Tab dentro de uma janela modal", () => {
  const els = ["fechar", "whatsapp", "aceitar"].map((name) => ({ name }) as unknown as HTMLElement);
  const box = { contains: (el: unknown) => el === box || els.includes(el as HTMLElement) } as unknown as HTMLElement;
  const outside = { name: "cartão atrás" } as unknown as HTMLElement;
  const next = (active: HTMLElement | null, back = false) => wrapFocus(box, els, active, back);

  it("links contam (WhatsApp, ligar e mapa do pedido)", () => {
    expect(FOCUSABLE).toContain("a[href]");
  });
  it("dá a volta nas pontas e segue normal no meio", () => {
    expect(next(els[2])).toBe(els[0]);
    expect(next(els[0], true)).toBe(els[2]);
    expect(next(els[1])).toBeNull();
    expect(next(els[1], true)).toBeNull();
  });
  it("recém-aberta o foco está na própria janela: Shift+Tab não vai para a página atrás", () => {
    expect(next(box, true)).toBe(els[2]);
    expect(next(box)).toBeNull();
  });
  it("foco fora dela volta para dentro", () => {
    expect(next(outside)).toBe(els[0]);
    expect(next(null, true)).toBe(els[0]);
  });
});
