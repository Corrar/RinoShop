import { BASELINE, baseScale, layoutTicket, type Page as Sheet } from "@/lib/printer/layout";
import { paperDots, testHeight, type CopyKind, type PrinterConfig } from "@/lib/printer/config";
import { emojiInk, splitEmoji } from "@/lib/printer/emoji";
import { encodePages, toBitmap, type Bitmap, type Sheets } from "@/lib/printer/encode";
import { orderTickets, type TicketOrder, type TicketStore } from "@/lib/printer/ticket";
import { ticketFont } from "./font";
import { loadLogo, logoArt, within } from "./logo";

/* Desenha a comanda no navegador: a prévia da tela e o papel saem do mesmo desenho */

function context() {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  return ctx;
}

const fontOf = (px: number, bold: boolean) => `${bold ? 800 : 500} ${px}px ${ticketFont.style.fontFamily}`;
/** a letra da comanda só é baixada quando alguém imprime; se demorar, sai com a do aparelho */
const fontReady = () => within(Promise.all([document.fonts?.load(fontOf(24, false)), document.fonts?.load(fontOf(24, true))]), 4000);

/** Folha pronta para desenhar: o encaixe e de quem é a logo */
export type Page = Sheet & { logo: string | null };

/** Páginas de um pedido. `only` monta só uma via (prévia), mesmo que a loja tenha posto zero dela. */
export async function orderPages(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Promise<Page[]> {
  const tickets = orderTickets(o, c, store, only);
  const url = tickets.some((t) => t.rows.some((r) => r.k === "logo")) ? (store.logoUrl ?? null) : null;
  const [logo] = await Promise.all([loadLogo(url), fontReady()]);
  const ctx = context();
  const p = paperDots(c);
  const measure = (t: string, px: number, bold: boolean) => {
    ctx.font = fontOf(px, bold);
    return ctx.measureText(t).width;
  };
  return tickets.flatMap((t) => layoutTicket(t.rows, { width: p.width, height: p.height, mm: p.mm, text: c.text, title: t.title, alert: t.alert, measure, logo }).map((page) => ({ ...page, logo: url })));
}

/** Emoji em uma cor só: no preto da faixa, o ❌ colorido sumiria. `y` é a linha em que a letra se apoia. */
function drawEmoji(ctx: CanvasRenderingContext2D, t: string, x: number, y: number, tall: number, white: boolean) {
  const { font } = ctx;
  const px = Number.parseFloat(font.match(/([\d.]+)px/)?.[1] ?? "24");
  const [w, h, base] = [Math.ceil(ctx.measureText(t).width) + 4, Math.ceil(px * 1.5 * tall), Math.round(px * 1.15 * tall)];
  const one = context();
  one.canvas.width = w;
  one.canvas.height = h;
  one.font = font;
  one.setTransform(1, 0, 0, tall, 2, base);
  one.fillText(t, 0, 0);
  const image = one.getImageData(0, 0, w, h);
  const v = white ? 255 : 0;
  emojiInk(image.data, w, h).forEach((on, i) => image.data.set([v, v, v, on ? 255 : 0], i * 4));
  one.putImageData(image, 0, 0);
  ctx.drawImage(one.canvas, Math.round(x) - 2, y - base);
}

export function drawPage(canvas: HTMLCanvasElement, page: Page, mm: number) {
  canvas.width = page.width;
  canvas.height = page.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  // sempre preto no branco, também no modo escuro: é papel
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, page.width, page.height);
  ctx.fillStyle = "#000";
  ctx.textBaseline = "alphabetic";
  const line = Math.max(1, Math.round(baseScale(page.width, mm, "M") * 2));
  for (const x of page.pieces) {
    if (x.k === "fill") ctx.fillRect(x.x, x.y, x.w, x.h);
    else if (x.k === "dash") for (let i = 0; i < page.width; i += line * 5) ctx.fillRect(i, x.y, line * 3, line);
    else if (x.k === "logo") {
      const art = page.logo && logoArt(page.logo, x.w, x.h);
      if (art) ctx.drawImage(art, x.x, x.y);
    } else {
      ctx.fillStyle = x.white ? "#fff" : "#000";
      ctx.font = fontOf(x.px, x.bold);
      const tall = x.tall ?? 1;
      const y = x.y + Math.round(x.px * BASELINE * tall);
      let at = x.x;
      for (const part of splitEmoji(x.text)) {
        if (part.emoji) drawEmoji(ctx, part.t, at, y, tall, Boolean(x.white));
        else {
          ctx.setTransform(1, 0, 0, tall, at, y);
          ctx.fillText(part.t, 0, 0);
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        at += ctx.measureText(part.t).width;
      }
      ctx.fillStyle = "#000";
    }
  }
}

/**
 * O teste de conexão: pequeno, para um comando errado não gastar meio rolo em símbolos, e do mesmo jeito que o
 * pedido vai (imagem). As barras dos lados mostram se algo ficou cortado.
 */
export async function drawTest(canvas: HTMLCanvasElement, c: PrinterConfig) {
  await fontReady();
  const p = paperDots(c);
  canvas.width = p.width;
  canvas.height = testHeight(c);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  const bar = 2 * p.mm;
  const tall = Math.min(canvas.height, 13 * p.mm);
  ctx.fillRect(0, 0, bar, tall);
  ctx.fillRect(p.width - bar, 0, bar, tall);
  ctx.textAlign = "center";
  const line = (t: string, bold: boolean, mm: number, y: number) => {
    ctx.font = fontOf(mm * p.mm, bold);
    const room = p.width - 2 * bar - 2 * p.mm;
    ctx.fillText(t, p.width / 2, y * p.mm, room);
  };
  line("TESTE VITRAA", true, 5, 5.4);
  line("Pão, maçã e café R$ 12,50", false, 3.4, 10.4);
}

async function testBitmap(c: PrinterConfig): Promise<Bitmap> {
  const canvas = document.createElement("canvas");
  await drawTest(canvas, c);
  const { width, height } = canvas;
  return toBitmap(canvas.getContext("2d")!.getImageData(0, 0, width, height).data, width, height);
}
const sheets = (pages: readonly Bitmap[], c: PrinterConfig): Sheets => {
  const { mm, top } = paperDots(c);
  return { pages, mm, top };
};

export const testBytes = async (c: PrinterConfig): Promise<Uint8Array> => encodePages([await testBitmap(c)], c, paperDots(c));
export const testSheets = async (c: PrinterConfig): Promise<Sheets> => sheets([await testBitmap(c)], c);

async function orderBitmaps(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Promise<Bitmap[] | null> {
  const p = paperDots(c);
  const pages = await orderPages(o, c, store, only);
  if (!pages.length) return null;
  const canvas = document.createElement("canvas");
  return pages.map((page) => {
    drawPage(canvas, page, p.mm);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    return toBitmap(ctx.getImageData(0, 0, page.width, page.height).data, page.width, page.height);
  });
}

/** O pedido inteiro (todas as vias) em comandos da impressora; null = nenhuma via se aplica a ele */
export async function orderBytes(o: TicketOrder, c: PrinterConfig, store: TicketStore, only?: CopyKind): Promise<Uint8Array | null> {
  const pages = await orderBitmaps(o, c, store, only);
  return pages && encodePages(pages, c, paperDots(c));
}
/** O mesmo pedido em folhas, para a impressora do computador */
export async function orderSheets(o: TicketOrder, c: PrinterConfig, store: TicketStore): Promise<Sheets | null> {
  const pages = await orderBitmaps(o, c, store);
  return pages && sheets(pages, c);
}
