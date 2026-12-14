// Gera src/data/municipios.json a partir da API de localidades do IBGE (dados públicos).
// Formato compacto: [códigoIBGE, nome, UF, códigoDaRegiãoImediata], em ordem alfabética.
// Uso: node scripts/gen-municipios.mjs  (municípios novos são raros; rode quando o IBGE criar um)
import { writeFile } from "node:fs/promises";

const res = await fetch("https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado");
if (!res.ok) throw new Error(`IBGE respondeu ${res.status}`);
const rows = await res.json();
const list = rows
  .map((m) => [m["municipio-id"], m["municipio-nome"], m["UF-sigla"], m["regiao-imediata-id"]])
  .sort((a, b) => a[1].localeCompare(b[1], "pt-BR") || a[2].localeCompare(b[2]));
await writeFile(new URL("../src/data/municipios.json", import.meta.url), JSON.stringify(list) + "\n");
console.log(`${list.length} municípios`);
