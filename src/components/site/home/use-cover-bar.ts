import { useLayoutEffect, type RefObject } from "react";
import { systemBar } from "@/components/theme/bar-color";

const DARK = "#26211d";

/** A cor média do alto da foto, já com o escurecido do topo; `null` se a foto ainda não carregou ou não deixa ler */
function topColor(img: HTMLImageElement): string | null {
  if (!img.complete || !img.naturalWidth) return null;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const g = c.getContext("2d");
    if (!g) return null;
    g.drawImage(img, 0, 0, img.naturalWidth, Math.max(1, img.naturalHeight * 0.05), 0, 0, 1, 1);
    const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data;
    if (a < 250) return null;
    return `#${[r, gr, b].map((v) => Math.round(v * 0.62).toString(16).padStart(2, "0")).join("")}`;
  } catch {
    // foto de outro endereço: o navegador não deixa ler os pixels
    return null;
  }
}

/** No celular, a barra do relógio acompanha a foto que está no topo do Início, como na capa da loja */
export function useCoverBar(track: RefObject<HTMLDivElement | null>, on: boolean, index: number) {
  useLayoutEffect(() => {
    const el = track.current;
    const slide = el?.children[index];
    if (!on || !el || !slide) return;
    const bar = systemBar();
    const owner = {};
    const img = slide.querySelector("img");
    let visible = el.getBoundingClientRect().bottom > 0;
    const paint = () => bar.setCover(owner, { color: (img && topColor(img)) ?? DARK, visible });
    paint();
    img?.addEventListener("load", paint);
    const seen = new IntersectionObserver(
      (list) => {
        visible = list[list.length - 1].isIntersecting;
        paint();
      },
      { rootMargin: "-80px 0px 0px 0px" },
    );
    seen.observe(el);
    return () => {
      img?.removeEventListener("load", paint);
      seen.disconnect();
      bar.setCover(owner, null);
    };
  }, [track, on, index]);
}
