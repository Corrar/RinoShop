import type { ChargeMode } from "@/lib/charge-mode";
import { parseMoney } from "@/lib/format";
import { durationText } from "@/lib/service-questions";
import { MAX_STORY } from "./limits";

/* "Explicar o meu caso": o item do cadastro vai para o Assistente em palavras que a pessoa lê, e volta daqui como dado.
   Quem escreve e quem lê ficam juntos: mudou um, muda o outro. O que ela escrever na linha de baixo é a explicação. */

export type FormItem = {
  name: string;
  description: string;
  minutes: number | null;
  returns: number | null;
  /** como digitado: o preço fixo, ou o menor valor do "a partir de" */
  price: string;
  /** como ela cobra; sem dizer, o preço é fixo */
  mode?: ChargeMode;
};
export type CarriedItem = { name: string; description: string; minutes: number | null; returns: number | null; cents: number | null; mode: "fixed" | "from" | "quote" | null; /** o que ela escreveu depois */ extra: string };

const LINE = " · ";
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

/** O item em palavras. Sem nome não há o que contar */
export function itemStory(i: FormItem): string {
  const name = flat(i.name.replace(/[“”]/g, '"'));
  if (!name) return "";
  const price = i.mode === "qty" || i.mode === "measure" || i.mode === "quote" ? "" : i.price.trim();
  return [
    // com ponto no nome, as aspas dizem onde ele acaba
    `Quero cadastrar: ${name.includes(".") ? `“${name}”` : name}.`,
    i.minutes ? `Leva ${durationText(i.minutes).replace("≈ ", "")}.` : "",
    i.returns ? `O cliente volta em ${i.returns} dias.` : "",
    i.mode === "quote" ? "Sob orçamento." : price ? `${i.mode === "from" ? "A partir de" : "Custa"} R$ ${price}.` : "",
    i.description.split("\n").map(flat).filter(Boolean).join(LINE),
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, MAX_STORY);
}

const ITEM = /^\s*Quero cadastrar: (?:“([^”\n]+)”|([^“\n]+?))\.(?: Leva (?:(\d+)h(\d\d)?|(\d+) min)\.)?(?: O cliente volta em (\d+) dias\.)?(?: (?:(Custa|A partir de) R\$ ([\d.,]*\d)|(Sob orçamento))\.)?(?: ([^\n]*))?(?:\n([\s\S]*))?$/;
/** O item que veio do cadastro; null = é uma história comum */
export function carriedItem(story: string): CarriedItem | null {
  const m = ITEM.exec(story);
  if (!m) return null;
  const cents = m[8] ? parseMoney(m[8]) : 0;
  return {
    name: (m[1] ?? m[2]).trim(),
    minutes: m[5] ? Number(m[5]) : m[3] ? Number(m[3]) * 60 + Number(m[4] ?? 0) : null,
    returns: m[6] ? Number(m[6]) : null,
    cents: cents > 0 ? cents : null,
    mode: m[9] ? "quote" : cents > 0 ? (m[7] === "Custa" ? "fixed" : "from") : null,
    description: (m[10] ?? "").trim().split(LINE).join("\n"),
    extra: (m[11] ?? "").trim(),
  };
}
