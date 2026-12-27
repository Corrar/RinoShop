import { escpos } from "../../../src/lib/printer/encode.ts";

/** Uma comanda comprida, com todos os valores de byte: o que a fila do Windows poderia mexer aparece */
const page = { bytesPerRow: 72, height: 1800, data: Uint8Array.from({ length: 72 * 1800 }, (_, i) => (i * 37 + (i >> 8)) & 255) };
export const receipt = Buffer.from(escpos([page], { kind: "roll", cut: true, feed: 4, gap: 2 }, { mm: 8, top: 0 }));
