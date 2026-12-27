// Faz de conta que é a impressora de rede e compara o que chegou com o que o painel mandou
import net from "node:net";
import { receipt } from "./comanda.mjs";

const got = [];
const server = net.createServer((s) => s.on("data", (d) => got.push(d)).on("error", () => {}));
await new Promise((ok) => server.listen(9100, "127.0.0.1", ok));
const send = (key) => fetch(`http://127.0.0.1:28371/imprimir?impressora=${encodeURIComponent(process.argv[2])}&envio=${key}`, { method: "POST", body: receipt, headers: { Origin: "https://vitraa.com.br" } });
const t = Date.now();
const r = await send("windows-0001");
console.log(r.status, await r.text(), `${Date.now() - t} ms`);
await send("windows-0001");
await new Promise((ok) => setTimeout(ok, 3000));
const all = Buffer.concat(got);
const at = all.indexOf(receipt);
console.log(`mandou ${receipt.length}, chegou ${all.length}, começa em ${at}`);
if (at !== 0) console.log("início", all.subarray(0, 40).toString("hex"));
if (all.length > receipt.length) console.log("sobra", all.subarray(at + receipt.length, at + receipt.length + 40).toString("hex"));
process.exit(r.ok && all.equals(receipt) ? 0 : 1);
