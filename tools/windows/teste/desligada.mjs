// A impressora não atende: o pedido tem de ficar na fila do Windows, e o programa tem de dizer isso
import { receipt } from "./comanda.mjs";

const r = await fetch(`http://127.0.0.1:28371/imprimir?impressora=${encodeURIComponent(process.argv[2])}&envio=desligada-0001`, { method: "POST", body: receipt, headers: { Origin: "https://vitraa.com.br" } });
const j = await r.json();
console.log(r.status, j);
process.exit(j.erro === null && j.naFila === true ? 0 : 1);
