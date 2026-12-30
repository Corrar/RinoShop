import "server-only";
import { createHash } from "node:crypto";
import type { ItemDraft } from "./types";

/** muda quando o que o conferente procura mudar: as avaliações guardadas deixam de valer */
const VERSION = 1;

/**
 * Código do conteúdo que o conferente avalia. Foto, estoque, seção e destaque ficam de fora: mudar isso não muda o jeito
 * de cobrar. O "monta cada um" só entra quando está ligado: item comum guarda o código (e o "está certo assim") de antes. A promoção também só entra na profissão que não pode ter. As escolhas dos outros grupos também, porque um grupo da loja muda em vários itens de uma vez.
 */
export const itemDigest = (d: ItemDraft): string =>
  createHash("sha256")
    .update(JSON.stringify([VERSION, d.trade, d.name, d.description, d.mode, d.price, d.unit, d.packs.map((p) => [p.name, p.units ?? 0, p.price]), d.flavors ? [d.flavors.title, d.flavors.names] : null, d.groups.map((g) => [g.name, g.max]), d.questions, ...(d.build ? [[d.build.units, d.build.name]] : []), ...(d.care?.noPromo ? ["promo"] : [])]))
    .digest("base64url");
