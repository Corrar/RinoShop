import "server-only";
import { createHash } from "node:crypto";
import { MAX_IMAGE_TEXT, MAX_PDF_PAGES, MAX_PDF_TEXT, MAX_PHOTOS, PDF_PAGES_PER_READ } from "./limits";
import { pdfPages } from "./pdf";

/** Fotos e PDFs que o navegador mandou, conferidos no servidor. O tipo vem dos primeiros bytes, nunca do nome. */

export type PhotoImage = { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" };
export type PhotoPdf = { data: string; mediaType: "application/pdf"; pages: number };
export type PhotoSource = PhotoImage | PhotoPdf;
export const isPdf = (s: PhotoSource): s is PhotoPdf => s.mediaType === "application/pdf";

/** chamadas ao modelo que o arquivo gasta na leitura */
export const readUnits = (s: PhotoSource) => (isPdf(s) ? Math.ceil(s.pages / PDF_PAGES_PER_READ) : 1);
/** marca do arquivo (o bilhete da conferência diz quais já foram lidos) */
export const sourceMark = (s: PhotoSource) => createHash("sha256").update(s.data).digest("base64url").slice(0, 22);

const HEAD = /^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,/;
const BAD = "Não consegui abrir um dos arquivos. Envie foto (JPG ou PNG) ou PDF.";

function typeOf(b: Buffer): PhotoSource["mediaType"] | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return b.toString("latin1", 0, 5) === "%PDF-" ? "application/pdf" : null;
}

export type SourcesResult = { ok: true; sources: PhotoSource[]; units: number } | { ok: false; status: number; error: string };

export function readSources(list: unknown): SourcesResult {
  const no = (error: string, status = 400) => ({ ok: false as const, status, error });
  if (!Array.isArray(list) || !list.length || list.length > MAX_PHOTOS) return no("Fotos inválidas.");
  const sources: PhotoSource[] = [];
  for (const s of list) {
    const head = typeof s === "string" && s.length <= MAX_PDF_TEXT ? HEAD.exec(s.slice(0, 40)) : null;
    if (!head) return no(typeof s === "string" && s.length > MAX_PDF_TEXT ? "Esse arquivo é grande demais. Envie em partes ou mande fotos das páginas." : BAD);
    const data = (s as string).slice(head[0].length);
    if (!data || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return no(BAD);
    const mediaType = typeOf(Buffer.from(data.slice(0, 32), "base64"));
    if (!mediaType) return no(BAD);
    if (mediaType !== "application/pdf") {
      if (data.length > MAX_IMAGE_TEXT) return no("Uma das fotos ficou pesada demais. Tire de novo, um pouco mais de longe.");
      sources.push({ data, mediaType });
      continue;
    }
    const pdf = pdfPages(Buffer.from(data, "base64"));
    if (!pdf.ok) return no(pdf.why === "locked" ? "Esse PDF tem senha. Salve uma cópia sem senha e envie de novo." : "Não consegui abrir esse PDF. Mande fotos das páginas.");
    if (pdf.pages > MAX_PDF_PAGES) return no(`Esse PDF tem ${pdf.pages} páginas. Envie até ${MAX_PDF_PAGES} por vez.`);
    sources.push({ data, mediaType, pages: pdf.pages });
  }
  const units = sources.reduce((n, s) => n + readUnits(s), 0);
  if (units > MAX_PHOTOS) return no("É arquivo demais de uma vez. Envie em duas partes.");
  return { ok: true, sources, units };
}
