import { Readable } from "node:stream";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { Gate } from "@/lib/link-read/fetch";
import { handleLinkRequest, type LinkDeps } from "@/lib/link-read/handle";
import { openPage } from "@/lib/link-read/page";
import type { LinkFail, LinkPage } from "@/lib/link-read/types";
import { readSources } from "@/lib/product-photo/files";

/** Link -> arquivos do leitor, com a rede falsa: nenhum teste sai para a internet. */

const HOST = "https://www.pastel.exemplo.com.br/";
type Body = string | Buffer | { status: number };
function site(pages: Record<string, Body>) {
  const asked: string[] = [];
  const via: Gate = {
    resolve: async () => [{ address: "93.184.215.14", family: 4 }],
    dial: async (url) => {
      asked.push(url.href);
      const p = pages[url.href];
      if (p === undefined) throw new Error("ECONNREFUSED");
      const status = typeof p === "object" && "status" in p ? p.status : 200;
      return { status, headers: { "content-type": typeof p === "string" ? "text/html; charset=utf-8" : "application/octet-stream" }, body: Readable.from([Buffer.from((status === 200 ? p : "") as string)]) };
    },
  };
  return { via, asked };
}
const open = (url: string, via: Gate, signal = AbortSignal.timeout(20_000)) => openPage(url, { signal, via });
const good = (r: LinkPage | LinkFail): LinkPage => {
  if ("code" in r) throw new Error(r.error);
  return r;
};
const textOf = (page: LinkPage) => {
  const r = readSources(page.files, { text: true });
  if (!r.ok) throw new Error(r.error);
  return r.sources.flatMap((s) => (s.mediaType === "text/plain" ? s.parts : [])).join("\n");
};
const pdf = (pages: number) => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count ${pages} /Kids [] >>\nendobj\n${Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj\n<< /Type /Page >>\nendobj\n`).join("")}%%EOF`);
const photo = () => sharp({ create: { width: 900, height: 600, channels: 3, background: "#aa5522" } }).jpeg().toBuffer();

describe("openPage", () => {
  it("página com preços: um arquivo de texto com as marcas, e as fotos", async () => {
    const { via, asked } = site({ [HOST]: '<div><img src="/carne.jpg"><b>Carne</b><i>R$ 9,00</i></div>' });
    const r = good(await open(HOST, via));
    expect(r).toMatchObject({ host: "pastel.exemplo.com.br", photos: [{ n: 1, url: `${HOST}carne.jpg`, label: "Carne" }] });
    expect(r.cut).toBeUndefined();
    expect(textOf(r)).toContain("[foto 1] Carne");
    expect(asked).toEqual([HOST]);
  });
  it("abre até 4 páginas do mesmo site, sem repetir item, com fotos numeradas em sequência", async () => {
    const item = (n: string) => `<li><img src="/${n}.jpg"> ${n} R$ 9,00</li>`;
    const names = ["cardapio", "produtos", "servicos", "galeria", "loja"];
    const { via, asked } = site({
      [HOST]: `<ul>${item("Carne")}</ul>${names.map((n) => `<a href="/${n}">${n}</a>`).join("")}`,
      ...Object.fromEntries(names.map((n) => [`${HOST}${n}`, `<title>${n}</title><ul>${item("Carne")}${item(`de ${n}`)}</ul>`])),
    });
    const r = good(await open(HOST, via));
    expect(asked).toHaveLength(5);
    expect(asked).not.toContain(`${HOST}loja`);
    const text = textOf(r);
    expect(text.match(/Carne/g)).toHaveLength(1);
    expect(text).toContain("# cardapio");
    expect(r.photos.map((p) => p.n)).toEqual([1, 2, 3, 4, 5]);
  });
  it("site que recusa uma das páginas não é insistido", async () => {
    const { via, asked } = site({ [HOST]: 'Bolo R$ 9,00<a href="/cardapio">Cardápio</a><a href="/produtos">Produtos</a>', [`${HOST}cardapio`]: { status: 429 } });
    good(await open(HOST, via));
    expect(asked).toEqual([HOST, `${HOST}cardapio`]);
  });
  it("PDF ou imagem direto no link", async () => {
    expect(good(await open(`${HOST}c.pdf`, site({ [`${HOST}c.pdf`]: pdf(2) }).via)).files[0]).toMatch(/^data:application\/pdf;base64,/);
    expect(good(await open(`${HOST}c.jpg`, site({ [`${HOST}c.jpg`]: await photo() }).via)).files[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(await open(`${HOST}c.pdf`, site({ [`${HOST}c.pdf`]: pdf(40) }).via)).toMatchObject({ code: "BAD" });
  });
  it("sem preço no texto, busca o PDF do cardápio; com preço, não", async () => {
    const pages = (text: string) => site({ [HOST]: `<p>${text}</p><a href="/c.pdf">Ver cardápio</a>`, [`${HOST}c.pdf`]: pdf(1) });
    const without = good(await open(HOST, pages("Bem-vindos").via));
    expect(without.files).toHaveLength(1);
    expect(without.files[0]).toMatch(/^data:application\/pdf/);
    expect(good(await open(HOST, pages("Bolo R$ 9,00").via)).files[0]).toMatch(/^data:text\/plain/);
  });
  it("cardápio em imagem dentro da página", async () => {
    const r = good(await open(HOST, site({ [HOST]: '<img src="/cardapio.png">', [`${HOST}cardapio.png`]: await photo() }).via));
    expect(r.files[0]).toMatch(/^data:image\/jpeg/);
  });
  it("portfólio sem texto: só as fotos, sem arquivo", async () => {
    const r = good(await open(HOST, site({ [HOST]: [1, 2, 3].map((n) => `<p><img src="/obra-${n}.jpg"></p>`).join("") }).via));
    expect(r.files).toEqual([]);
    expect(r.photos).toHaveLength(3);
  });
  it("página montada no aparelho: EMPTY", async () => {
    expect(await open(HOST, site({ [HOST]: '<div id="root"></div><script src="/a.js"></script>' }).via)).toMatchObject({ code: "EMPTY" });
  });
  it("lista enorme é cortada no que cabe, e avisa", async () => {
    const r = good(await open(HOST, site({ [HOST]: Array.from({ length: 900 }, (_, i) => `<p>Item ${i} R$ 9,00</p>`).join("") }).via));
    expect(r.cut).toBe(true);
    expect(readSources(r.files, { text: true })).toMatchObject({ ok: true, units: 5 });
  });
  it("site sem https é tentado por http; recusa e cancelamento voltam como são", async () => {
    const plain = site({ [HOST.replace("https", "http")]: "Bolo R$ 9,00" });
    good(await open(HOST, plain.via));
    expect(plain.asked).toHaveLength(2);
    expect(await open(HOST, site({ [HOST]: { status: 403 } }).via)).toMatchObject({ code: "BLOCKED" });
    expect(await open("https://10.0.0.1/", site({}).via)).toMatchObject({ code: "BAD" });
    expect(await open(HOST, site({ [HOST]: "Bolo R$ 9,00" }).via, AbortSignal.abort())).toMatchObject({ code: "DOWN" });
  });
});

describe("rota", () => {
  const merchant = { id: "u1", role: "MERCHANT" };
  const page: LinkPage = { host: "pastel.exemplo.com.br", files: [], photos: [] };
  const deps = (more: Partial<LinkDeps> = {}) => ({ enabled: () => true, active: async () => true, tries: async () => true, open: vi.fn(async () => page as LinkPage | LinkFail), ...more });
  const ask = (d: LinkDeps, { user = merchant as typeof merchant | null, body = { url: ` ${HOST} ` } as unknown, length = 60 } = {}) => handleLinkRequest(user, { length, read: async () => body }, d);

  it("só lojista com loja ativa, dentro do limite da hora, e nada é aberto antes disso", async () => {
    for (const [want, d, more] of [
      [{ status: 401 }, deps(), { user: null }],
      [{ status: 403 }, deps(), { user: { id: "u2", role: "CUSTOMER" } }],
      [{ status: 403 }, deps({ active: async () => false }), {}],
      [{ status: 429, json: { code: "LIMIT" } }, deps({ tries: async () => false }), {}],
      [{ status: 503 }, deps({ enabled: () => false }), {}],
      [{ status: 411 }, deps(), { length: Number.NaN }],
      [{ status: 413, json: { code: "BAD" } }, deps(), { length: 50_000 }],
      [{ status: 400, json: { code: "BAD" } }, deps(), { body: { url: 3 } }],
      [{ status: 400, json: { code: "BAD" } }, deps(), { body: null }],
    ] as const) {
      const r = await ask(d, more);
      expect(r).toMatchObject(want);
      expect(r.json).toMatchObject({ error: expect.stringMatching(/.{10}/), code: expect.any(String) });
      expect(d.open).not.toHaveBeenCalled();
    }
  });
  it("devolve a página ou a recusa", async () => {
    const d = deps();
    expect(await ask(d)).toEqual({ status: 200, json: page });
    expect(d.open).toHaveBeenCalledWith(HOST, expect.any(AbortSignal));
    expect(await ask(deps({ open: async () => ({ code: "EMPTY", error: "Nada" }) }))).toEqual({ status: 422, json: { code: "EMPTY", error: "Nada" } });
  });
});
