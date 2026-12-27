import localFont from "next/font/local";

/**
 * Letra da comanda: estreita e alta, como a das impressoras de cupom, e nítida em 203 dpi. Vai junto com o
 * app (Iosevka, licença livre em src/assets/fonts) e só é baixada por quem imprime.
 */
export const ticketFont = localFont({
  src: [
    { path: "../../../assets/fonts/iosevka-comanda-500.woff2", weight: "500", style: "normal" },
    { path: "../../../assets/fonts/iosevka-comanda-800.woff2", weight: "800", style: "normal" },
  ],
  display: "block",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "monospace"],
});
