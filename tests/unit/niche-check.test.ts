/**
 * Agente que confere se um ramo digitado no cadastro existe de verdade.
 * Cliente falso: nada de rede.
 */
import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";

vi.mock("server-only", () => ({}));
import { askNiche, cleanVerdict, NICHE_MODEL } from "@/lib/niche-check";

const CATS = [
  { slug: "acai-e-doces", name: "Açaí e Doces" },
  { slug: "servicos", name: "Serviços" },
];

function fakeClient(res: Partial<Anthropic.Beta.Messages.BetaMessage> | Error) {
  const create = vi.fn(async () => {
    if (res instanceof Error) throw res;
    return res;
  });
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create };
}
const verdict = (input: unknown) =>
  ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t", name: "classificar_ramo", input }] }) as unknown as Partial<Anthropic.Beta.Messages.BetaMessage>;

describe("agente de ramo", () => {
  it("ramo real sem categoria: devolve o nome bem escrito", async () => {
    const { client, create } = fakeClient(verdict({ real: true, name: "cutelaria", category: "" }));
    expect(await askNiche("cutelaria", CATS, client)).toEqual({ real: true, name: "Cutelaria", slug: null });
    const req = (create.mock.calls as unknown[][])[0][0] as { model: string; messages: { content: string }[]; system: string };
    expect(req.model).toBe(NICHE_MODEL);
    // o termo vai marcado como dado e as categorias vão junto
    expect(JSON.stringify(req.messages)).toContain("cutelaria");
    expect(req.system).toContain("acai-e-doces");
  });

  it("ramo que cabe numa categoria: devolve a categoria", async () => {
    const { client } = fakeClient(verdict({ real: true, name: "Gelateria", category: "acai-e-doces" }));
    expect(await askNiche("gelataria", CATS, client)).toEqual({ real: true, name: "Gelateria", slug: "acai-e-doces" });
  });

  it("inventado: real=false", async () => {
    const { client } = fakeClient(verdict({ real: false, name: "", category: "" }));
    expect(await askNiche("blorpinator", CATS, client)).toEqual({ real: false, name: "", slug: null });
  });

  it("erro, recusa ou resposta sem ferramenta: null (a tela não inventa)", async () => {
    expect(await askNiche("x ramo", CATS, fakeClient(new Error("caiu")).client)).toBeNull();
    expect(await askNiche("x ramo", CATS, fakeClient({ stop_reason: "refusal", content: [] }).client)).toBeNull();
  });
});

describe("limpeza do veredito", () => {
  it("categoria que não existe vira null; nome longo ou com símbolos não passa", () => {
    expect(cleanVerdict({ real: true, name: "Cutelaria", category: "inventada" }, CATS)).toEqual({ real: true, name: "Cutelaria", slug: null });
    expect(cleanVerdict({ real: true, name: "x".repeat(60), category: "" }, CATS)).toBeNull();
    expect(cleanVerdict({ real: true, name: "<script>", category: "" }, CATS)).toBeNull();
    expect(cleanVerdict({ real: "sim" }, CATS)).toBeNull();
  });
});

import { handleNicheRequest, type NicheDeps } from "@/lib/niche-check";

describe("rota do ramo", () => {
  const deps = (over: Partial<NicheDeps> = {}): NicheDeps => ({
    enabled: () => true,
    limit: vi.fn(() => true),
    categories: vi.fn(async () => CATS),
    ask: vi.fn(async () => ({ real: true, name: "Cutelaria", slug: null })),
    cache: new Map(),
    ...over,
  });

  it("confere com o agente e guarda a resposta (mesmo termo não paga de novo)", async () => {
    const d = deps();
    expect(await handleNicheRequest({ term: "Cutelaria" }, d)).toEqual({ status: 200, json: { verdict: { real: true, name: "Cutelaria", slug: null } } });
    expect(await handleNicheRequest({ term: "  cutelaria " }, d)).toEqual({ status: 200, json: { verdict: { real: true, name: "Cutelaria", slug: null } } });
    expect(d.ask).toHaveBeenCalledTimes(1);
  });

  it("corpo ruim, termo curto, longo ou sem sentido: 400 sem chamar o agente", async () => {
    const d = deps();
    for (const body of [null, {}, { term: 3 }, { term: "a" }, { term: "x".repeat(49) }, { term: "asdfgh" }, { term: "kkkkkk" }])
      expect((await handleNicheRequest(body, d)).status).toBe(400);
    expect(d.ask).not.toHaveBeenCalled();
  });

  it("IA desligada ou limite estourado: resposta sem veredito (a tela não sugere nada)", async () => {
    const off = deps({ enabled: () => false });
    expect(await handleNicheRequest({ term: "Cutelaria" }, off)).toEqual({ status: 200, json: { verdict: null } });
    expect(off.ask).not.toHaveBeenCalled();
    const busy = deps({ limit: vi.fn(() => false) });
    expect((await handleNicheRequest({ term: "Cutelaria" }, busy)).status).toBe(429);
    expect(busy.ask).not.toHaveBeenCalled();
  });

  it("falha do agente não fica guardada", async () => {
    const d = deps({ ask: vi.fn(async () => null) });
    await handleNicheRequest({ term: "Cutelaria" }, d);
    await handleNicheRequest({ term: "Cutelaria" }, d);
    expect(d.ask).toHaveBeenCalledTimes(2);
  });
});
