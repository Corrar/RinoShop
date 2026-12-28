import Link from "next/link";
import { ChevronRight, Wallet } from "lucide-react";
import { moneyView, type AdminHome } from "@/lib/admin-home";
import { cn } from "@/lib/utils";
import { CARD, HEADING } from "./look";

/** O dinheiro do mês. Sem receita é uma linha só: zero grande pareceria erro. */
export function MoneyCard({ money }: { money: AdminHome["money"] }) {
  const v = moneyView(money);
  // com o período no endereço, o Financeiro abre com estes mesmos números
  const href = "/admin/financeiro?periodo=mes";
  const arrow = <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />;

  if (v.cells.length === 0)
    return (
      <Link href={href} className={cn(CARD, "group flex items-center gap-3 px-4 py-3.5 transition-transform active:scale-[.985]")}>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/[.07] text-ink">
          <Wallet className="size-[17px]" />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{v.title}</b>
          {v.hint && <span className="text-pretty text-[13px] leading-snug text-fg-2">{v.hint}</span>}
        </span>
        {arrow}
      </Link>
    );

  // a partir de "R$ 123.456" os três encostariam na divisória no celular
  const long = v.cells.some((c) => c.value.length > 9);
  const size = long ? "text-[15px] max-[389px]:text-[13px] max-[359px]:text-[12px] lg:text-[17px]" : "text-[17px] max-[359px]:text-[14px]";
  return (
    <Link href={href} className={cn(CARD, "group block px-5 py-[18px] transition-transform active:scale-[.985]")}>
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <b className={cn(HEADING, "block")}>{v.title}</b>
          {v.hint && <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{v.hint}</span>}
        </span>
        {arrow}
      </span>
      <span className="mt-3.5 flex">
        {v.cells.map((c) => (
          <span key={c.label} className="grid min-w-0 flex-1 gap-1 border-line [&:not(:first-child)]:border-l [&:not(:first-child)]:pl-3.5">
            <span className="text-[13px] leading-tight text-fg-2">{c.label}</span>
            <b className={cn("whitespace-nowrap font-bold leading-tight tracking-[-0.03em] text-ink tabular-nums", size)}>{c.value}</b>
          </span>
        ))}
      </span>
    </Link>
  );
}
