import { strips, type Bitmap, type Sheets } from "@/lib/printer/encode";

/*
 * Impressão pelo sistema do computador: a folha vai para um quadro escondido, e só ele é impresso. Com o painel
 * aberto pelo atalho (lib/printer/shortcut.ts) sai direto na impressora padrão; sem ele, o navegador abre a janela
 * de impressão e a página espera a pessoa.
 */

const CSS = "@page{margin:0}html,body{margin:0;background:#fff}canvas{display:block;margin:0 auto;max-width:100%;break-inside:avoid}div{break-after:page}div:last-child{break-after:auto}";

function draw(d: Document, b: Bitmap, from: number, to: number, mm: number) {
  const c = d.createElement("canvas");
  const width = b.bytesPerRow * 8;
  c.width = width;
  c.height = to - from;
  c.style.width = `${width / mm}mm`;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const image = ctx.createImageData(width, to - from);
  for (let y = from; y < to; y++)
    for (let x = 0; x < width; x++) {
      const v = b.data[y * b.bytesPerRow + (x >> 3)] & (0x80 >> (x & 7)) ? 0 : 255;
      image.data.set([v, v, v, 255], ((y - from) * width + x) * 4);
    }
  ctx.putImageData(image, 0, 0);
  return c;
}

export async function printSheets({ pages, mm, top }: Sheets): Promise<void> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0";
  document.body.append(frame);
  try {
    const w = frame.contentWindow as (Window & typeof globalThis) | null;
    if (!w) throw new Error("iframe");
    const sheet = new w.CSSStyleSheet();
    sheet.replaceSync(CSS);
    w.document.adoptedStyleSheets = [sheet];
    for (const b of pages) {
      const page = w.document.createElement("div");
      if (top) page.style.paddingTop = `${top / mm}mm`;
      for (const [from, to] of strips(b)) page.append(draw(w.document, b, from, to, mm));
      w.document.body.append(page);
    }
    // volta quando o navegador entregou ao sistema (ou quando a pessoa fechou a janela)
    w.print();
  } finally {
    window.setTimeout(() => frame.remove(), 1000);
  }
}
