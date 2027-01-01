import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BLOCKED, DOWN, checkUrl, fetchPublic, gate, isPublicAddress, type Gate } from "@/lib/link-read/fetch";

/** A porta segura: nada que a pessoa cole pode fazer o servidor falar com a rede de dentro. */

const GOOD = "93.184.215.14";
type Page = { status?: number; headers?: Record<string, string>; body?: string | Buffer | Readable };
/** rede falsa: nome -> endereços, e endereço da página -> resposta */
function net(pages: Record<string, Page>, names: Record<string, string[]> = {}) {
  const dialed: { url: string; to: string; headers: Record<string, string> }[] = [];
  const resolved: string[] = [];
  const via: Gate = {
    resolve: async (host) => {
      resolved.push(host);
      return (names[host] ?? [GOOD]).map((address) => ({ address, family: address.includes(":") ? (6 as const) : (4 as const) }));
    },
    dial: async (url, to, headers) => {
      dialed.push({ url: url.href, to: to.address, headers });
      const p = pages[url.href];
      if (!p) throw new Error("ECONNREFUSED");
      const body = p.body instanceof Readable ? p.body : Readable.from([Buffer.from((p.body ?? "") as string)]);
      return { status: p.status ?? 200, headers: p.headers ?? {}, body };
    },
  };
  return { via, dialed, resolved };
}
const open = (url: string, via: Gate, more: Partial<{ max: number; signal: AbortSignal }> = {}) => fetchPublic(url, { accept: "text/html", max: 1000, signal: AbortSignal.timeout(5000), via, ...more });
const site = "https://pastel.loja.com.br/";

describe("endereço da máquina", () => {
  it("recusa toda faixa reservada", () => {
    for (const ip of [
      "0.0.0.0", "0.1.2.3", "10.0.0.1", "10.255.255.255", "100.64.0.1", "100.100.100.200", "100.127.255.255", "127.0.0.1", "127.8.8.8", "169.254.169.254", "172.16.0.1", "172.31.255.255",
      "192.0.0.192", "192.0.2.1", "192.88.99.1", "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.7", "203.0.113.9", "224.0.0.1", "239.1.1.1", "240.0.0.1", "255.255.255.255", "168.63.129.16",
      "::", "::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "::ffff:a9fe:a9fe", "::127.0.0.1", "64:ff9b::7f00:1", "64:ff9b::808:808", "64:ff9b:1::1", "100::1", "2001::1", "2001:0:4136:e378:8000:63bf:3fff:fdd2",
      "2001:db8::1", "2002:7f00:1::", "2002:0808:0808::1", "3fff::1", "5f00::1", "fc00::1", "fd00:ec2::254", "fe80::1", "fe80::1%eth0", "fec0::1", "ff02::1", "", "pastel", "1.2.3", "0x7f.0.0.1",
    ]) expect(isPublicAddress(ip), ip).toBe(false);
  });
  it("aceita endereço da internet, inclusive ao lado das faixas fechadas", () => {
    for (const ip of [GOOD, "8.8.8.8", "9.255.255.255", "11.0.0.0", "100.63.255.255", "100.128.0.0", "172.15.255.255", "172.32.0.0", "192.167.255.255", "198.17.255.255", "223.255.255.255", "2606:4700::6810:1", "2804:10::1", "2a00:1450:4001::1"])
      expect(isPublicAddress(ip), ip).toBe(true);
  });
});

describe("endereço da página", () => {
  it("recusa o que não é site da internet", () => {
    for (const url of [
      "", "pastel", "ftp://loja.com.br/", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,oi", "gopher://loja.com.br/",
      "https://loja.com.br:8080/", "http://loja.com.br:22/", "https://ana:senha@loja.com.br/", "https://ana@loja.com.br/",
      "http://localhost/", "http://localhost./", "http://LOCALHOST/", "http://a.localhost/", "http://impressora/", "http://impressora.local/", "http://metadata.google.internal/", "http://banco.internal./", "http://x.lan/",
      "http://127.0.0.1/", "http://127.1/", "http://2130706433/", "http://0x7f000001/", "http://0x7f.1/", "http://0177.0.0.1/", "http://017700000001/", "http://127.0.0.1./", "http://①②⑦.0.0.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://8.8.8.8/",
      `https://loja.com.br/${"a".repeat(2001)}`,
    ]) expect(checkUrl(url), url).toMatchObject({ code: "BAD" });
  });
  it("aceita http e https nas portas deles, e tira o que não vai no pedido", () => {
    for (const url of [site, "http://pastel.loja.com.br/", "https://pastel.loja.com.br:443/", "http://pastel.loja.com.br:80/", "http://pastel.loja.com.br:443/"]) expect(checkUrl(url), url).toBeInstanceOf(URL);
    expect(String(checkUrl("https://Pastel.Loja.com.br./cardapio?a=1#topo"))).toBe("https://pastel.loja.com.br/cardapio?a=1");
  });
  it("rede social diz o que fazer", () => {
    for (const url of ["https://www.instagram.com/pastel", "https://m.facebook.com/pastel", "https://wa.me/5500000000000", "https://api.whatsapp.com/send", "https://www.tiktok.com/@pastel"]) {
      const r = checkUrl(url);
      expect(r).toMatchObject({ code: "BAD" });
      expect((r as { error: string }).error).toContain("prints");
    }
    expect(checkUrl("https://meuinstagram.com.br/")).toBeInstanceOf(URL);
  });
  it("o nosso próprio site não se abre sozinho", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.feira.com.br");
    vi.stubEnv("VERCEL_URL", "feira-abc.vercel.app");
    for (const url of ["https://feira.com.br/api/health", "https://www.feira.com.br/", "https://novo.feira.com.br/", "https://feira-abc.vercel.app/"]) expect(checkUrl(url), url).toMatchObject({ code: "BAD" });
    expect(checkUrl("https://outrafeira.com.br/")).toBeInstanceOf(URL);
    vi.unstubAllEnvs();
  });
});

describe("fetchPublic", () => {
  it("conecta exatamente no endereço conferido, sem cookie, dizendo quem é", async () => {
    const { via, dialed, resolved } = net({ [site]: { body: "<p>oi</p>", headers: { "content-type": "Text/HTML; charset=utf-8", "set-cookie": "a=1" } } }, { "pastel.loja.com.br": ["2606:4700::1", GOOD] });
    const r = await open(site, via);
    expect(r).toMatchObject({ type: "text/html; charset=utf-8", bytes: Buffer.from("<p>oi</p>") });
    expect(resolved).toEqual(["pastel.loja.com.br"]);
    expect(dialed).toHaveLength(1);
    expect(dialed[0].to).toBe(GOOD);
    expect(dialed[0].headers["user-agent"]).toBe("Vitraa/1.0 (marketplace local)");
    expect(Object.keys(dialed[0].headers).sort()).toEqual(["accept", "accept-encoding", "accept-language", "user-agent"]);
  });
  it("nome que aponta para dentro é igual a nome que não existe, e ninguém é chamado", async () => {
    for (const bad of [["10.0.0.5"], [GOOD, "169.254.169.254"], ["::ffff:10.0.0.1"], []]) {
      const { via, dialed } = net({ [site]: { body: "segredo" } }, { "pastel.loja.com.br": bad });
      expect(await open(site, via)).toBe(DOWN);
      expect(dialed).toEqual([]);
    }
    const none = net({});
    none.via.resolve = async () => { throw new Error("ENOTFOUND"); };
    expect(await open(site, none.via)).toBe(DOWN);
    expect(await open(site, net({}).via)).toBe(DOWN);
  });
  it("cada redirecionamento passa pela conferência inteira", async () => {
    const to = (location: string) => ({ [site]: { status: 302, headers: { location } }, "http://127.0.0.1/": { body: "x" } });
    for (const bad of ["http://127.0.0.1/", "http://2130706433/", "//localhost/", "file:///etc/passwd", "https://loja.com.br:8443/", "https://a:b@loja.com.br/", "https://www.instagram.com/x"]) {
      const { via, dialed } = net(to(bad));
      expect(await open(site, via), bad).toMatchObject({ code: "BAD" });
      expect(dialed).toHaveLength(1);
    }
    const inner = net(to("https://troca.loja.com.br/"), { "troca.loja.com.br": ["192.168.0.1"] });
    expect(await open(site, inner.via)).toBe(DOWN);
    expect(inner.dialed).toHaveLength(1);
  });
  it("segue até 4 redirecionamentos, com endereço relativo, e devolve o último", async () => {
    const chain = (n: number): Record<string, Page> => Object.fromEntries([...Array.from({ length: n }, (_, i) => [i ? `${site}${i}` : site, { status: 301, headers: { location: `/${i + 1}` } }]), [`${site}${n}`, { body: "fim" }]]);
    const r = await open(site, net(chain(4)).via);
    expect("url" in r && r.url.href).toBe(`${site}4`);
    expect(await open(site, net(chain(5)).via)).toBe(DOWN);
  });
  it("quem recusa é respeitado: uma tentativa só", async () => {
    for (const page of [{ status: 401 }, { status: 403 }, { status: 429 }, { status: 503, headers: { "cf-mitigated": "challenge" } }, { body: "<html><head><title>Just a moment...</title>" }]) {
      const { via, dialed } = net({ [site]: page });
      expect(await open(site, via)).toBe(BLOCKED);
      expect(dialed).toHaveLength(1);
    }
    for (const status of [404, 410, 500, 304]) expect(await open(site, net({ [site]: { status } }).via)).toMatchObject({ code: "DOWN" });
  });
  it("descompacta gzip e br; o limite vale para o tamanho aberto", async () => {
    const text = "pastel ".repeat(100);
    for (const [encoding, pack] of [["gzip", gzipSync], ["br", brotliCompressSync]] as const) {
      const page = (body: Buffer) => net({ [site]: { headers: { "content-encoding": encoding }, body } }).via;
      expect(await open(site, page(pack(text)))).toMatchObject({ bytes: Buffer.from(text) });
      const bomb = pack(Buffer.alloc(50_000_000));
      expect(bomb.length).toBeLessThan(100_000);
      expect(await open(site, page(bomb), { max: 200_000 })).toMatchObject({ code: "DOWN" });
    }
    // não pedimos, não abrimos
    expect(await open(site, net({ [site]: { headers: { "content-encoding": "deflate" }, body: deflateSync(text) } }).via)).toBe(DOWN);
    expect(await open(site, net({ [site]: { headers: { "content-encoding": "gzip" }, body: "não é gzip" } }).via)).toBe(DOWN);
  });
  it("página grande para no limite, com ou sem o tamanho avisado", async () => {
    let sent = 0;
    const endless = new Readable({ read() { sent += 100; this.push(Buffer.alloc(100, "a")); } });
    expect(await open(site, net({ [site]: { body: endless } }).via)).toMatchObject({ code: "DOWN", error: expect.stringContaining("pesada") });
    expect(sent).toBeLessThan(100_000);
    expect(endless.destroyed).toBe(true);
    const warned = new Readable({ read() {} });
    expect(await open(site, net({ [site]: { headers: { "content-length": "5000" }, body: warned } }).via)).toMatchObject({ code: "DOWN" });
    expect(warned.destroyed).toBe(true);
  });
  it("o prazo vale para o DNS, a conexão e o corpo que pinga", async () => {
    const never = () => new Promise<never>(() => {});
    const slow = net({ [site]: { body: new Readable({ read() {} }) } });
    const at = Date.now();
    for (const via of [{ ...slow.via, resolve: never }, { ...slow.via, dial: never }, slow.via]) expect(await open(site, via, { signal: AbortSignal.timeout(60) })).toBe(DOWN);
    expect(Date.now() - at).toBeLessThan(2000);
  });
});

describe("conexão de verdade", () => {
  let server: Server;
  let port = 0;
  const seen: { host?: string; url?: string }[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push({ host: req.headers.host, url: req.url });
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("cheguei");
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => server.close());

  it("o nome não é resolvido de novo: vale o endereço entregue (troca de DNS não adianta)", async () => {
    // este nome não existe: só chega porque a conexão usa o endereço dado
    const reply = await gate.dial(new URL(`http://nao-existe.loja.com.br:${port}/cardapio?a=1`), { address: "127.0.0.1", family: 4 }, {}, AbortSignal.timeout(3000));
    let text = "";
    for await (const c of reply.body) text += c;
    expect(text).toBe("cheguei");
    expect(seen).toEqual([{ host: `nao-existe.loja.com.br:${port}`, url: "/cardapio?a=1" }]);
  });
});
