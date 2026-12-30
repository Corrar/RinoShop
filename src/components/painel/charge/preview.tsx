"use client";

import { useState, type ReactNode } from "react";
import { Clock } from "lucide-react";
import { TagPill } from "@/app/(site)/perfil/parts";
import { ItemArt } from "@/components/site/item-art";
import { trialLabel } from "@/components/site/store/course-text";
import { namesText, ruleText, saleOptions } from "@/lib/addons";
import type { OptionGroup } from "@/lib/cart";
import { money } from "@/lib/format";
import { priceUnit } from "@/lib/list-price";
import { daysText, leadBadge } from "@/lib/made-to-order";
import { MONTHLY_ONCE } from "@/lib/monthly";
import { oneLine } from "@/lib/multiline";
import { promoLabel, promoOf, referenceText, type ShownPrice } from "@/lib/price-type";
import type { CourseView } from "./course";
import type { MonthView } from "./monthly";

/** A linha embaixo do nome: "3 sabores · até 3 dias", "Sob encomenda · até 7 dias" ou a descrição */
export function previewLine({ flavors, many, lead, description }: { flavors: number; many: string; lead: number | null; description: string }): string {
  if (flavors > 1) return [`${flavors} ${many}`, lead ? `até ${daysText(lead)}` : ""].filter(Boolean).join(" · ");
  return lead ? leadBadge(lead) : oneLine(description);
}

const Soft = ({ children }: { children: ReactNode }) => <span className="text-[12.5px] text-fg-2">{children}</span>;
const Strong = ({ children }: { children: ReactNode }) => <b className="font-semibold tabular-nums text-ink">{children}</b>;

/** Curso: o valor por mês e, separado, o que se paga uma vez */
function CoursePrice({ course }: { course: CourseView }) {
  return (
    <>
      {course.price ? (
        <Strong>{course.price}</Strong>
      ) : (
        <Soft>O preço aparece aqui</Soft>
      )}
      {course.fees && <p className="mt-0.5 text-[12.5px] leading-snug tabular-nums text-fg-2">{course.fees}</p>}
      {course.about && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{course.about}</p>}
      {course.trial > 0 && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{trialLabel(course.trial)}</p>}
    </>
  );
}

/** Por mês: cada duração com o preço do período e o aviso de que nada se repete */
function MonthPrices({ months }: { months: readonly MonthView[] }) {
  if (!months.length) return <Soft>O preço aparece aqui</Soft>;
  return (
    <>
      <ul className="grid gap-1.5">
        {months.map((m) => (
          <li key={m.text} className="leading-snug">
            <Strong>{m.price}</Strong>
            <span className="block text-[12.5px] text-fg-2">{m.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[12.5px] leading-snug text-fg-2">{MONTHLY_ONCE}</p>
    </>
  );
}

function PreviewPrice({ price }: { price: ShownPrice | null }) {
  if (!price) return <Soft>O preço aparece aqui</Soft>;
  if (price.priceType === "QUOTE") {
    const from = referenceText(price);
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-8 items-center rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-on-ink">Pedir orçamento</span>
        {from && <Soft>{from}</Soft>}
      </span>
    );
  }
  const promo = promoOf(price);
  const now = promo ? price.promoPrice! : price.price;
  const per = priceUnit(price);
  const from = price.priceType === "FROM";
  return (
    <>
      {from && <Soft>a partir de </Soft>}
      <Strong>{now === 0 && !from ? "Grátis" : money(now)}</Strong>
      {!from && price.max != null && price.max > now && (
        <>
          <Soft> a </Soft>
          <Strong>{money(price.max)}</Strong>
        </>
      )}
      {per && <Soft> {per}</Soft>}
      {promo && (
        <>
          {" "}
          <s className="text-xs text-fg-3">{promo.was}</s> <span className="text-[12.5px] font-semibold text-mint-deep">{promoLabel(promo)}</span>
        </>
      )}
    </>
  );
}

/** quantas escolhas de cada grupo aparecem antes do "Ver tudo" */
const FEW = 3;

/** As escolhas como o cliente vê ao abrir o item: sem o que acabou */
function PreviewOptions({ options, units }: { options: readonly OptionGroup[]; units?: readonly string[] }) {
  const [all, setAll] = useState(false);
  const groups = saleOptions(options);
  const shown = all ? groups : groups.slice(0, 2);
  const cut = groups.length > shown.length || shown.some((g) => g.choices.length > FEW);
  if (!groups.length) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {units && (
        <p className="px-0.5 text-[12.5px] leading-snug text-fg-2">
          O cliente escolhe para <b className="font-semibold text-ink [overflow-wrap:anywhere]">{namesText(units)}</b>:
        </p>
      )}
      {shown.map((g) => {
        const list = all ? g.choices : g.choices.slice(0, FEW);
        return (
          <div key={g.id} className="rounded-[18px] bg-card p-3">
            <p className="text-[13.5px] font-semibold text-ink">{g.name}</p>
            <p className="text-[12.5px] text-fg-2">{ruleText(g, g.choices.length)}</p>
            <ul className="mt-1.5 grid grid-cols-[minmax(0,1fr)]">
              {list.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-1.5 text-[13px]">
                  <span className="min-w-0 flex-1 truncate text-ink">{c.name}</span>
                  {c.price > 0 && <span className="shrink-0 tabular-nums text-fg-2">+ {money(c.price)}</span>}
                  <span aria-hidden className={`size-[18px] shrink-0 border-[1.5px] border-line-2 ${g.max === 1 ? "rounded-full" : "rounded-[6px]"}`} />
                </li>
              ))}
            </ul>
            {!list.length && <p className="pt-1 text-[12.5px] font-medium text-amber-deep">Acabou tudo: ninguém consegue pedir este item.</p>}
            {list.length < g.choices.length && <p className="pt-1 text-[12.5px] text-fg-2">e mais {g.choices.length - list.length}</p>}
          </div>
        );
      })}
      {(cut || all) && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="hit-y relative justify-self-start px-0.5 text-[13px] font-semibold text-ink underline-offset-4 hover:underline">
          {all ? "Ver menos" : groups.length > shown.length ? `Ver tudo (${groups.length} grupos)` : "Ver tudo"}
        </button>
      )}
    </div>
  );
}

/** "Assim o cliente vê" */
export function Preview({ name, line, image, emoji, price, available, featured, duration, course = null, months = null, options = [], units, className }: { name: string; line: string; image: string; emoji: string; price: ShownPrice | null; available: boolean; featured: boolean; duration: string; /** curso: o lugar do preço */ course?: CourseView | null; /** por mês: o lugar do preço */ months?: readonly MonthView[] | null; /** adicionais e outras escolhas, como vão ser gravados */ options?: readonly OptionGroup[]; /** vem mais de um: o nome de cada um */ units?: readonly string[]; className?: string }) {
  return (
    <section aria-label="Assim o cliente vê" className={`grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[24px] bg-sunken p-3.5 ${className ?? ""}`}>
      <p className="px-0.5 text-[12.5px] font-semibold text-fg-2">Assim o cliente vê</p>
      <div className="flex items-center gap-3 rounded-[18px] bg-card p-3">
        <div className="min-w-0 flex-1">
          {(featured || !available) && (
            <TagPill size="sm" className="mb-1.5" muted={!available}>
              {available ? "Destaque" : course ? "Matrículas fechadas" : "Esgotado"}
            </TagPill>
          )}
          <p className={`line-clamp-2 text-[14.5px] font-semibold ${available ? "text-ink" : "text-fg-2"}`}>{name || "Nome do item"}</p>
          {line && <p className="mt-0.5 line-clamp-1 text-[12.5px] text-fg-2">{line}</p>}
          <div className="mt-1.5 text-[14px] text-ink">
            {course ? <CoursePrice course={course} /> : months ? <MonthPrices months={months} /> : <PreviewPrice price={price} />}
          </div>
          {duration && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-fg-2">
              <Clock className="size-3.5" /> {duration}
            </p>
          )}
        </div>
        <ItemArt name={name || "Item"} imageUrl={image || null} emoji={emoji} dim={!available} rounded="rounded-[14px]" className="size-[72px]" />
      </div>
      <PreviewOptions options={options} units={units} />
    </section>
  );
}
