import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { askFrame } from "@/lib/image-frame/agent";
import { handleFrameRequest, type FrameDeps } from "@/lib/image-frame/handle";

const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

/** cliente falso que devolve uma resposta pronta e guarda o pedido */
function fakeClient(res: Partial<Anthropic.Beta.Messages.BetaMessage> | Error) {
  const create = vi.fn(async (...args: unknown[]) => {
    void args;
    if (res instanceof Error) throw res;
    return { model: "claude-opus-5-5", stop_reason: "tool_use", content: [], ...res };
  });
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create };
}

const toolUse = (input: unknown) => ({
  stop_reason: "tool_use" as const,
  content: [{ type: "tool_use", id: "t1", name: "enquadrar", input }] as unknown as Anthropic.Beta.Messages.BetaContentBlock[],
});

describe("askFrame", () => {
  const good = { box: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, text: true, background: "solid", color: "#FFFFFF" };

  it("devolve a dica limpa e manda a imagem e o lugar no pedido", async () => {
    const { client, create } = fakeClient(toolUse(good));
    const hint = await askFrame({ data: "/9j/4AAQ", mediaType: "image/jpeg", kind: "square" }, client);
    expect(hint).toEqual({ box: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, text: true, background: "solid", color: "#ffffff" });
    const req = create.mock.calls[0][0] as unknown as Anthropic.Beta.Messages.MessageCreateParams;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toEqual({ effort: "low" });
    const content = JSON.stringify(req.messages);
    expect(content).toContain('"type":"image"');
    expect(content).toContain('"type":"base64"');
    expect(content).toContain("logo em círculo");
    expect(JSON.stringify(req.system)).toMatch(/não (são|é) instru/);
  });

  it("cita o lugar certo para capa e banner", async () => {
    for (const [kind, words] of [["wide", "capa larga"], ["banner", "foto do banner quase quadrada"]] as const) {
      const { client, create } = fakeClient(toolUse(good));
      await askFrame({ data: "x", mediaType: "image/jpeg", kind }, client);
      expect(JSON.stringify(create.mock.calls[0][0])).toContain(words);
    }
  });

  it("caixa absurda, recusa, sem ferramenta ou erro: nada", async () => {
    const bad = { ...good, box: { x: 2, y: 2, w: 0, h: 0 } };
    expect(await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient(toolUse(bad)).client)).toBeNull();
    expect(
      await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient({ stop_reason: "refusal", content: [] }).client),
    ).toBeNull();
    expect(
      await askFrame(
        { data: "x", mediaType: "image/jpeg", kind: "wide" },
        fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: "oi" }] as unknown as Anthropic.Beta.Messages.BetaContentBlock[] })
          .client,
      ),
    ).toBeNull();
    expect(await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient(new Error("caiu")).client)).toBeNull();
  });
});

describe("handleFrameRequest", () => {
  const hint = { box: { x: 0, y: 0, w: 1, h: 1 }, text: false, background: "photo" as const, color: null };
  const deps = (over: Partial<FrameDeps> = {}): FrameDeps => ({
    enabled: () => true,
    limit: vi.fn(async () => true),
    ask: vi.fn(async () => hint),
    ...over,
  });
  const merchant = { id: "u1", role: "MERCHANT" };

  it("sem login 401; cliente 403; corpo ruim 400", async () => {
    expect((await handleFrameRequest(null, { kind: "square", image: IMG }, deps())).status).toBe(401);
    expect((await handleFrameRequest({ id: "u2", role: "CUSTOMER" }, { kind: "square", image: IMG }, deps())).status).toBe(403);
    expect((await handleFrameRequest(merchant, { kind: "poster", image: IMG }, deps())).status).toBe(400);
    expect((await handleFrameRequest(merchant, { kind: "square", image: "http://x/y.png" }, deps())).status).toBe(400);
    expect((await handleFrameRequest(merchant, { kind: "square", image: "data:image/jpeg;base64," + "A".repeat(2_100_000) }, deps())).status).toBe(400);
  });

  it("lojista recebe a dica; a imagem vai sem o prefixo data:", async () => {
    const d = deps();
    const r = await handleFrameRequest(merchant, { kind: "banner", image: IMG }, d);
    expect(r).toEqual({ status: 200, json: { hint } });
    expect(d.ask).toHaveBeenCalledWith({ data: "/9j/4AAQSkZJRg==", mediaType: "image/jpeg", kind: "banner" });
  });

  it("IA desligada ou limite estourado: sem dica, sem chamar a IA", async () => {
    const off = deps({ enabled: () => false });
    expect(await handleFrameRequest(merchant, { kind: "square", image: IMG }, off)).toEqual({ status: 200, json: { hint: null } });
    expect(off.ask).not.toHaveBeenCalled();
    const full = deps({ limit: vi.fn(async () => false) });
    expect(await handleFrameRequest(merchant, { kind: "square", image: IMG }, full)).toEqual({ status: 200, json: { hint: null } });
    expect(full.ask).not.toHaveBeenCalled();
  });

  it("falha da IA vira sem dica", async () => {
    const d = deps({ ask: vi.fn(async () => null) });
    expect(await handleFrameRequest(merchant, { kind: "wide", image: IMG }, d)).toEqual({ status: 200, json: { hint: null } });
  });
});
