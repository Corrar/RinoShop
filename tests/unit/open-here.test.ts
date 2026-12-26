import { afterEach, describe, expect, it, vi } from "vitest";
import { onOpenOrder, openHere } from "@/components/painel/printer/open-here";

/** manda a mensagem do service worker e devolve a resposta da página (undefined = ficou calada) */
function ask(sw: EventTarget, data: unknown): unknown {
  const postMessage = vi.fn();
  sw.dispatchEvent(Object.assign(new Event("message"), { data, ports: [{ postMessage }] }));
  return postMessage.mock.calls[0]?.[0];
}

describe("abrir o aviso sem recarregar a página", () => {
  let stop = () => {};
  afterEach(() => stop());

  it("em outra tela do painel: vai para o pedido pelo app e responde ao service worker", () => {
    const sw = new EventTarget();
    const go = vi.fn();
    stop = openHere(go, sw);
    expect(ask(sw, { type: "vitraa:abrir", path: "/painel/pedidos?pedido=abc" })).toBe(true);
    expect(go.mock.calls).toEqual([["/painel/pedidos?pedido=abc"]]);
  });

  it("com o quadro na tela: a janela do pedido abre nele, sem trocar de página", () => {
    const sw = new EventTarget();
    const [go, open] = [vi.fn(), vi.fn()];
    stop = openHere(go, sw);
    const leave = onOpenOrder("/equipe/loja-a", open);
    expect(ask(sw, { type: "vitraa:abrir", path: "/equipe/loja-a?pedido=abc" })).toBe(true);
    expect(open.mock.calls).toEqual([["abc"]]);
    expect(go).not.toHaveBeenCalled();
    // aviso de outra tela (orçamento) sai do quadro
    ask(sw, { type: "vitraa:abrir", path: "/equipe/loja-a/orcamentos?orcamento=q1" });
    expect(go).toHaveBeenLastCalledWith("/equipe/loja-a/orcamentos?orcamento=q1");
    // saiu do quadro: volta a navegar
    leave();
    ask(sw, { type: "vitraa:abrir", path: "/equipe/loja-a?pedido=abc" });
    expect(open).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenLastCalledWith("/equipe/loja-a?pedido=abc");
  });

  it("não responde a outra mensagem, nem depois de sair da tela", () => {
    const sw = new EventTarget();
    const go = vi.fn();
    const leave = openHere(go, sw);
    expect(ask(sw, { type: "outra", path: "/x" })).toBeUndefined();
    expect(ask(sw, null)).toBeUndefined();
    leave();
    expect(ask(sw, { type: "vitraa:abrir", path: "/painel/pedidos?pedido=abc" })).toBeUndefined();
    expect(go).not.toHaveBeenCalled();
  });
});
