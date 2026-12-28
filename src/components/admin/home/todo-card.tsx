import Link from "next/link";
import type { ReactNode } from "react";
import { Bike, Check, ChevronDown, ChevronRight, ClockAlert, Flag, Megaphone, PackagePlus, QrCode, SearchX, Store, TimerOff } from "lucide-react";
import { ALL_DONE, splitTodo, type TodoItem, type TodoKey } from "@/lib/admin-home";
import { cn } from "@/lib/utils";
import { CARD, HEADING } from "./look";

const ICON: Record<TodoKey, ReactNode> = {
  silent: <ClockAlert />,
  claims: <QrCode />,
  approvals: <Store />,
  promos: <Megaphone />,
  couriers: <Bike />,
  reports: <Flag />,
  empty: <PackagePlus />,
  stalled: <TimerOff />,
  wanted: <SearchX />,
};

/** O que espera a dona, na ordem de quem perde mais esperando. Vazio, vira uma linha só. */
export function TodoCard({ items }: { items: TodoItem[] }) {
  if (items.length === 0)
    return (
      <section className={cn(CARD, "flex items-center gap-3 px-4 py-3.5")} aria-labelledby="resolver">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
          <Check className="size-[18px]" strokeWidth={2.6} aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="resolver" className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">
            {ALL_DONE.title}
          </h2>
          <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{ALL_DONE.hint}</p>
        </div>
      </section>
    );

  const { shown, more } = splitTodo(items);
  return (
    <section className={cn(CARD, "overflow-hidden pb-1 pt-[18px]")} aria-labelledby="resolver">
      <h2 id="resolver" className={cn(HEADING, "px-5")}>
        Para resolver
      </h2>
      <Rows items={shown} className="mt-1.5" />
      {more.length > 0 && (
        <details className="group/more">
          <summary className="ml-16 flex -outline-offset-2 h-12 cursor-pointer list-none items-center gap-1 border-t border-line text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">Mais {more.length}</span>
            <span className="hidden group-open/more:inline">Mostrar menos</span>
            <ChevronDown className="size-4 transition-transform group-open/more:rotate-180" aria-hidden />
          </summary>
          <Rows items={more} className="[&>li:first-child_[data-line]]:border-t" />
        </details>
      )}
    </section>
  );
}

function Rows({ items, className }: { items: TodoItem[]; className?: string }) {
  return (
    <ul className={className}>
      {items.map((it) => (
        <li key={it.id} className="group/item">
          <Row item={it} />
        </li>
      ))}
    </ul>
  );
}

function Row({ item }: { item: TodoItem }) {
  const className = "group flex items-center gap-3 pl-4 -outline-offset-2 transition-colors hover:bg-hover active:bg-hover";
  const inside = (
    <>
      <span
        aria-hidden
        className={cn("grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[17px]", item.urgent ? "bg-[#c8371f] text-white" : "bg-ink/[.07] text-ink")}
      >
        {ICON[item.key]}
      </span>
      {/* a linha começa no texto, não no ícone */}
      <span data-line className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 border-line py-2.5 pr-4 group-[:not(:last-child)]/item:border-b">
        <span className="grid min-w-0 flex-1 gap-0.5">
          {/* quatro linhas: com nome comprido, o "não respondeu" do fim não pode sumir */}
          <b className="line-clamp-4 text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{item.title}</b>
          {item.hint && <span className="line-clamp-2 text-pretty text-[13px] leading-snug text-fg-2">{item.hint}</span>}
        </span>
        {item.action ? (
          <span className="shrink-0 rounded-full bg-ink px-3.5 py-2 text-[13px] font-semibold leading-none text-on-ink transition-transform group-active:scale-95">{item.action}</span>
        ) : (
          <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
        )}
      </span>
    </>
  );
  // com botão, o endereço é o WhatsApp da loja
  return item.action ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={className}>
      {inside}
    </a>
  ) : (
    <Link href={item.href} className={className}>
      {inside}
    </Link>
  );
}
