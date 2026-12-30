import { describe, expect, it } from "vitest";
import { dropErrors, dropOthers, stackToast } from "@/components/ui/toast";

const t = (id: number, message: string, link?: Parameters<typeof stackToast>[1]["link"]) => ({ id, message, tone: "success" as const, link });
const tell = (n: number) => ({ href: `https://wa.me/${n}`, label: "Avisar pelo WhatsApp", newTab: true, only: true });
const ids = (list: { id: number }[]) => list.map((x) => x.id);

describe("pilha de avisos", () => {
  it("aviso com `only` toma o lugar do anterior: o pedido que já ficou pronto não deixa na tela o botão do aceite", () => {
    const list = stackToast([t(1, "Conexão restabelecida."), t(2, "Pedido #0006 aceito.", tell(1))], t(3, "Pedido #0006: pronto para retirar.", tell(2)));
    expect(ids(list)).toEqual([1, 3]);
  });
  it("os outros links continuam: imprimir de novo não some com o pedido seguinte", () => {
    const print = { href: "/comanda", label: "Imprimir pelo sistema", newTab: true };
    expect(ids(stackToast([t(1, "a", print)], t(2, "b", tell(1))))).toEqual([1, 2]);
    expect(ids(stackToast([t(1, "a", print)], t(2, "b", print)))).toEqual([1, 2]);
  });
  it("mensagem igual não se empilha, só o último Desfazer vale e ficam três no máximo", () => {
    expect(ids(stackToast([t(1, "igual")], t(2, "igual")))).toEqual([2]);
    const undo = { label: "Desfazer", run: () => {} };
    expect(ids(stackToast([t(1, "a", undo)], t(2, "b", undo)))).toEqual([2]);
    expect(ids(stackToast([t(1, "a"), t(2, "b"), t(3, "c")], t(4, "d")))).toEqual([2, 3, 4]);
  });
  it("trocou o tamanho que acabou: o aviso vermelho dele sai, os outros ficam", () => {
    expect(ids(dropErrors([{ ...t(1, "O tamanho M acabou."), tone: "error" }, t(2, "Item na sacola")]))).toEqual([2]);
  });
  it("abrir outro pedido tira o botão do cliente anterior; o do mesmo pedido, os erros e o resto ficam", () => {
    const list = [t(1, "Sem conexão."), t(2, "Pedido apagado.", { label: "Desfazer", run: () => {} }), t(3, "Pedido #0102 aceito.", { ...tell(1), of: "a" }), t(4, "a", { href: "/comanda", label: "Imprimir pelo sistema" })];
    expect(ids(dropOthers(list, "b"))).toEqual([1, 2, 4]);
    expect(ids(dropOthers(list, "a"))).toEqual([1, 2, 3, 4]);
  });
});
