import { baseScale, layoutTicket, type Page } from "@/lib/printer/layout";
import { paperDots, type CopyKind, type PrinterConfig } from "@/lib/printer/config";
import { encodePages, toBitmap } from "@/lib/printer/encode";
import { orderTickets, type TicketOrder, type TicketStore } from "@/lib/printer/ticket";

/* Desenha a comanda no navegador: a prévia da tela e o papel saem do mesmo desenho */

function context() {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  return ctx;
}

const fontOf = (px: number, bold: boolean, family: string) => `${bold ? 800 : 500} ${px}px ${family}`;

/** Páginas de um pedido. `only` monta só uma via (prévia), mesmo que a loja tenha posto zero dela. */
export async function orderPages(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Promise<Page[]> {
  await document.fonts?.ready;
  const family = getComputedStyle(document.body).fontFamily;
  const ctx = context();
  const p = paperDots(c);
  const measure = (t: string, px: number, bold: boolean) => {
    ctx.font = fontOf(px, bold, family);
    return ctx.measureText(t).width;
  };
  return orderTickets(o, c, store, only).flatMap((t) => layoutTicket(t.rows, { width: p.width, height: p.height, mm: p.mm, text: c.text, title: t.title, measure }));
}

export function drawPage(canvas: HTMLCanvasElement, page: Page, mm: number) {
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  const family = getComputedStyle(document.body).fontFamily;
  // sempre preto no branco, também no modo escuro: é papel
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, page.width, page.height);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "top";
  const line = Math.max(1, Math.round(baseScale(page.width, mm, "M") * 2));
  for (const x of page.pieces) {
    if (x.k === "fill") ctx.fillRect(x.x, x.y, x.w, x.h);
    else if (x.k === "dash") for (let i = 0; i < page.width; i += line * 6) ctx.fillRect(i, x.y, line * 3, line);
    else {
      ctx.fillStyle = x.white ? "#fff" : "#000";
      ctx.font = fontOf(x.px, x.bold, family);
      ctx.fillText(x.text, x.x, x.y + Math.round(x.px * 0.12));
      ctx.fillStyle = "#000";
    }
  }
}

/** O pedido inteiro (todas as vias) em comandos da impressora; null = nenhuma via se aplica a ele */
export async function orderBytes(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Promise<Uint8Array | null> {
  const p = paperDots(c);
  const pages = await orderPages(o, c, store, only);
  if (!pages.length) return null;
  const canvas = document.createElement("canvas");
  const bitmaps = pages.map((page) => {
    drawPage(canvas, page, p.mm);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    return toBitmap(ctx.getImageData(0, 0, page.width, page.height).data, page.width, page.height);
  });
  return encodePages(bitmaps, c, p);
}
