// O cabo USB é um caminho do Windows em que se escreve: aqui, um cano (pipe) que lê tudo, trava no meio ou nunca lê
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { receipt } from "./comanda.mjs";

const file = join(mkdtempSync(join(tmpdir(), "vitraa-")), "comanda.bin");
writeFileSync(file, receipt);
// maior que a memória do cano: o que trava é a leitura, como na impressora sem papel
const long = file + ".longa";
writeFileSync(long, Buffer.concat(Array(6).fill(receipt)));
const run = (path, files) =>
  new Promise((ok) => {
    let t = "";
    spawn(process.env.EXE, ["--cabo", path, ...files], { stdio: ["ignore", "pipe", "inherit"] })
      .on("close", () => ok(t.trim().split(/\r?\n/)))
      .stdout.on("data", (d) => (t += d));
  });
/** `limits`: quantos bytes cada conexão lê antes de travar */
async function cable(name, limits, files) {
  const path = `\\\\.\\pipe\\vitraa-${process.pid}-${name}`;
  const papers = [];
  const server = net.createServer((s) => {
    const paper = [];
    const limit = limits[papers.length] ?? Infinity;
    papers.push(paper);
    let n = 0;
    s.on("data", (d) => {
      paper.push(d);
      n += d.length;
      if (n >= limit) s.pause();
    }).on("error", () => {});
  });
  await new Promise((ok) => server.listen(path, ok));
  const said = await run(path, files);
  server.close();
  return { said, papers: papers.map((p) => Buffer.concat(p)) };
}

assert.deepEqual(await run("\\\\.\\pipe\\vitraa-nao-existe", [file]), ["desligada False"]);
const [good, stuck] = await Promise.all([cable("bom", [], [file, file]), cable("trava", [30000], [long, file])]);
assert.deepEqual(good.said, ["ok False", "ok False"]);
assert.ok(good.papers.every((p) => p.equals(receipt)), "chegou tudo, igual");
assert.deepEqual(stuck.said, ["parada True", "ok False"]);
const blank = stuck.papers[1].length - receipt.length;
assert.ok(blank > 128 * 156 && stuck.papers[1].subarray(0, blank).every((b) => b === 0) && stuck.papers[1].subarray(blank).equals(receipt), "antes do próximo, completa a imagem cortada");
console.log("cabo ok");
process.exit(0);
