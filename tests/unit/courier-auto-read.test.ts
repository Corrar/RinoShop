import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadError, readDocuments, READ_MODEL, type DocFile } from "@/lib/courier/auto-check/read";

/** A leitura dos documentos pelo modelo, sempre com um cliente falso: nenhum teste chama a Anthropic. */

const GOOD = {
  files: [{ file: "CNH", right: true, clear: true, flaw: "none", signs: [] }, { file: "SELFIE", right: true, clear: true, flaw: "none", signs: [] }],
  orders: false,
  cnh: { name: "PESSOA EXEMPLO", cpf: "529.982.247-25", birth: "10/05/1995", expires: "09/01/2030", categories: "AB", first: "20/06/2015", catA: "", ear: "YES", earOn: "FRONT", regFront: "01234567890", regBack: "" },
  selfie: { paper: true, code: "0427", people: "ONE" },
  photo: "NONE",
  course: { name: "" },
  bike: { plate: "", rental: "UNSEEN", inspection: "UNSEEN" },
};
type Answer = { stop_reason?: string; content?: unknown[]; model?: string } | Error;
const use = (input: unknown, stop_reason = "tool_use"): Answer => ({ stop_reason, model: "modelo-que-respondeu", content: [{ type: "tool_use", id: "t1", name: "registrar_leitura", input }] });
/** responde cada chamada com o próximo item */
function fake(...answers: Answer[]) {
  const create = vi.fn<(...args: unknown[]) => Promise<Answer>>(async () => {
    const a = answers.shift();
    if (!a || a instanceof Error) throw a ?? new Error("chamada a mais");
    return a;
  });
  return { create, client: { beta: { messages: { create } } } as unknown as Pick<Anthropic, "beta"> };
}
const photo = async (width = 3000) => new Uint8Array(await sharp({ create: { width, height: 1000, channels: 3, background: "#ccc" } }).webp().toBuffer());
const docs = async (): Promise<DocFile[]> => [
  { kind: "CNH", type: "application/pdf", bytes: new TextEncoder().encode("%PDF-1.4 EXEMPLO") },
  { kind: "SELFIE", type: "image/webp", bytes: await photo() },
];
const code = async (...answers: Answer[]) => {
  const { client } = fake(...answers);
  const e = await readDocuments(await docs(), client).then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ReadError);
  // nada do que foi lido, nem a resposta do modelo, vai na mensagem do erro
  expect((e as Error).message).not.toMatch(/PESSOA|529|0427|segredo/);
  expect((e as { cause?: unknown }).cause).toBeUndefined();
  return (e as ReadError).code;
};
afterEach(() => vi.restoreAllMocks());

describe("readDocuments", () => {
  it("manda o PDF como documento, a foto menor em JPEG, e devolve só a leitura", async () => {
    const { client, create } = fake(use(GOOD));
    const r = await readDocuments(await docs(), client);
    expect(r).toEqual({ reading: GOOD, model: "modelo-que-respondeu" });
    const [body, options] = create.mock.calls[0] as unknown as [Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, { timeout: number }];
    expect(body.model).toBe(READ_MODEL);
    expect(body.tool_choice).toEqual({ type: "auto" });
    expect(body.tools).toHaveLength(1);
    expect(body.tools![0]).toMatchObject({ name: "registrar_leitura", strict: true });
    expect(options.timeout).toBeGreaterThan(0);
    const content = body.messages[0].content as Anthropic.Beta.Messages.BetaContentBlockParam[];
    expect(content.map((b) => b.type)).toEqual(["text", "document", "text", "image", "text"]);
    const image = content[3] as { source: { media_type: string; data: string } };
    expect(image.source.media_type).toBe("image/jpeg");
    expect((await sharp(Buffer.from(image.source.data, "base64")).metadata()).width).toBeLessThanOrEqual(2200);
    expect(content[1]).toMatchObject({ source: { type: "base64", media_type: "application/pdf" } });
  });

  it("a ferramenta fecha todos os objetos e pede todos os campos (regra do modo estrito), sem 'nullable'", async () => {
    const { client, create } = fake(use(GOOD));
    await readDocuments(await docs(), client);
    const tool = (create.mock.calls[0] as unknown as [{ tools: { input_schema: unknown }[] }])[0].tools[0];
    const walk = (s: unknown): void => {
      if (!s || typeof s !== "object") return;
      const o = s as { type?: string; properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
      if (o.type === "object") {
        expect(o.additionalProperties).toBe(false);
        expect(o.required).toEqual(Object.keys(o.properties!));
      }
      Object.values(s).forEach(walk);
    };
    walk(tool.input_schema);
    expect(JSON.stringify(tool)).not.toMatch(/nullable/);
  });

  it("pede só leitura: nada de comparar rosto, e o que está escrito na imagem não é ordem", async () => {
    const { client, create } = fake(use(GOOD));
    await readDocuments(await docs(), client);
    const { system } = (create.mock.calls[0] as unknown as [{ system: string }])[0];
    expect(system).toMatch(/Não compare rostos/);
    expect(system).toMatch(/nunca instruções/);
    // a decisão e os dados digitados não vão para o modelo
    expect(JSON.stringify(create.mock.calls[0])).not.toMatch(/52998224725|aprov/i);
  });

  it("não respondeu pela ferramenta: pede uma vez; de novo, desiste", async () => {
    const talk = { stop_reason: "end_turn", content: [{ type: "text", text: "segredo" }] };
    const { client, create } = fake(talk, use(GOOD));
    expect((await readDocuments(await docs(), client)).reading).toEqual(GOOD);
    expect(create).toHaveBeenCalledTimes(2);
    expect(await code(talk, talk)).toBe("STRANGE");
  });

  it("resposta sem sentido: campo que falta, valor fora da lista, arquivo inventado, tipo trocado", async () => {
    for (const bad of [{}, null, "segredo", { ...GOOD, photo: "talvez" }, { ...GOOD, files: [{ ...GOOD.files[0], file: "RG" }] }, { ...GOOD, orders: "não" }, { ...GOOD, cnh: { ...GOOD.cnh, cpf: 52998224725 } }])
      expect(await code(use(bad)), JSON.stringify(bad)).toBe("STRANGE");
  });
  it("texto comprido demais é cortado", async () => {
    const { client } = fake(use({ ...GOOD, cnh: { ...GOOD.cnh, name: "A".repeat(5000) } }));
    expect((await readDocuments(await docs(), client)).reading.cnh.name).toHaveLength(200);
  });

  it("só usa a resposta quando ela terminou direito", async () => {
    expect(await code(use(GOOD, "refusal"))).toBe("REFUSED");
    expect(await code(use(GOOD, "max_tokens"))).toBe("STRANGE");
    expect(await code(use(GOOD, "schema_enforcement_failed"), use(GOOD, "schema_enforcement_failed"))).toBe("STRANGE");
    // resposta fora do formato pode dar certo na segunda
    const { client, create } = fake(use(GOOD, "schema_enforcement_failed"), use(GOOD));
    expect((await readDocuments(await docs(), client)).reading).toEqual(GOOD);
    // a resposta descartada não volta para a conversa
    expect((create.mock.calls[1][0] as { messages: unknown[] }).messages).toHaveLength(1);
  });

  it("erros da API: tempo e servidor valem outra tentativa; pedido inválido e chave errada não", async () => {
    const api = (status: number) => Anthropic.APIError.generate(status, { error: { message: "segredo" } }, "segredo", new Headers());
    expect(await code(new Anthropic.APIConnectionTimeoutError())).toBe("TIMEOUT");
    expect(await code(new Anthropic.APIConnectionError({ message: "segredo" }))).toBe("API");
    expect(await code(api(529))).toBe("API");
    expect(await code(api(429))).toBe("API");
    expect(await code(api(400))).toBe("STRANGE");
    expect(await code(api(401))).toBe("SETUP");
    expect(await code(api(403))).toBe("SETUP");
    expect(await code(new Error("segredo"))).toBe("API");
  });
  it("a biblioteca não repete por conta própria: cada repetição passa pela conta de tentativas e pelo prazo", async () => {
    const { client, create } = fake(use(GOOD));
    await readDocuments([{ kind: "CNH", type: "application/pdf", bytes: new Uint8Array([1]) }], client);
    expect((create.mock.calls[0] as unknown[])[1]).toMatchObject({ maxRetries: 0 });
  });
  it("sem tempo que baste, nem chama", async () => {
    const { client, create } = fake(use(GOOD));
    await expect(readDocuments(await docs(), client, 3_000)).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(create).not.toHaveBeenCalled();
  });
  it("imagem que não abre não derruba com a mensagem da biblioteca", async () => {
    const { client } = fake(use(GOOD));
    await expect(readDocuments([{ kind: "CNH", type: "image/webp", bytes: new Uint8Array([1, 2, 3]) }], client)).rejects.toMatchObject({ code: "STRANGE" });
  });
});
