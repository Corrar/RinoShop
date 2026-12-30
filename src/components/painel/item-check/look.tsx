import { MessageCircleQuestion } from "lucide-react";
import type { ReactNode } from "react";
import type { ItemLook } from "@/lib/item-check/types";
import { cn } from "@/lib/utils";

/* O item em miniatura, como na ficha do cliente. O mesmo desenho em Conferir e na folha "Antes de salvar" */

const Missing = ({ children }: { children: ReactNode }) => <span className="font-semibold text-amber-deep">{children}</span>;

/** quantos nomes cabem antes do "+ 4" */
const CHIPS = 5;

/** O que ainda falta a loja dizer aparece como falta. Sem `name`: a tela já diz de que item se trata */
export function LookCard({ title, name, look, now = false }: { title: string; name?: string; look: ItemLook; /** o "depois": em destaque */ now?: boolean }) {
  const quote = look.how === "Sob orçamento" || look.price.startsWith("Sob orçamento");
  const [price, ref] = quote ? ["Sob orçamento", look.price.split(" · ")[1]] : [look.price, undefined];
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col rounded-[20px] border-[1.5px] p-3 @xl:p-4", now ? "border-ink bg-card" : "border-line bg-sunken/50")}>
      <p className="text-[12px] font-semibold text-fg-2 @xl:text-[13px]">{title}</p>
      {name && <p className="mt-1.5 text-[13.5px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{name}</p>}
      {look.packs.length ? (
        <ul className="mt-1.5 grid gap-1" aria-label="Quantidades">
          {look.packs.map((p) => (
            <li key={p.name} className="flex flex-wrap items-baseline justify-between gap-x-2 text-[12.5px] leading-snug text-fg @xl:text-[14px]">
              <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
              {p.price ? <b className="ml-auto font-semibold tabular-nums text-ink">{p.price}</b> : <Missing>falta</Missing>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-0.5 text-[14.5px] font-semibold leading-snug tabular-nums text-ink @xl:text-[16px]">{price || <Missing>Falta o preço</Missing>}</p>
      )}
      {ref && <p className="text-[12px] leading-snug text-fg-2 @xl:text-[13px]">{ref}</p>}
      {look.promo && <p className="text-[12px] leading-snug text-fg-2 @xl:text-[13px]">Em promoção</p>}
      {look.time !== undefined && (
        <p className="mt-1 text-[12.5px] leading-snug text-fg-2 @xl:text-[14px]">
          {look.time ? <>Leva <b className="font-semibold text-ink">{look.time}</b></> : <Missing>Falta o tempo</Missing>}
        </p>
      )}
      {look.units && (
        <div className="mt-2">
          <p className="text-[12px] font-semibold leading-tight text-ink @xl:text-[13px]">O cliente monta {look.units.length}</p>
          <p className="mt-1 flex flex-wrap gap-1 text-[12px] leading-tight @xl:text-[13px]">
            {look.units.map((n) => (
              <span key={n} className="max-w-full truncate rounded-full bg-ink px-2 py-1 font-semibold text-on-ink">
                {n}
              </span>
            ))}
          </p>
        </div>
      )}
      {look.choices.map((c) => (
        <div key={c.title} className="mt-2">
          <p className="text-[12px] leading-tight text-fg-2 @xl:text-[13px]">
            {c.title}
            {c.max > 1 && ` (até ${c.max})`}
            {look.units && ", em cada"}
          </p>
          <p className="mt-1 flex flex-wrap gap-1 text-[12px] leading-tight @xl:text-[13px]">
            {c.names.length ? (
              <>
                {c.names.slice(0, CHIPS).map((n) => (
                  <span key={n} className="max-w-full truncate rounded-full bg-sunken px-2 py-1 font-medium text-ink">
                    {n}
                  </span>
                ))}
                {c.names.length > CHIPS && <span className="py-1 text-fg-2">+{c.names.length - CHIPS}</span>}
              </>
            ) : (
              <Missing>Falta a lista</Missing>
            )}
          </p>
        </div>
      ))}
      {look.questions.length > 0 && (
        <ul className="mt-2 grid gap-1 text-[12px] leading-snug text-fg-2 @xl:text-[13px]" aria-label="Perguntas ao cliente">
          {look.questions.map((q, i) => (
            <li key={i} className="flex gap-1.5">
              <MessageCircleQuestion className="mt-px size-3.5 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{q}</span>
            </li>
          ))}
        </ul>
      )}
      {/* o botão que o cliente toca é o que mais muda entre um jeito e outro */}
      <p aria-hidden className={cn("mt-auto pt-3 text-[12px] font-semibold", now ? "text-on-ink" : "text-fg-2")}>
        <span className={cn("block truncate rounded-full px-2 py-1.5 text-center", now ? "bg-ink" : "bg-raised")}>{quote ? "Pedir orçamento" : "Adicionar"}</span>
      </p>
    </section>
  );
}

/** Os dois lado a lado, também no celular: dá para comparar sem rolar */
export function BeforeAfter({ before, after, name, titles = ["Hoje", "Fica assim"] }: { before: ItemLook; after: ItemLook; name?: string; titles?: [string, string] }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-2 gap-2 @xl:gap-3">
        <LookCard title={titles[0]} name={name} look={before} />
        <LookCard now title={titles[1]} name={name} look={after} />
      </div>
    </div>
  );
}
