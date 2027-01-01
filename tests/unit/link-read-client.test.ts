import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanLink, openLink, textFile } from "@/lib/link-read/client";
import { readSources } from "@/lib/product-photo/files";

afterEach(() => vi.unstubAllGlobals());

describe("cleanLink", () => {
  it("aceita sem https, com texto em volta e com pontuação", () => {
    for (const [typed, want] of [
      ["pasteldaana.com.br", "https://pasteldaana.com.br/"],
      ["  www.pasteldaana.com.br/cardapio ", "https://www.pasteldaana.com.br/cardapio"],
      ["http://pasteldaana.com.br", "http://pasteldaana.com.br/"],
      ["Peça aqui: https://pedidos.exemplo.com.br/ana?mesa=2. Valeu!", "https://pedidos.exemplo.com.br/ana?mesa=2"],
      ["Oi, tudo bem. Nosso cardápio (pasteldaana.com.br)", "https://pasteldaana.com.br/"],
      ["pastel.com.br ou https://pedidos.exemplo.com.br/ana", "https://pedidos.exemplo.com.br/ana"],
      ["HTTPS://Pastel.com.br/Menu", "https://pastel.com.br/Menu"],
      ["pão.com.br", "https://xn--po-sia.com.br/"],
    ]) expect(cleanLink(typed), typed).toBe(want);
  });
  it("o que não é endereço vira null", () => {
    for (const typed of ["", "   ", "pastel", "meu cardápio", "ana@pastel.com.br", "R$ 12.50", "12.50", "10.0.0.1", "javascript:alert(1)", "localhost", `https://a.com/${"b".repeat(2100)}`]) expect(cleanLink(typed), typed).toBeNull();
  });
});

describe("textFile", () => {
  it("texto com acento chega inteiro ao leitor", () => {
    const text = "PASTÉIS\nPastel de carne — R$ 9,00 😋";
    const r = readSources([textFile(`\n${text}\n`)], { text: true });
    expect(r).toMatchObject({ ok: true, units: 1, sources: [{ mediaType: "text/plain", parts: [text] }] });
    expect(atob(textFile("a".repeat(100_000)).split(",")[1])).toHaveLength(100_000);
  });
});

describe("openLink", () => {
  const answer = (status: number, json: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(json), { status })));
  const page = { host: "pastel.com.br", files: [], photos: [] };
  it("devolve a página ou o erro do servidor; cancelado não tem mensagem", async () => {
    answer(200, page);
    expect(await openLink("https://pastel.com.br/", new AbortController().signal)).toEqual(page);
    answer(422, { error: "Não deu", code: "EMPTY" });
    expect(await openLink("https://pastel.com.br/", new AbortController().signal)).toEqual({ error: "Não deu", code: "EMPTY" });
    answer(500, null);
    expect(await openLink("https://pastel.com.br/", new AbortController().signal)).toMatchObject({ code: "DOWN", error: expect.stringContaining("Tente de novo") });
    const ctrl = new AbortController();
    ctrl.abort();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("aborted"); }));
    expect(await openLink("https://pastel.com.br/", ctrl.signal)).toEqual({ error: "", code: "DOWN" });
  });
});
