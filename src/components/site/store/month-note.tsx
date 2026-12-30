import { resolveOptions, unitPrice } from "@/lib/cart";
import { MONTHLY_ONCE, monthlyPrice } from "@/lib/monthly";
import { monthOf } from "./month-text";
import type { MenuProduct } from "./types";

/** Embaixo das durações: o que a pessoa leva, o preço do período e que nada se repete sozinho */
export function MonthNote({ product: p, picked }: { product: MenuProduct; picked: readonly string[] }) {
  if (!p.monthly) return null;
  const pack = p.options.filter((g) => g.role === "pack");
  const { chosen, extra } = resolveOptions(pack, picked.filter((id) => pack.some((g) => g.choices.some((c) => c.id === id))));
  const month = monthOf(p.monthly, chosen);
  const { visits, word = ["consulta", "consultas"] } = p.monthly;
  return (
    <div aria-live="polite" className="px-4 text-[13px] leading-snug text-fg-2 sm:px-6">
      {month ? (
        <p className="text-[14.5px] text-ink">
          <b className="font-semibold">{monthlyPrice(unitPrice(p) + extra, month.months)}</b>
          <span className="block text-[13.5px] text-fg">{month.text}</span>
        </p>
      ) : (
        visits && (
          <p className="text-[13.5px] text-fg">
            {visits} {word[visits === 1 ? 0 : 1]} por mês
          </p>
        )
      )}
      <p className="mt-0.5">{MONTHLY_ONCE}</p>
    </div>
  );
}
