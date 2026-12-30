import type { ReactNode } from "react";
import type { ItemLook } from "@/lib/item-check/types";

/** quantos nomes cabem antes do "+ 4" */
const NAMES = 4;
/** "Média · R$ 18,00", como o conferente escreve a opção que tem preço */
const PRICED = /^(.+) · ((?:\+ )?R\$.+)$/;
/** sem a lista ainda não há limite para dizer, e ele nunca passa do que existe */
const upTo = (c: ItemLook["choices"][number]) => Math.min(c.max, c.names.length);
const Missing = ({ children }: { children: ReactNode }) => <span className="font-semibold text-amber-deep">{children}</span>;

function Prices({ label, rows, shown }: { label: string; /** com outras listas em volta, o nome desta aparece */ shown?: boolean; rows: readonly { name: string; price: string }[] }) {
  const list = (
    <ul aria-label={label} className="grid gap-0.5 text-[14.5px] leading-snug">
      {rows.map((p) => (
        <li key={p.name} className="flex items-baseline justify-between gap-3 text-ink">
          <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
          {p.price ? <b className="shrink-0 font-semibold tabular-nums">{p.price}</b> : <Missing>Falta o preço</Missing>}
        </li>
      ))}
    </ul>
  );
  return shown ? (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
      <p aria-hidden className="text-[13.5px] font-semibold leading-snug text-ink">
        {label}:
      </p>
      {list}
    </div>
  ) : (
    list
  );
}

/** O item em uma tira, como o cliente encontra na loja. Acompanha o que se digita embaixo */
export function Seen({ look, about, facts, note }: { /** por mês: o que vale para os preços das durações */ note?: string; look: ItemLook; /** a descrição que vai junto */ about: string; /** seção, duração, prazo */ facts: string[] }) {
  const quote = look.price.startsWith("Sob orçamento");
  const [price, ref] = quote ? ["Sob orçamento", look.price.split(" · ")[1]] : [look.price, undefined];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-2 self-start rounded-[18px] bg-sunken/70 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium leading-tight text-fg-2">O cliente vê</p>
        {!look.packs.length && <p className="mt-0.5 text-[16px] font-semibold leading-snug tabular-nums text-ink">{price || <Missing>Falta o preço</Missing>}</p>}
        {ref && <p className="text-[13px] leading-snug text-fg-2">{ref}</p>}
      </div>
      {look.packs.length > 0 && <Prices label={note ? "Durações" : "Quantidades"} rows={look.packs} />}
      {note && <p className="text-pretty text-[13px] leading-snug text-fg-2">{note}</p>}
      {look.units && (
        <p className="text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">
          <span className="font-semibold text-ink">O cliente monta {look.units.length}:</span> {look.units.join(", ")}
        </p>
      )}
      {look.choices.map((c) => {
        const rows = c.names.map((n) => PRICED.exec(n) ?? [n, n, ""]);
        // cada tamanho com o seu preço: uma linha para cada, em vez de tudo numa frase
        if (rows.some((r) => r[2])) return <Prices key={c.title} label={c.title} shown={look.choices.length > 1} rows={rows.map(([, name, price]) => ({ name, price }))} />;
        return (
          <p key={c.title} className="text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">
            <span className="font-semibold text-ink">
              {c.title}
              {upTo(c) > 1 && ` (até ${upTo(c)})`}:
            </span>{" "}
            {c.names.length ? `${c.names.slice(0, NAMES).join(", ")}${c.names.length > NAMES ? ` e mais ${c.names.length - NAMES}` : ""}` : <Missing>falta a lista</Missing>}
          </p>
        );
      })}
      {look.questions.length > 0 && (
        <p className="line-clamp-3 text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">
          <span className="font-semibold text-ink">O cliente responde:</span> {look.questions.join(" ")}
        </p>
      )}
      {about && <p className="line-clamp-3 whitespace-pre-line text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]">{about}</p>}
      {facts.length > 0 && <p className="text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{facts.join(" · ")}</p>}
    </div>
  );
}
