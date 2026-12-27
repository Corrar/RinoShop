"use client";

import { useEffect, useRef, useState } from "react";
import { logoBox } from "@/lib/printer/layout";
import { loadLogo, logoArt } from "./logo";

/** rolo de 80 mm a 203 dpi: a comanda do sistema usa a mesma logo da impressora */
const [WIDTH, MM] = [576, 8];

/** Logo em preto e branco na comanda impressa pelo sistema. Não carregou: não ocupa lugar. */
export function TicketLogo({ url }: { url: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let stop = false;
    void loadLogo(url).then((ink) => {
      if (ink && !stop) setBox(logoBox(ink, WIDTH, MM));
    });
    return () => {
      stop = true;
    };
  }, [url]);
  useEffect(() => {
    const art = box && logoArt(url, box.w, box.h);
    if (art) ref.current?.getContext("2d")?.drawImage(art, 0, 0);
  }, [box, url]);
  return box && <canvas ref={ref} width={box.w} height={box.h} aria-hidden className="mx-auto mb-[0.5em] block h-auto max-w-[75%]" style={{ width: `${box.w / MM}mm` }} />;
}
