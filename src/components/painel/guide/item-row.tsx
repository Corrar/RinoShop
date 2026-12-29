"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import type { ChargeTrade } from "@/lib/charge-mode";
import { elapsedText } from "@/lib/format";
import type { GuideItem } from "@/lib/store-guide/types";
import { cn } from "@/lib/utils";
import { MODE_ICON, Wrong } from "../charge/ui";
import { Asks } from "../item-check/asks";
import { MAX_ITEM_NAME, fieldId, lookOf, optionAsks, wayText, type ItemEdit } from "./guide-state";
import { OptionPrices } from "./option-prices";
import { Grow, quietOnPage } from "./parts";
import { Seen } from "./seen";

const factsOf = (i: GuideItem) => [...(i.section ? [`Seção ${i.section}`] : []), ...(i.minutes ? [elapsedText(i.minutes)] : []), ...(i.leadDays ? [`Prazo de ${i.leadDays} ${i.leadDays === 1 ? "dia" : "dias"}`] : [])];

/** Um item sugerido: marcar, acertar o nome, ver o jeito de cobrar e completar o que falta */
export function ItemRow({ item, edit, trade, errors, onEdit }: { item: GuideItem; edit: ItemEdit; trade: ChargeTrade; errors: Record<string, string>; onEdit: (patch: Partial<ItemEdit>) => void }) {
  if (item.exists)
    return (
      <li className="flex items-center gap-3 py-4 pl-[41px]">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="text-[16px] font-semibold leading-snug text-fg-2 [overflow-wrap:anywhere]">{item.name}</p>
          <p className="text-[14px] leading-snug text-fg-2">Já está na sua loja.</p>
        </div>
        {item.existsId && (
          <Link href={`/painel/produtos/${item.existsId}`} aria-label={`Editar ${item.name}`} className={cn(quietOnPage, "shrink-0")}>
            Editar
          </Link>
        )}
      </li>
    );
  const { on } = edit;
  const name = edit.name.trim() || item.name;
  const id = (key: string) => fieldId(item.id, key);
  const options = optionAsks(item);
  const answer = (key: string, v: string) => onEdit({ answers: { ...edit.answers, [key]: v } });
  const wrongName = on ? errors.name : undefined;
  return (
    <li className="@container grid grid-cols-[minmax(0,1fr)] gap-3.5 py-4">
      <div className="flex items-start">
        <button type="button" role="checkbox" aria-checked={on} aria-label={`Colocar ${name} na loja`} onClick={() => onEdit({ on: !on })} className="-ml-2.5 -mt-1 grid size-11 shrink-0 place-items-center">
          <span className={cn("grid size-6 place-items-center rounded-[8px] border-[1.5px] transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-fg-3 text-transparent")}>
            <Check className="size-4" strokeWidth={3} aria-hidden />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          {on ? (
            <Grow
              id={id("name")}
              value={edit.name}
              onChange={(e) => onEdit({ name: e.target.value.replace(/\n/g, " ") })}
              onKeyDown={(e) => {
                // nome é uma linha só: Enter fecha o teclado
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                e.currentTarget.blur();
              }}
              maxLength={MAX_ITEM_NAME}
              enterKeyHint="done"
              autoComplete="off"
              aria-label="Nome do item"
              aria-invalid={wrongName ? true : undefined}
              aria-describedby={wrongName ? id("name-erro") : undefined}
              className="px-1.5 py-[10px] text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink"
              box={cn("-mt-1.5 min-h-[46px] rounded-[12px] border transition-colors focus-within:border-ink hover:border-line-2", wrongName ? "mb-1.5 border-danger" : "-mb-1.5 border-transparent")}
            />
          ) : (
            <p className="-mb-1 -mt-1 px-[7px] py-[10px] text-[16px] font-semibold leading-snug tracking-[-0.01em] text-fg-2 [overflow-wrap:anywhere]">{name}</p>
          )}
          <div className="px-[7px]">
            {wrongName && (
              <div className="pb-2">
                <Wrong id={id("name-erro")}>{wrongName}</Wrong>
              </div>
            )}
            <p className={cn("flex items-center gap-1.5 text-[14px] font-semibold [&_svg]:size-4 [&_svg]:shrink-0", on ? "text-ink" : "text-fg-2")}>
              {MODE_ICON[item.fix.mode]} {wayText(item, trade)}
            </p>
            {on && item.why && <p className="mt-1 text-pretty text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{item.why}</p>}
          </div>
        </div>
      </div>
      {on && (
        <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4 @2xl:pl-[41px]", item.asks.length > 0 && "@2xl:grid-cols-2 @2xl:gap-6")}>
          <Seen look={lookOf(item, trade, edit.name, edit.answers)} about={item.description} facts={factsOf(item)} />
          {item.asks.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3.5 @2xl:pt-1">
              {options.length > 0 && <OptionPrices item={item} asks={options} answers={edit.answers} errors={errors} idOf={id} onChange={answer} />}
              <Asks verdict={{ fix: item.fix, asks: item.asks.filter((a) => !options.includes(a)) }} answers={edit.answers} errors={errors} idOf={id} onChange={answer} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
