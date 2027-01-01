/** Criar > Marcar consulta: a folha abre a cada toque, e não a cada atualização da tela. Roda o React com um documento de mentira. */
import { act, createElement } from "react";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const listen = { addEventListener: () => {}, removeEventListener: () => {} };
let unmount = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  const document = { ...listen, nodeType: 9, activeElement: null };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { ...listen, document, getSelection: () => null, HTMLIFrameElement: class {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("abre a cada pedido do endereço, com a pessoa dele, e uma vez só", async () => {
  const { createRoot } = await import("react-dom/client");
  const { useAsked } = await import("@/components/painel/agenda/use-asked");
  const asks: (string | null)[] = [];
  const visits: string[] = [];
  function Agenda() {
    useAsked((id) => asks.push(id), (id) => visits.push(id));
    return null;
  }
  const box = { ...listen, nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", textContent: "", ownerDocument: document };
  const root = createRoot(box as unknown as HTMLElement);
  unmount = () => act(() => root.unmount());
  const at = async (search: string) => {
    await act(async () => root.render(createElement(SearchParamsContext.Provider, { value: new URLSearchParams(search) }, createElement(Agenda))));
    act(() => void vi.runAllTimers());
  };
  await at("");
  expect(asks).toEqual([]);
  await at("novo=1");
  // a busca de cada minuto redesenha a tela com o mesmo endereço
  await at("novo=1");
  expect(asks).toEqual([null]);
  // a folha abriu e o pedido saiu do endereço; tocar de novo põe de volta
  await at("");
  await at("novo=1");
  await at("");
  await at("novo=1&paciente=ficha-0001");
  expect(asks).toEqual([null, null, "ficha-0001"]);
  // "Remarcar" no Início: a folha daquela consulta
  await at("");
  await at("dia=2027-03-12&abrir=visita-01");
  await at("dia=2027-03-12&abrir=visita-01");
  expect(visits).toEqual(["visita-01"]);
  expect(asks).toHaveLength(3);
});
