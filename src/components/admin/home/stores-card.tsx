import Link from "next/link";
import { ChevronRight, Store } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { moveCount, storesText, type AdminHome } from "@/lib/admin-home";
import { cn } from "@/lib/utils";
import { CARD, HEADING } from "./look";

/** Quantas lojas estão no ar e as mais visitadas. Muita visita e nenhum pedido é loja para ajudar. */
export function StoresCard({ stores }: { stores: AdminHome["stores"] }) {
  const text = storesText(stores);
  if (stores.live === 0)
    return (
      <Link href="/admin/lojas/nova" className={cn(CARD, "group flex items-center gap-3 px-4 py-3.5")}>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/[.07] text-ink">
          <Store className="size-[17px]" />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{text.title}</b>
          <span className="text-[13px] leading-snug text-fg-2">{text.hint}</span>
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    );

  return (
    <section className={cn(CARD, "overflow-hidden pt-[18px]", stores.top.length > 0 ? "pb-2" : "pb-[18px]")} aria-labelledby="lojas">
      <div className="flex items-start justify-between gap-3 px-5">
        <h2 id="lojas" className={cn(HEADING, "min-w-0")}>
          {text.title}
        </h2>
        <Link href="/admin/lojas" className="hit -mr-1 flex shrink-0 items-center gap-0.5 text-[14px] font-semibold leading-tight text-fg-2 transition-colors hover:text-ink">
          Ver todas
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <p className="mt-0.5 px-5 text-[13px] leading-snug text-fg-2">{text.hint}</p>
      {stores.top.length > 0 && (
        <ul className="mt-2">
          {stores.top.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/lojas/${s.id}`} className="flex min-h-[52px] items-center gap-3 px-5 py-2 -outline-offset-2 transition-colors hover:bg-hover active:bg-hover">
                {/* o nome vem ao lado: sem isto o leitor de tela diz duas vezes */}
                <span aria-hidden className="shrink-0">
                  <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={34} />
                </span>
                <b className="min-w-0 flex-1 line-clamp-2 text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{s.name}</b>
                <span className="grid shrink-0 gap-0.5 text-right text-[13px] leading-tight tabular-nums">
                  <span className="text-ink">{moveCount("visits", s.visits)}</span>
                  <span className="text-fg-2">{s.orders ? moveCount("orders", s.orders) : moveCount("orders", 0).toLowerCase()}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
