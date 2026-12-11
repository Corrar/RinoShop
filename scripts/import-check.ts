/* Verificações da importação de produtos por planilha: npx tsx scripts/import-check.ts */
import { parseDelimited, parseProductSheet } from "../src/lib/product-import";

let ok = 0;
let bad = 0;
function eq(label: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`✗ ${label}\n  esperado ${w}\n  veio     ${g}`);
  }
}

// colado do Excel/Sheets (tab), cabeçalho fora de ordem e com acento
let r = parseProductSheet("Seção\tNome\tPreço\tDescrição\nLanches\tX-Burger\tR$ 18,90\tPão, carne e queijo\nBebidas\tCoca 2L\t12.5\t");
eq("tab header", r.hasHeader, true);
eq("tab rows", r.rows.map((x) => [x.name, x.price, x.section, x.description, x.line]), [
  ["X-Burger", 1890, "Lanches", "Pão, carne e queijo", 2],
  ["Coca 2L", 1250, "Bebidas", "", 3],
]);

// CSV do Excel BR (;), aspas e BOM
r = parseProductSheet('﻿produto;valor;promoção\n"Pizza ""grande""";1.234,50;1.000,00\nPastel;8;9');
eq("semicolon rows", r.rows.map((x) => [x.name, x.price, x.promoPrice]), [
  ['Pizza "grande"', 123450, 100000],
  ["Pastel", 800, null],
]);
eq("promo maior ignorada", r.issues.length, 1);

// sem cabeçalho, vírgula
r = parseProductSheet("Coxinha,6.5,Frango com catupiry\nEsfiha,abc\n,5\nCoxinha,7", "Salgados");
eq("no header", r.hasHeader, false);
eq("no header rows", r.rows.map((x) => [x.name, x.price, x.section, x.description]), [["Coxinha", 650, "Salgados", "Frango com catupiry"]]);
eq("no header issues", r.issues.map((i) => i.line), [2, 3, 4]);

// CRLF e linhas vazias
eq("crlf", parseDelimited("a;b\r\n\r\nc;d\r\n"), [["a", "b"], ["c", "d"]]);
eq("quoted newline", parseDelimited('"linha\num";2\n'), [["linha\num", "2"]]);
eq("empty", parseProductSheet("   \n").rows.length, 0);

console.log(`${ok} ok, ${bad} falha(s)`);
process.exit(bad ? 1 : 0);
