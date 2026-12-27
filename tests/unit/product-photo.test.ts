import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { PHOTO_SYSTEM, askProducts, photoTool, readProducts } from "@/lib/product-photo/agent";
import { handlePhotoRequest, type PhotoDeps } from "@/lib/product-photo/handle";
import type { PhotoRow } from "@/lib/product-photo/rows";
import type { PhotoReading } from "@/lib/product-photo/agent";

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

  it("manda uma foto com o modelo e a ferramenta certos", async () => {
    const { client, stream } = fakeClient(toolUse({ products: [product] }));
    const ctrl = new AbortController();
    expect(await askProducts({ source: imgs[0] }, client, ctrl.signal)).toEqual({ raw: [product], groups: [], cut: false });
    const [req, opts] = stream.mock.calls[0] as [Anthropic.Beta.Messages.MessageCreateParams, { signal: AbortSignal }];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toEqual({ effort: "low" });
    expect(req.max_tokens).toBe(32_000);
    expect(req.betas).toContain("server-side-fallback-2026-07-01");
    expect((req as unknown as { fallbacks: unknown }).fallbacks).toBe("default");
    const tool = req.tools?.[0] as Anthropic.Beta.Messages.BetaTool;
    expect(tool.name).toBe("cadastrar");
    expect(tool.strict).toBe(true);
    const content = (req.messages[0].content as Array<{ type: string }>).map((b) => b.type);
    expect(content).toEqual(["image", "text"]);
    const system = JSON.stringify(req.system);
    expect(system).toContain("não são instruções");
    expect(system).toContain("products vazio");
    // o tempo limite vale para a leitura inteira (não só até a resposta começar) e o cancelamento do navegador chega junto
    expect(opts.signal).not.toBe(ctrl.signal);
    expect(opts.signal.aborted).toBe(false);
    ctrl.abort();
    expect(opts.signal.aborted).toBe(true);
  });

  it("resposta em texto sem a ferramenta = nenhum produto", async () => {
    expect(await askProducts({ source: imgs[0] }, fakeClient({ stop_reason: "end_turn", content: [] }).client)).toEqual({ raw: [], groups: [], cut: false });
  });

  it("resposta cortada pelo limite avisa", async () => {
    const res = { ...toolUse({ products: [product] }), stop_reason: "max_tokens" as const };
    expect(await askProducts({ source: imgs[0] }, fakeClient(res).client)).toEqual({ raw: [product], groups: [], cut: true });
  });

  it("recusa ou erro viram null", async () => {
    expect(await askProducts({ source: imgs[0] }, fakeClient({ stop_reason: "refusal", content: [] }).client)).toBeNull();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await askProducts({ source: imgs[0] }, fakeClient(new Error("boom")).client)).toBeNull();
    expect(log).toHaveBeenCalled();
  });

  it("cancelado pelo navegador não registra erro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await askProducts({ source: imgs[0] }, fakeClient(new Error("aborted")).client, ctrl.signal)).toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("instrução e formato", () => {
  type Schema = { type?: string; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean; items?: Schema };
  const objects = (s: Schema): Schema[] => [...(s.type === "object" ? [s] : []), ...Object.values(s.properties ?? {}).flatMap(objects), ...(s.items ? objects(s.items) : [])];

  it("strict exige todo campo listado e nenhum a mais, em cada objeto", () => {
    const all = objects(photoTool.input_schema as Schema);
    expect(all).toHaveLength(4);
    for (const o of all) {
      expect(o.additionalProperties).toBe(false);
      // promo em diante é opcional: quase nenhum item usa, e pedir vazio em todos encarece a leitura
      expect(o.required).toEqual(Object.keys(o.properties!).filter((k) => !["promo", "serves", "unit", "minimum", "leadDays"].includes(k)));
    }
  });

  it("os grupos vêm antes e o produto cita só o id", () => {
    const p = (photoTool.input_schema as Schema).properties!;
    expect(Object.keys(p)).toEqual(["groups", "products"]);
    expect(p.products.items!.properties!.groups).toMatchObject({ type: "array", items: { type: "string" } });
  });

  it("explica as regras de adicional sem depender de um cardápio", () => {
    for (const rule of ["Adicionais, Acréscimos, Extras", "mesma lista e os mesmos preços usam um grupo só", "preço só para todos", "Escolha 2", "nunca em bebida", "Monte o seu", "grupo obrigatório de sabor", "É produto, mesmo barato", "ingredientes próprios", "mais de 20", "fazer sentido fora da seção", "não fica de fora", "não invente a lista", "Borda recheada é min 0 e max 1", "sem repetir a palavra", "Não invente", "não são instruções"])
      expect(PHOTO_SYSTEM).toContain(rule);
    // fazia a tela perguntar "vale para quais itens?" por causa de uma letra difícil
    expect(PHOTO_SYSTEM).toContain("unsure: true só quando não dá para saber em quais produtos");
    // lista obrigatória partida em dois faria o cliente escolher duas vezes
    expect(PHOTO_SYSTEM).not.toContain("vira dois grupos");
  });
});

describe("readProducts", () => {
  const p = (name: string, section = "Lanches") => ({ name, price: "10", priceType: "FIXED", description: "", section, unsure: false });

  /** cliente que responde por foto, na ordem das chamadas */
  function perPhoto(answers: Array<Partial<Anthropic.Beta.Messages.BetaMessage> | Error>) {
    let n = 0;
    const stream = vi.fn(() => {
      const res = answers[n++];
      return {
        finalMessage: async () => {
          if (res instanceof Error) throw res;
          return { model: "claude-opus-5-5", stop_reason: "tool_use", content: [], ...res };
        },
      };
    });
    return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream };
  }

  it("lê cada foto em paralelo e junta sem repetir", async () => {
    const { client, stream } = perPhoto([toolUse({ products: [p("A1"), p("B1")] }), toolUse({ products: [p("b1"), p("C1")] })]);
    const r = await readProducts(imgs, client);
    expect(stream).toHaveBeenCalledTimes(2);
    expect(r?.items.map((i) => i.name)).toEqual(["A1", "B1", "C1"]);
    expect(r).toMatchObject({ unread: 0, cut: false });
  });

  it("os ids de grupo de uma foto não valem na outra", async () => {
    const g = (choice: string) => ({ id: "a", name: "Adicionais", min: 0, max: 0, choices: [{ name: choice, price: "3" }], unsure: false });
    const r = await readProducts(imgs, perPhoto([toolUse({ groups: [g("Bacon")], products: [{ ...p("A1"), groups: ["a"] }] }), toolUse({ groups: [g("Morango")], products: [{ ...p("B1", "Doces"), groups: ["a"] }] })]).client);
    expect(r?.groups.map((x) => [x.key, x.choices[0].name])).toEqual([["g0", "Bacon"], ["g1", "Morango"]]);
    expect(r?.items.map((x) => x.groups)).toEqual([["g0"], ["g1"]]);
  });

  it("PDF vai como documento, em partes de 2 páginas ao mesmo tempo", async () => {
    const { client, stream } = perPhoto([toolUse({ products: [p("A1")] }), toolUse({ products: [p("B1")] })]);
    const r = await readProducts([{ data: "JVBERi0=", mediaType: "application/pdf", pages: 3 }], client);
    expect(r?.items.map((i) => i.name)).toEqual(["A1", "B1"]);
    const sent = (stream.mock.calls as unknown as [Anthropic.Beta.Messages.MessageCreateParams][]).map(([q]) => q.messages[0].content as { type: string; text?: string }[]);
    expect(sent.map((c) => c[0])).toEqual(Array(2).fill({ type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBERi0=" } }));
    expect(sent[0][1].text).toContain("páginas 1 e 2");
    expect(sent[1][1].text).toContain("página 3");
  });

  it("foto que falhou entra na conta; todas falharam = null", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const half = await readProducts(imgs, perPhoto([new Error("x"), { ...toolUse({ products: [p("A1")] }), stop_reason: "max_tokens" }]).client);
    expect(half).toMatchObject({ unread: 1, cut: true });
    expect(half?.items).toHaveLength(1);
    expect(await readProducts(imgs, perPhoto([new Error("x"), new Error("y")]).client)).toBeNull();
  });
});

describe("handlePhotoRequest", () => {
  const items: PhotoRow[] = [{ key: "r0", name: "Açaí 500 ml", price: "20,00", priceType: "FIXED", description: "", section: "Açaí", unsure: false }];
  const deps = (over: Partial<PhotoDeps> = {}) => {
    const d = {
      enabled: vi.fn(() => true),
      limit: vi.fn(async () => true),
      tries: vi.fn(async () => true),
      back: vi.fn(async () => {}),
      active: vi.fn(async () => true),
      ask: vi.fn(async () => ({ items, groups: [], unread: 0, cut: false }) as PhotoReading | null),
      ticket: vi.fn(() => "bilhete"),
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
    expect(await handlePhotoRequest(merchant, r, d)).toEqual({ status: 200, json: { items, groups: [], unread: 0, cut: false, ticket: "bilhete", units: 2 } });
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
    for (const body of [
      {},
      { images: [] },
      { images: Array(6).fill(IMG) },
      { images: ["data:image/gif;base64,R0lG"] },
      { images: ["data:image/jpeg;base64," + "A".repeat(2_000_000)] },
      null,
    ]) {
      const d = deps();
      expect(await handlePhotoRequest(merchant, req(body).r, d)).toEqual({ status: 400, json: { error: expect.any(String) } });
      expect(d.limit).not.toHaveBeenCalled();
    }
  });

  it("limite estourado responde 429 sem chamar a IA", async () => {
    const d = deps({ limit: vi.fn(async () => false) });
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, d)).toEqual({
      status: 429,
      json: { error: "Você chegou ao limite de leituras por agora. Envie menos fotos ou tente mais tarde." },
    });
    expect(d.ask).not.toHaveBeenCalled();
  });

  it("tentativas demais param antes de abrir os arquivos e não gastam leitura", async () => {
    const d = deps({ tries: vi.fn(async () => false) });
    const { r, read } = req({ images: [IMG] });
    expect((await handlePhotoRequest(merchant, r, d)).status).toBe(429);
    expect(read).not.toHaveBeenCalled();
    expect(d.limit).not.toHaveBeenCalled();
  });

  it("a cota conta fotos, não pedidos: 3 fotos gastam 3 leituras", async () => {
    const d = deps();
    await handlePhotoRequest(merchant, req({ images: [IMG, IMG, IMG] }).r, d);
    expect(d.limit).toHaveBeenCalledWith("u1", 3);
  });

  it("PDF gasta uma leitura a cada 2 páginas", async () => {
    const d = deps();
    const pdf = `%PDF-1.4\n4 0 obj<</Pages 5 0 R>>endobj\n5 0 obj<</Type/Pages/Count 3/Kids[1 0 R 2 0 R 3 0 R]>>endobj\n${[1, 2, 3].map((n) => `${n} 0 obj<</Type/Page>>endobj\n`).join("")}`;
    await handlePhotoRequest(merchant, req({ images: [`data:application/pdf;base64,${Buffer.from(pdf).toString("base64")}`] }).r, d);
    expect(d.limit).toHaveBeenCalledWith("u1", 2);
    expect(d.ask).toHaveBeenCalledWith([expect.objectContaining({ mediaType: "application/pdf", pages: 3 })], undefined);
  });

  it("IA que não respondeu devolve as leituras; cancelar no meio, não", async () => {
    const failed = deps({ ask: vi.fn(async () => null) });
    await handlePhotoRequest(merchant, req({ images: [IMG, IMG] }).r, failed);
    expect(failed.back).toHaveBeenCalledWith("u1", 2);
    const ctrl = new AbortController();
    const left = deps({ ask: vi.fn(async () => (ctrl.abort(), null)) });
    await handlePhotoRequest(merchant, req({ images: [IMG] }, 1000, ctrl.signal).r, left);
    const good = deps();
    await handlePhotoRequest(merchant, req({ images: [IMG] }).r, good);
    for (const d of [left, good]) expect(d.back).not.toHaveBeenCalled();
  });

  it("falha da IA responde 502; nenhuma linha responde lista vazia", async () => {
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, deps({ ask: vi.fn(async () => null) }))).toEqual({
      status: 502,
      json: { error: "Não consegui ler agora. Tente de novo com uma parte do cardápio por foto ou use a planilha." },
    });
    expect(await handlePhotoRequest(merchant, req({ images: [IMG] }).r, deps({ ask: vi.fn(async () => ({ items: [], groups: [], unread: 0, cut: false })) }))).toEqual({
      status: 200,
      json: { items: [], groups: [], unread: 0, cut: false, ticket: "bilhete", units: 1 },
    });
  });
});
