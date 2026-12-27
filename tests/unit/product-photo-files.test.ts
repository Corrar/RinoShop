import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { MAX_PDF_PAGES } from "@/lib/product-photo/limits";
import { readSources } from "@/lib/product-photo/files";
import { pdfPages } from "@/lib/product-photo/pdf";

const JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]).toString("base64")}`;
const url = (b: Buffer | string, type = "application/pdf") => `data:${type};base64,${Buffer.from(b as string, "latin1").toString("base64")}`;

/** PDF simples: um objeto por página */
const plain = (pages: number, count = pages, more = "") =>
  Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count ${count} /Kids [${Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(" ")}] >>\nendobj\n${Array.from({ length: pages }, (_, i) => `${i + 3} 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n`).join("")}${more}trailer << /Root 1 0 R >>\n%%EOF`,
    "latin1",
  );
/** PDF 1.5: as páginas ficam dentro de um objeto comprimido */
const packed = (pages: number, count = pages, break_ = false) => {
  const dicts = [`<< /Type /Pages /Count ${count} /Kids [] >>`, ...Array.from({ length: pages }, () => "<</Type/Page/Parent 2 0 R>>")];
  let at = 0;
  const head = dicts.map((d, i) => {
    const s = `${i + 2} ${at}`;
    at += d.length + 1;
    return s;
  }).join(" ") + " ";
  const body = deflateSync(Buffer.from(head + dicts.join(" "), "latin1"));
  if (break_) body.fill(0xff, 0, 12);
  return Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n90 0 obj\n<< /Type /ObjStm /N ${dicts.length} /First ${head.length} /Filter /FlateDecode /Length ${body.length} >>\nstream\n`, "latin1"),
    body,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
};

describe("pdfPages", () => {
  it("conta as páginas do PDF simples e do comprimido", () => {
    expect(pdfPages(plain(3))).toEqual({ ok: true, pages: 3 });
    expect(pdfPages(packed(5))).toEqual({ ok: true, pages: 5 });
  });
  it("a mesma página salva de novo (atualização do arquivo) conta uma vez", () => {
    expect(pdfPages(plain(2, 2, "3 0 obj\n<< /Type /Page /Parent 2 0 R /Rotate 90 >>\nendobj\n"))).toEqual({ ok: true, pages: 2 });
  });
  it("arquivo que mente para menos não engana: vale o maior número", () => {
    expect(pdfPages(plain(12, 1))).toEqual({ ok: true, pages: 12 });
    expect(pdfPages(plain(1, 40))).toEqual({ ok: true, pages: 40 });
    expect(pdfPages(Buffer.from(plain(12, 1).toString("latin1").replaceAll("/Type /Page ", "/Type /P#61ge "), "latin1"))).toEqual({ ok: true, pages: 12 });
  });
  it("com senha, sem páginas ou com pedaço ilegível: recusa", () => {
    expect(pdfPages(plain(1, 1, "9 0 obj\n<< /Filter /Standard >>\nendobj\ntrailer << /Encrypt 9 0 R >>\n"))).toEqual({ ok: false, why: "locked" });
    expect(pdfPages(Buffer.from("%PDF-1.4\nnada aqui\n%%EOF"))).toEqual({ ok: false, why: "broken" });
    expect(pdfPages(packed(3, 3, true))).toEqual({ ok: false, why: "broken" });
  });
  it("bomba de compressão e texto feito para travar não prendem o servidor", () => {
    const bomb = deflateSync(Buffer.alloc(60_000_000, 0x20));
    const file = Buffer.concat([Buffer.from("%PDF-1.5\n9 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >>\nstream\n"), bomb, Buffer.from("\nendstream\nendobj\n")]);
    const at = Date.now();
    expect(pdfPages(file)).toEqual({ ok: false, why: "broken" });
    expect(pdfPages(Buffer.from("%PDF-1.4\n" + "1".repeat(2_000_000) + " 0 obj" + " /Type".repeat(200_000)))).toEqual({ ok: false, why: "broken" });
    expect(Date.now() - at).toBeLessThan(3000);
  });
});

describe("pdfPages: arquivo fora do padrão", () => {
  /** PDF com os objetos dados; o 1 aponta para as páginas em 2 */
  const made = (...objs: string[]) => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n${objs.map((o) => `${o}\nendobj\n`).join("")}%%EOF`, "latin1");
  const page = (n: number) => `${n} 0 obj\n<< /Type /Page /Parent 2 0 R >>`;
  const broken = { ok: false, why: "broken" };

  it("comentário e texto dentro do objeto não mudam a conta", () => {
    expect(pdfPages(made("2 0 obj\n<< /Type %a\n/Pages /Count 2 /Kids %b\n[3 0 R 4 0 R] >>", "3 0 obj\n<< /Type%c\r/Page >>", "4 0 obj\n<< /Type /Page /Nota (50% \\) /Type /Page) >>"))).toEqual({ ok: true, pages: 2 });
  });
  it("grupos de páginas dentro de grupos, e lista em outro objeto", () => {
    expect(pdfPages(made("2 0 obj\n<< /Type /Pages /Count 3 /Kids [5 0 R 3 0 R] >>", page(3), "5 0 obj\n<< /Type /Pages /Parent 2 0 R /Count 2 /Kids 8 0 R >>", page(6), page(7), "8 0 obj\n[6 0 R 7 0 R]"))).toEqual({ ok: true, pages: 3 });
  });
  it("a página que aparece mais de uma vez conta todas as vezes", () => {
    expect(pdfPages(made(`2 0 obj\n<< /Type /Pages /Count 1 /Kids [${"3 0 R ".repeat(12)}] >>`, page(3)))).toEqual({ ok: true, pages: 12 });
  });
  it("recusa quando não dá para seguir das páginas até o fim", () => {
    for (const file of [
      made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R 9 0 R] >>", page(3)),
      made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R 4 0 R] >>", page(3), "4 0 obj\n<< /Type 7 0 R >>"),
      made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>", page(3), "3 0 obj\n<< /Tipo /Outro >>"),
      made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [2 0 R 3 0 R] >>", page(3)),
      made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R", page(3)),
      made(page(3)),
    ])
      expect(pdfPages(file)).toEqual(broken);
  });
  it("pedaço comprimido grande ou mal montado responde rápido", () => {
    const pack = (head: string, body: Buffer) => {
      const z = deflateSync(Buffer.concat([Buffer.from(head), body]));
      return Buffer.concat([made("2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>", page(3)), Buffer.from(`\n9 0 obj\n<< /Type /ObjStm /N 1 /First ${head.length} /Filter /FlateDecode >>\nstream\n`), z, Buffer.from("\nendstream\nendobj\n")]);
    };
    const size = 9_000_000;
    const files = [
      pack(Array.from({ length: 8 }, (_, i) => `${20 + 2 * i} 0 ${21 + 2 * i} ${size} `).join(""), Buffer.alloc(size, "#aa ")),
      pack("20 0 ", Buffer.alloc(size, "#61")),
      pack("20 0 ", Buffer.alloc(size, "/Kids[")),
      pack("1 1 ".repeat(size / 4), Buffer.from(" ")),
      // muitas citações da lista de páginas no mesmo objeto
      pack("20 0 ", Buffer.from(`<<${"/Pages 2 0 R ".repeat(size / 13)}>>`)),
    ];
    for (const file of files) {
      const at = Date.now();
      pdfPages(file);
      expect(Date.now() - at).toBeLessThan(1500);
    }
  });
});

describe("readSources", () => {
  it("aceita foto e PDF; o tipo vem dos primeiros bytes, não do nome", () => {
    const r = readSources([JPG, PNG.replace("image/png", "image/jpeg"), url(plain(3))]);
    expect(r).toMatchObject({ ok: true, units: 4, sources: [{ mediaType: "image/jpeg" }, { mediaType: "image/png" }, { mediaType: "application/pdf", pages: 3 }] });
  });
  it("PDF falso (outro arquivo com nome de PDF) e foto falsa são recusados", () => {
    for (const bad of [url("<html>oi</html>"), url("PK\u0003\u0004zip"), url("GIF89a", "image/jpeg"), "data:image/gif;base64,R0lG", "x", 3])
      expect(readSources([bad])).toMatchObject({ ok: false, status: 400 });
  });
  it("PDF com páginas demais diz quantas tem e quantas cabem", () => {
    expect(readSources([url(plain(14))])).toEqual({ ok: false, status: 400, error: `Esse PDF tem 14 páginas. Envie até ${MAX_PDF_PAGES} por vez.` });
    expect(readSources([url(plain(1, 1, "trailer << /Encrypt 9 0 R >>"))])).toMatchObject({ ok: false, error: "Esse PDF tem senha. Salve uma cópia sem senha e envie de novo." });
  });
  it("a soma de fotos e páginas também tem limite", () => {
    expect(readSources([url(plain(8)), JPG])).toMatchObject({ ok: true, units: 5 });
    expect(readSources([url(plain(8)), JPG, JPG])).toEqual({ ok: false, status: 400, error: "É arquivo demais de uma vez. Envie em duas partes." });
    expect(readSources([])).toMatchObject({ ok: false });
    expect(readSources(Array(6).fill(JPG))).toMatchObject({ ok: false });
  });
});
