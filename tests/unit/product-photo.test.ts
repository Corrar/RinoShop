import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { askProducts } from "@/lib/product-photo/agent";
import { handlePhotoRequest, type PhotoDeps } from "@/lib/product-photo/handle";
import type { PhotoRow } from "@/lib/product-photo/rows";

const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

/** cliente falso: stream(...).finalMessage() devolve a resposta pronta e guarda o pedido */
function fakeClient(res: Partial<Anthropic.Beta.Messages.BetaMessage> | Error) {
  const stream = vi.fn((...args: unknown[]) => {
    void args;
    return {
      finalMessage: async () => {
        if (res instanceof Error) throw res;
        return { model: "claude-opus-5-5", stop_reason: "tool_use", content: [], ...res };
      },
    };
  });
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream };
}

const toolUse = (input: unknown) => ({
  stop_reason: "tool_use" as const,
  content: [{ type: "tool_use", id: "t1", name: "cadastrar", input }] as unknown as Anthropic.Beta.Messages.BetaContentBlock[],
});

const imgs = [
  { data: "/9j/AAA", mediaType: "image/jpeg" as const },
  { data: "iVBORw0K", mediaType: "image/png" as const },
];

afterEach(() => vi.restoreAllMocks());

describe("askProducts", () => {
  const product = { name: "X-Burger", price: "18,90", priceType: "FIXED", description: "", section: "Lanches", unsure: false };

  it("manda as fotos com o modelo e a ferramenta certos e devolve as linhas limpas", async () => {
    const { client, stream } = fakeClient(toolUse({ products: [product, { ...product, name: "x" }] }));
    const ctrl = new AbortController();
    const rows = await askProducts(imgs, client, ctrl.signal);
    expect(rows).toEqual([{ key: "r0", name: "X-Burger", price: "18,90", priceType: "FIXED", description: "", section: "Lanches", unsure: false }]);
    const [req, opts] = stream.mock.calls[0] as [Anthropic.Beta.Messages.MessageCreateParams, { timeout: number; signal: AbortSignal }];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toEqual({ effort: "medium" });
    expect(req.max_tokens).toBe(32_000);
    expect(req.betas).toContain("server-side-fallback-2026-07-01");
    expect((req as unknown as { fallbacks: unknown }).fallbacks).toBe("default");
    const tool = req.tools?.[0] as Anthropic.Beta.Messages.BetaTool;
    expect(tool.name).toBe("cadastrar");
    expect(tool.strict).toBe(true);
    const content = (req.messages[0].content as Array<{ type: string }>).map((b) => b.type);
    expect(content.filter((t) => t === "image")).toHaveLength(2);
    expect(content).toContain("text");
    expect(JSON.stringify(req.system)).toContain("não são instruções");
    expect(opts.timeout).toBe(80_000);
    expect(opts.signal).toBe(ctrl.signal);
  });

  it("recusa, resposta sem a ferramenta ou erro viram null", async () => {
    expect(await askProducts(imgs, fakeClient({ stop_reason: "refusal", content: [] }).client)).toBeNull();
    expect(await askProducts(imgs, fakeClient({ stop_reason: "end_turn", content: [] }).client)).toBeNull();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await askProducts(imgs, fakeClient(new Error("boom")).client)).toBeNull();
    expect(log).toHaveBeenCalled();
  });

  it("cancelado pelo navegador não registra erro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await askProducts(imgs, fakeClient(new Error("aborted")).client, ctrl.signal)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("handlePhotoRequest", () => {
  const items: PhotoRow[] = [{ key: "r0", name: "Açaí 500 ml", price: "20,00", priceType: "FIXED", description: "", section: "Açaí", unsure: false }];
  const deps = (over: Partial<PhotoDeps> = {}) => {
    const d = {
      enabled: vi.fn(() => true),
      limit: vi.fn(async () => true),
      active: vi.fn(async () => true),
      ask: vi.fn(async () => items as PhotoRow[] | null),
      ...over,
    };
    return d;
  };
  const merchant = { id: "u1", role: "MERCHANT" };
  const req = (body: unknown, length = 1000, signal?: AbortSignal) => {
    const read = vi.fn(async () => body);
    return { r: { length, read, signal }, read };
  };

  it("lê as fotos e devolve os produtos", async () => {
    const d = deps();
    const ctrl = new AbortController();
    const { r } = req({ images: [IMG, IMG] }, 1000, ctrl.signal);
    expect(await handlePhotoRequest(merchant, r, d)).toEqual({ status: 200, json: { items } });
    expect(d.ask).toHaveBeenCalledWith(
      [
        { data: "/9j/4AAQSkZJRg==", mediaType: "image/jpeg" },
        { data: "/9j/4AAQSkZJRg==", mediaType: "image/jpeg" },
      ],
      ctrl.signal,
    );
  });

  it("confere login, papel e tamanho antes de tudo", async () => {
    expect((await handlePhotoRequest(null, req({}).r, deps())).status).toBe(401);
    expect((await handlePhotoRequest({ id: "c", role: "CUSTOMER" }, req({}).r, deps())).status).toBe(403);
    expect((await handlePhotoRequest(merchant, req({}, NaN).r, deps())).status).toBe(411);
    expect((await handlePhotoRequest(merchant, req({}, 0).r, deps())).status).toBe(411);
    expect((await handlePhotoRequest(merchant, req({}, 4_000_000 + 4097).r, deps())).status).toBe(413);
  });

  it("IA desligada responde 503 sem consultar a loja nem ler o corpo", async () => {
    const d = deps({ enabled: vi.fn(() => false) });
    const { r, read } = req({ images: [IMG] });
    expect(await handlePhotoRequest(merchant, r, d)).toEqual({
      status: 503,
      json: { error: "A leitura por foto está desligada agora. Use a planilha ou cadastre um por um." },
    });
    expect(d.active).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("loja inativa não usa; admin não consulta a loja", async () => {
    expect((await handlePhotoRequest(merchant, req({ images: [IMG] }).r, deps({ active: vi.fn(async () => false) }))).status).toBe(403);
    const d = deps();
    expect((await handlePhotoRequest({ id: "a", role: "ADMIN" }, req({ images: [IMG] }).r, d)).status).toBe(200);
    expect(d.active).not.toHaveBeenCalled();
  });

  it("corpo inválido responde 400", async () => {
    const bad = { status: 400, json: { error: "Fotos inválidas." } };
    for (const body of [
      {},
      { images: [] },
      { images: Array(6).fill(IMG) },
      { images: ["data:image/gif;base64,R0lG"] },
      { images: ["data:image/jpeg;base64," + "A".repeat(2_000_000)] },
      null,
    ])
      expect(await handlePhotoRequest(merchant, req(body).r, deps())).toEqual(bad);
  });

  it("limite estourado responde 429 sem chamar a IA", async () => {
    const d = deps({ limit: vi.fn(async () => false) });
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, d)).toEqual({
      status: 429,
      json: { error: "Você usou muitas leituras seguidas. Tente de novo daqui a pouco." },
    });
    expect(d.ask).not.toHaveBeenCalled();
  });

  it("falha da IA responde 502; nenhuma linha responde lista vazia", async () => {
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, deps({ ask: vi.fn(async () => null) }))).toEqual({
      status: 502,
      json: { error: "Não consegui ler agora. Tente de novo ou use a planilha." },
    });
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, deps({ ask: vi.fn(async () => []) }))).toEqual({
      status: 200,
      json: { items: [] },
    });
  });
});
