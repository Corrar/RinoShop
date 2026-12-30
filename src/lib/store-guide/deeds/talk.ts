import { plain } from "@/lib/item-check/suggest";
import { normalize } from "@/lib/utils";
import { carriedItem } from "../carried";
import { stems } from "../said";
import type { GuideTalk } from "../types";
import { DEED_KEEP } from "./check";
import type { Deed, DeedAsk, DeedPlace, DeedRead } from "./types";

/* ==========================================================================
   Onde uma ordem cabe na conversa. Conversa nova: o texto inteiro. Com uma
   sugestão na tela, "a consulta agora é 200" costuma falar dela: só é ordem
   quando fala de um item que JÁ está na loja e de nenhum da sugestão. Puro.
   ========================================================================== */

/** O que a pessoa escreveu agora e pode ser ordem. null = respondeu a uma pergunta, ou trouxe um item do cadastro */
export function orderText({ story, turns, before }: GuideTalk): string | null {
  if (!turns.length && !before) return carriedItem(story) ? null : story;
  const last = turns.at(-1);
  return last && !last.question.trim() && last.answer.trim() ? last.answer : null;
}

/** null = no meio da conversa, isto muda a sugestão (ou pode mudar): quem responde é ela */
export function fitOrders(read: DeedRead | null, talk: GuideTalk, place: DeedPlace): DeedRead | null {
  const text = orderText(talk);
  if (!read || text === null) return null;
  // só uma pergunta e ainda sobrou pedaço: a sugestão lê o texto inteiro
  if (!read.deeds.length && read.missed) return null;
  if (!talk.turns.length && !talk.before) return read;
  if (read.missed) return null;
  const said = new Set(stems(plain(text)));
  const inShop = new Set(place.items.map((i) => normalize(i.name)));
  const names = (name: string, all: boolean) => {
    const own = stems(plain(name));
    return own.length > 0 && (all ? own.every((w) => said.has(w)) : own.some((w) => said.has(w)));
  };
  if (talk.before?.items.some((i) => !inShop.has(normalize(i.name)) && names(i.name, false))) return null;
  const nameOf = (id: string) => place.items.find((i) => i.id === id)?.name ?? "";
  const all: Deed[] = [...read.deeds, ...read.asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))];
  // item novo, ou nome pela metade, é conversa sobre a sugestão
  const clear = (d: Deed) => d.kind === "close" || d.kind === "hours" || ("id" in d && names(nameOf(d.id), true));
  // o item está nos dois lugares: "tira a consulta" pode ser só desta lista
  const listed = (d: Deed) => d.kind === "show" && !d.to && talk.before?.items.some((i) => i.on && normalize(i.name) === normalize(nameOf(d.id)));
  if (all.length && all.every(clear) && read.deeds.some(listed)) {
    const asks = read.deeds.filter(listed).map((d): DeedAsk => {
      const name = "id" in d ? nameOf(d.id) : "";
      return { question: `${name}: tirar só desta lista ou esconder da loja?`, options: [{ label: "Só desta lista", deeds: [], drop: name }, { label: "Esconder da loja", deeds: [d] }, { label: DEED_KEEP, deeds: [] }] };
    });
    return { ...read, deeds: read.deeds.filter((d) => !listed(d)), asks: [...asks, ...read.asks] };
  }
  if (!all.length) return place.items.some((i) => names(i.name, true)) ? read : null;
  return all.every(clear) ? read : null;
}
