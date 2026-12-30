/**
 * Medição de visitas: nada do que os pacotes da Vercel entregam ao script dela leva o segredo que está no endereço.
 * Rodam os pacotes de verdade, com um documento de mentira que tem só o que o React pede (a medição não desenha nada).
 */
import { act, createElement } from "react";
import { PathnameContext, PathParamsContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Script = { src: string; dataset: Record<string, string> };
type Call = [string, unknown];
let scripts: Script[];
let unmount: () => void = () => {};

beforeEach(() => {
  scripts = [];
  const listen = { addEventListener: () => {}, removeEventListener: () => {} };
  const document = {
    ...listen,
    nodeType: 9,
    activeElement: null,
    createElement: () => ({ dataset: {}, style: {}, setAttribute: () => {} }),
    head: {
      querySelector: (q: string) => scripts.find((s) => q.includes(s.src)) ?? null,
      appendChild: (s: Script) => scripts.push(s),
    },
  };
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", { ...listen, document, getSelection: () => null, HTMLIFrameElement: class {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

/** abre uma página com a medição ligada e devolve o que chegou ao script: as chamadas dos dois produtos e os atributos */
async function open(pathname: string, params: Record<string, string>) {
  const { createRoot } = await import("react-dom/client");
  const { SiteAnalytics } = await import("@/components/site/site-analytics");
  const box = { nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", textContent: "", ownerDocument: document, addEventListener: () => {} };
  const root = createRoot(box as unknown as HTMLElement);
  unmount = () => act(() => root.unmount());
  const page = createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, createElement(SiteAnalytics));
  await act(async () => root.render(createElement(PathnameContext.Provider, { value: pathname }, createElement(PathParamsContext.Provider, { value: params }, page))));
  const w = window as unknown as { vaq: Call[]; siq: Call[] };
  return { visits: w.vaq ?? [], speed: w.siq ?? [], data: scripts.map((s) => s.dataset) };
}

describe("medição de visitas", () => {
  it.each([
    ["link de criar a senha", "/redefinir-senha/", "[token]", { token: "segredo-do-teste" }],
    ["convite da equipe", "/equipe/entrar/", "[token]", { token: "segredo-do-teste" }],
    ["cartaz de avaliação", "/a/", "[code]", { code: "ab23cd45ef" }],
  ])("%s: a visita conta, sem o segredo em nenhum campo", async (_, base, route, params) => {
    const secret = Object.values(params)[0]!;
    const { visits, speed, data } = await open(base + secret, params as Record<string, string>);
    expect(visits.filter(([name]) => name === "pageview")).toEqual([["pageview", expect.objectContaining({ route: base + route })]]);
    expect(JSON.stringify({ visits, speed, data })).not.toContain(secret);
    // e o endereço que o próprio script lê da barra passa pelo filtro dos dois produtos
    for (const calls of [visits, speed]) {
      const clean = calls.find(([name]) => name === "beforeSend")![1] as (e: { url: string }) => { url: string };
      expect(clean({ url: `https://vitraa.com.br${base}${secret}` }).url).not.toContain(secret);
    }
  });

  it.each(["/relatorio/", "/ficha/", "/painel/pacientes/"])("%s do paciente não é medida", async (base) => {
    expect(await open(`${base}segredo-do-teste`, { id: "segredo-do-teste" })).toEqual({ visits: [], speed: [], data: [] });
  });

  it("o script que ficou de outra página não manda nada da área de pacientes", async () => {
    const { visits, speed } = await open("/painel", {});
    for (const calls of [visits, speed]) {
      const send = calls.find(([name]) => name === "beforeSend")![1] as (e: { url: string }) => { url: string } | null;
      for (const path of ["/painel/pacientes", "/painel/pacientes/abc/avaliar", "/relatorio/abc?t=x", "/ficha/abc?t=x"]) expect(send({ url: `https://vitraa.com.br${path}` }), path).toBeNull();
      expect(send({ url: "https://vitraa.com.br/painel/pedidos?pedido=abc" })).toEqual({ url: "https://vitraa.com.br/painel/pedidos" });
    }
  });

  it("as outras páginas são medidas com o caminho delas", async () => {
    const { visits, speed, data } = await open("/loja/doce-lar", { slug: "doce-lar" });
    expect(visits).toContainEqual(["pageview", { route: "/loja/[slug]", path: "/loja/doce-lar" }]);
    expect(speed).toHaveLength(1);
    expect(data).toHaveLength(2);
  });
});
