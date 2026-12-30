"use client";

import { Input } from "@/components/ui/field";
import { MONTHLY_ONCE, MONTHS, monthlyKit, monthsName } from "@/lib/monthly";
import type { PackId } from "@/lib/trade-packs";
import { wholeNumber } from "./course";
import { FIRST_MONTHS, MONTH_VISITS, monthKey, monthWord, type MonthForm } from "./monthly";
import { AddLink, Block, PRICE_W, Price, Title, Wrong } from "./ui";

/** "Por mês": o preço de cada duração e, se a loja quiser, quantas vezes por mês */
export function MonthFields({ month: m, change, err, wire, pack, sample }: { month: MonthForm; change: (o: Partial<MonthForm>) => void; err: (key: string) => string | undefined; /** preços para o servidor conferir, como nos outros jeitos */ wire: string; pack: PackId | null; /** "1 mês R$ 250,00 · 3 meses R$ 750,00": só exemplo, nunca vai para o item */ sample: string }) {
  const shown = m.more ? MONTHS : FIRST_MONTHS;
  const word = monthWord(pack);
  const often = monthlyKit(pack)?.visits;
  // "Consultas por mês": o título e o nome que o leitor de tela fala. "Quantas" não serve para "atendimentos"
  const perMonth = `${word[1].charAt(0).toLocaleUpperCase("pt-BR")}${word[1].slice(1)} por mês`;
  return (
    <>
      <Block label="Preço de cada duração">
        <input type="hidden" name="charge" value={wire} />
        <Title hint={MONTHLY_ONCE}>Quanto custa cada duração?</Title>
        {shown.map((n) => {
          const key = monthKey(n);
          return (
            <div key={n} className="grid gap-1">
              <div className="flex items-center gap-2.5">
                <label htmlFor={key} className="min-w-0 flex-1 text-[14.5px] font-semibold text-ink">
                  {monthsName(n)}
                </label>
                <Price id={key} name={key} value={m.prices[n] ?? ""} onChange={(v) => change({ prices: { ...m.prices, [n]: v } })} wrong={Boolean(err(key))} className={PRICE_W} />
              </div>
              <Wrong>{err(key)}</Wrong>
            </div>
          );
        })}
        {!m.more && <AddLink onClick={() => change({ more: true })}>Mais durações</AddLink>}
        <p className="text-[12.5px] leading-snug text-fg-2">
          {/\d,\d/.test(sample) && <>Exemplo: {sample}. </>}
          Em branco, a duração não aparece.
        </p>
      </Block>
      <Block label={perMonth}>
        <div className="flex items-center gap-2.5">
          <div className="min-w-0 flex-1">
            <Title htmlFor="monthly-vezes" extra="(opcional)">
              {perMonth}
            </Title>
          </div>
          <Input id="monthly-vezes" name={MONTH_VISITS} inputMode="numeric" autoComplete="off" maxLength={2} value={m.visits} placeholder={often ? `Ex.: ${often}` : undefined} onChange={(e) => change({ visits: wholeNumber(e.target.value, 99) })} aria-invalid={err(MONTH_VISITS) ? true : undefined} className="w-24! shrink-0 text-center" />
        </div>
        <Wrong>{err(MONTH_VISITS)}</Wrong>
      </Block>
    </>
  );
}
