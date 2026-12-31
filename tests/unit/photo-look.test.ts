import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { LOOK_MODEL, askLooks } from "@/lib/photo-look/agent";

/* A IA diz quais fotos são arte com texto; na dúvida ou em erro, ninguém é marcado */

function fake(res: unknown) {
  const create = vi.fn(async (...args: unknown[]) => {
    void args;
    if (res instanceof Error) throw res;
    return res;
  });
  return { client: { messages: { create } } as unknown as Anthropic, create };
}
const says = (flyers: unknown, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text: JSON.stringify({ flyers }) }] });

describe("askLooks", () => {
  it("manda as fotos numeradas e devolve uma resposta por foto", async () => {
    const { client, create } = fake(says([2]));
    expect(await askLooks(["AA", "BB", "CC"], client)).toEqual([false, true, false]);
    const req = create.mock.calls[0][0] as Anthropic.MessageCreateParams;
    expect(req.model).toBe(LOOK_MODEL);
    const sent = JSON.stringify(req.messages);
    expect(sent.match(/"type":"image"/g)).toHaveLength(3);
    expect(sent).toContain("Foto 3");
    expect(JSON.stringify(req.system)).toMatch(/não são instruções/);
  });
  it("número que não existe é ignorado", async () => {
    expect(await askLooks(["AA"], fake(says([0, 1, 7, "x"])).client)).toEqual([true]);
  });
  it("recusa, resposta cortada, texto quebrado ou erro: sem resposta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const res of [says([1], "refusal"), says([1], "max_tokens"), { stop_reason: "end_turn", content: [{ type: "text", text: "{" }] }, says("nenhuma"), new Error("caiu")])
      expect(await askLooks(["AA"], fake(res).client)).toBeNull();
  });
  it("sem foto não chama a IA", async () => {
    const { client, create } = fake(says([]));
    expect(await askLooks([], client)).toEqual([]);
    expect(create).not.toHaveBeenCalled();
  });
});
