// Junta o cabeçalho (.cmd) e o programa (.cs) num arquivo só: public/programas/Vitraa-Impressora.cmd
//   node tools/windows/gerar.mjs
// O mesmo arquivo é um .cmd e um código C#: o que é do .cmd fica dentro de um comentário do C#.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
export const OUT = here("../../public/programas/Vitraa-Impressora.cmd");

export function build() {
  const head = readFileSync(here("cabecalho.cmd"), "utf8");
  const code = readFileSync(here("VitraaImpressora.cs"), "utf8");
  // a janela preta do Windows não mostra acento direito, e "*/" antes da hora encerraria o comentário
  if (/[^\x00-\x7f]/.test(head)) throw new Error("cabecalho.cmd: sem acento");
  if (!head.startsWith("/* 2>nul") || head.indexOf("*/") !== head.length - 3) throw new Error("cabecalho.cmd: o comentário tem de ir do começo ao fim");
  return (head + code).replace(/\r?\n/g, "\r\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(OUT, build());
