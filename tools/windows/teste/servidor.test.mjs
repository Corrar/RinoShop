// Conversa com o programa como o painel conversa (e como quem não deveria).
//   EXE="caminho do Teste.exe" node --test tools/windows/teste/servidor.test.mjs   (no Linux, com MONO=mono)
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { escpos, tspl } from "../../../src/lib/printer/encode.ts";

const EXE = process.env.EXE;
const cmd = process.env.MONO ? [process.env.MONO, EXE] : [EXE];
const SITE = "https://vitraa.com.br";
const dir = mkdtempSync(join(tmpdir(), "vitraa-"));
const put = (f, t) => writeFileSync(join(dir, f), t);
const done = () => { try { return readFileSync(join(dir, "feito.txt"), "utf8").trim().split("\n").filter(Boolean); } catch { return []; } };
const papers = () => readdirSync(dir).filter((f) => f.startsWith("papel-"));
let child, port;

const call = (path, { method = "GET", body, headers = {} } = {}) =>
  new Promise((ok, fail) => {
    const r = http.request({ host: "127.0.0.1", port, path, method, headers: { Origin: SITE, ...(body ? { "Content-Length": body.length } : {}), ...headers }, agent: false }, (res) => {
      let t = "";
      res.on("data", (d) => (t += d)).on("end", () => ok({ status: res.statusCode, headers: res.headers, json: t ? JSON.parse(t) : null }));
    });
    r.on("error", fail).setTimeout(15000, () => r.destroy(new Error("demorou")));
    r.end(body);
  });
let n = 0;
const id = () => `envio-teste-${String(++n).padStart(4, "0")}`;
const print = (body, { key = id(), printer = "usb:vid_0416&pid_5011#a", extra = "" } = {}) => call(`/imprimir?impressora=${encodeURIComponent(printer)}&envio=${key}${extra}`, { method: "POST", body: Buffer.from(body) });

const page = { bytesPerRow: 72, height: 300, data: Uint8Array.from({ length: 72 * 300 }, (_, i) => (i * 37) & 255) };
const receipt = escpos([page], { kind: "roll", cut: true, feed: 4, gap: 2 }, { mm: 8, top: 0 });
const label = tspl([page, page], { kind: "label", width: 60, height: 40, gap: 2, feed: 0, cut: false }, { mm: 8, left: 8, top: 8 });

before(async () => {
  put("impressoras.txt", "");
  child = spawn(cmd[0], [...cmd.slice(1), dir, SITE, "29371", "29372"], { stdio: ["pipe", "pipe", "inherit"] });
  const line = await new Promise((ok) => child.stdout.once("data", (d) => ok(String(d))));
  port = Number(/porta (\d+)/.exec(line)[1]);
});
after(() => child.stdin.end("\n"));
beforeEach(() => {
  put("impressoras.txt", "usb:vid_0416&pid_5011#a|POS-80|Fila \"80\"|cupom|1\nfila:Rede|Rede ação|Rede|outra|0");
  put("resultado.txt", "ok");
  put("feito.txt", "");
  put("preparo.txt", "");
  put("abrir.txt", "");
});

test("diz o que achou, com acento e aspas no nome", async () => {
  const r = await call("/estado");
  assert.equal(r.status, 200);
  assert.match(r.json.inicio, /^[0-9a-f]{32}$/);
  delete r.json.inicio;
  assert.deepEqual(r.json, {
    app: "vitraa-impressora", versao: 1, abrir: false,
    impressoras: [
      { id: "usb:vid_0416&pid_5011#a", nome: "POS-80", tipo: "cupom", usb: true, fila: true, ligada: true },
      { id: "fila:Rede", nome: "Rede ação", tipo: "outra", usb: false, fila: true, ligada: false },
    ],
  });
  assert.equal(r.headers["access-control-allow-origin"], SITE);
  assert.deepEqual(done(), []);
  await call("/estado?acordado=1");
  assert.deepEqual(done(), ["acordado"]);
});

test("só o site do Vitraa é atendido", async () => {
  for (const headers of [{ Origin: "https://outro.com.br" }, { Origin: "null" }, { Origin: "" }, { Origin: "http://vitraa.com.br" }, { Origin: SITE + ".outro.com" }, { Host: "outro.com.br" }, { Host: `outro.com.br:${port}` }, { Host: "127.0.0.1" }]) {
    for (const method of ["GET", "OPTIONS"]) {
      const r = await call("/estado", { method, headers });
      assert.equal(r.status, 403, JSON.stringify(headers));
      assert.equal(r.headers["access-control-allow-origin"], undefined);
    }
    assert.equal((await call(`/imprimir?impressora=fila:Rede&envio=${id()}`, { method: "POST", body: Buffer.from(receipt), headers })).status, 403);
  }
  assert.deepEqual(done(), []);
  assert.equal((await call("/estado", { method: "OPTIONS" })).status, 204);
});

test("não atende fora deste computador", () => {
  const ip = Object.values(process.report.getReport().header.networkInterfaces ?? {}).find((i) => i.family === "IPv4" && !i.internal)?.address;
  if (!ip) return;
  return new Promise((ok, fail) => {
    const s = net.connect({ host: ip, port }, () => fail(new Error("atendeu em " + ip)));
    s.on("error", ok);
    s.setTimeout(3000, () => (s.destroy(), ok()));
  });
});

test("imprime exatamente o que o painel mandou", async () => {
  for (const bytes of [receipt, label]) {
    const had = papers();
    const r = await print(bytes);
    assert.deepEqual([r.status, r.json], [200, { erro: null, parcial: false, naFila: false, responde: false }]);
    const [file] = papers().filter((f) => !had.includes(f));
    assert.ok(Buffer.from(bytes).equals(readFileSync(join(dir, file))));
  }
});

test("só passam os comandos da comanda", async () => {
  const bad = {
    gaveta: [0x1b, 0x40, 0x1b, 0x70, 0, 25, 250],
    "gaveta depois da comanda": [...receipt, 0x1b, 0x70, 0, 25, 250],
    configuracao: [0x1b, 0x40, 0x1d, 0x28, 0x45, 3, 0, 1, 0x49, 0x4e],
    texto: [0x1b, 0x40, ...Buffer.from("oi")],
    "imagem cortada": [...receipt.subarray(0, 60)],
    vazio: [],
    pcl: [...Buffer.from("\x1b%-12345X@PJL\r\n")],
    "tspl estranho": [...Buffer.from("SIZE 60 mm,40 mm\r\nFORMATFLASH\r\n")],
    "tspl depois da etiqueta": [...label, ...Buffer.from("SET CUTTER ON\r\n")],
  };
  for (const [name, bytes] of Object.entries(bad)) assert.deepEqual([name, (await print(bytes)).json], [name, { erro: "comando" }]);
  assert.deepEqual(done(), []);
});

test("o mesmo envio não sai duas vezes, nem ao mesmo tempo", async () => {
  put("resultado.txt", "demora");
  const key = id();
  const all = await Promise.all([print(receipt, { key }), print(receipt, { key }), print(receipt, { key })]);
  all.push(await print(receipt, { key }));
  assert.deepEqual(all.map((r) => r.json.erro), [null, null, null, null]);
  assert.equal(done().length, 1);
});

test("não saiu nada: a mesma tentativa pode repetir. Saiu metade: não", async () => {
  const key = id();
  put("resultado.txt", "erro papel 0");
  assert.deepEqual((await print(receipt, { key })).json, { erro: "papel", parcial: false, naFila: false, responde: false });
  put("resultado.txt", "erro parada 1");
  assert.equal((await print(receipt, { key })).json.parcial, true);
  put("resultado.txt", "ok");
  assert.deepEqual((await print(receipt, { key })).json, { erro: "parada", parcial: true, naFila: false, responde: false });
  assert.equal(done().length, 2);
});

test("trocou o cabo de entrada: acha a mesma impressora, e nunca outra", async () => {
  assert.equal((await print(receipt, { printer: "usb:vid_0416&pid_5011#outra" })).status, 200);
  assert.equal((await print(receipt, { printer: "usb:vid_9999&pid_5011#a" })).json.erro, "desligada");
  assert.equal((await print(receipt, { printer: "fila:Rede" })).json.erro, "desligada");
  put("impressoras.txt", "usb:vid_0416&pid_5011#a|A||cupom|1\nusb:vid_0416&pid_5011#b|B||cupom|1");
  assert.equal((await print(receipt, { printer: "usb:vid_0416&pid_5011#c" })).json.erro, "desligada");
  assert.equal(done().length, 1);
});

test("fila, conferência e preparo", async () => {
  put("resultado.txt", "fila");
  assert.deepEqual((await print(receipt, { extra: "&confere=1" })).json, { erro: null, parcial: false, naFila: true, responde: true });
  const prep = () => call("/preparar?impressora=" + encodeURIComponent("usb:vid_0416&pid_5011#a"), { method: "POST" });
  assert.deepEqual([(await prep()).json, done().length], [{ erro: null }, 1], "já tem fila: não pede nada");
  put("impressoras.txt", "usb:vid_0416&pid_5011#a|A||cupom|1");
  put("preparo.txt", "recusado");
  assert.deepEqual((await prep()).json, { erro: "recusado" });
});

test("abrir ao ligar: só as telas de pedidos, no navegador de quem pediu", async () => {
  const go = (path, on = "1", agent = "Mozilla/5.0 Chrome/159.0 Safari/537.36 Edg/159.0") => call(`/abrir?ligado=${on}&caminho=${encodeURIComponent(path)}`, { method: "POST", headers: { "User-Agent": agent } });
  assert.equal((await go("/painel/pedidos")).status, 200);
  await go("/equipe/pastelaria-boa", "0", "Mozilla/5.0 Chrome/159.0");
  assert.deepEqual(done(), ["abrir True /painel/pedidos msedge.exe", "abrir False /equipe/pastelaria-boa chrome.exe"]);
  for (const p of ["/painel", "//outro.com", "/painel/pedidos\" --x", "/equipe/a/../b", "/painel/pedidos\n"]) assert.equal((await go(p)).status, 400, p);
});

const raw = (text, wait = 3000) =>
  new Promise((ok) => {
    let t = "";
    const s = net.connect(port, "127.0.0.1", () => s.write(text));
    s.on("data", (d) => (t += d)).on("close", () => ok(t)).on("error", () => ok(t));
    s.setTimeout(wait, () => s.destroy());
  });
test("pedido torto não derruba nem passa", async () => {
  const H = `Host: 127.0.0.1:${port}\r\nOrigin: ${SITE}\r\n`;
  for (const t of ["\r\n\r\n", "GET\r\n\r\n", `GET http://x/estado HTTP/1.1\r\n${H}\r\n`, `GET /estado HTTP/1.1\r\n${H}Origin: https://outro.com\r\n\r\n`, `POST /imprimir HTTP/1.1\r\n${H}Transfer-Encoding: chunked\r\n\r\n`, `POST /imprimir HTTP/1.1\r\n${H}Content-Length: 99999999\r\n\r\n`, `POST /imprimir HTTP/1.1\r\n${H}Content-Length: -1\r\n\r\n`, `GET /estado?x=%zz HTTP/1.1\r\n${H}: \r\n\r\n`, "A".repeat(40000)]) {
    const answer = await raw(t);
    assert.ok(answer === "" || answer.startsWith("HTTP/1.1 400"), t.slice(0, 60) + " → " + answer.slice(0, 40));
  }
  const slow = Array.from({ length: 30 }, () => net.connect(port, "127.0.0.1").on("error", () => {}));
  await new Promise((r) => setTimeout(r, 300));
  slow.forEach((s) => s.destroy());
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await call("/estado")).status, 200);
  assert.equal((await call("/outra")).status, 404);
  assert.deepEqual(done(), []);
});

test("nomes: cupom, escritório ou não sei", () => {
  const rows = [
    ["nome|POS-80|", "cupom"], ["nome|OIA-8371 |", "cupom"], ["nome|EPSON TM-T20X Receipt|ESC/POS", "cupom"], ["nome|ELGIN i9(USB)|", "cupom"], ["nome|MP-4200 TH|", "cupom"], ["nome|Printer-80|", "cupom"], ["nome|XP-80C|", "cupom"], ["nome|ZDesigner GC420t|EPL", "cupom"],
    ["nome|HP LaserJet M404|PCL,PJL", "escritorio"], ["nome|HPDeskJet 2700 series|PCL3GUI,PJL,URF", "escritorio"], ["nome|EPSON L3250 Series|ESCPL2,BDC,D4", "escritorio"], ["nome|Canon G3010 series|BJRaster3", "escritorio"], ["nome|Brother DCP-L2540|PJL,PCL", "escritorio"],
    ["nome|Impressora USB|", "outra"], ["nome|USB Printing Support|", "outra"],
    ["virtual|Microsoft Print to PDF|PORTPROMPT:|Microsoft Print To PDF", "True"], ["virtual|OneNote (Desktop)|nul:|x", "True"], ["virtual|Fax|SHRFAX:|Microsoft Shared Fax Driver", "True"], ["virtual|Cozinha|IP_10.0.0.9|Generic / Text Only", "False"],
    ["id|\\\\?\\usb#vid_0416&pid_5011#5&2F0&0&1#{28d78fad-5a12-11d1-ae5b-0000f803a8c2}", "usb:vid_0416&pid_5011#5&2f0&0&1"],
    ["aparelho|USBPRINT\\POS-80_PRINTER\\7&ABC&0&USB001", "POS-80 PRINTER"], ["aparelho|", "Impressora USB"], ["aparelho|USBPRINT\\UnknownPrinter\\7&1", "Impressora USB"],
  ];
  const out = spawnSync(cmd[0], [...cmd.slice(1), "--nomes"], { input: rows.map((r) => r[0]).join("\n") + "\n", encoding: "utf8" }).stdout.trim().split(/\r?\n/);
  assert.deepEqual(rows.map((r, i) => [r[0], out[i]]), rows);
});
