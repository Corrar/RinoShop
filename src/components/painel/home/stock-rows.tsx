"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toggleProductAvailable } from "@/app/painel/produtos/actions";
import { restockItem } from "@/app/painel/stock-actions";
import { ItemArt } from "@/components/site/item-art";
import { toast } from "@/components/ui/toast";
import type { StockRow } from "@/lib/home/stock-lead";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Window, dark } from "../addons/window";
import { Stepper } from "../pieces/units";

/** "3 clientes esperando" vale mais que "Acabou": é venda parada */
const noteOf = (r: StockRow) => (r.waiting ? `${r.waiting} ${r.waiting === 1 ? "cliente esperando" : "clientes esperando"}` : !r.available ? "Acabou" : r.stock === 1 ? "Resta 1" : `Restam ${r.stock}`);

export function StockRows({ rows }: { rows: StockRow[] }) {
  const [open, setOpen] = useState<StockRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const back = async (r: StockRow) => {
    if (busy) return;
    setBusy(r.id);
    const done = await runAction(() => toggleProductAvailable(r.id, true));
    setBusy(null);
    if (done?.ok) toast.success(`De volta à venda: ${r.name}`);
  };
  return (
    <>
      <ul>
        {rows.map((r) => {
          // fora de venda sem contar quantidade, ou ainda com unidade: volta com um toque
          const paused = !r.available && (r.stock === null || r.stock > 0);
          return (
            <li key={r.id} className="group/item flex items-center gap-3.5 pl-4 sm:pl-5">
              <ItemArt name="" imageUrl={r.imageUrl} emoji={r.emoji} dim={!r.available} sizes="48px" rounded="rounded-[14px]" className="size-12" />
              <span className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 border-line-2 pr-4 group-[:not(:last-child)]/item:border-b sm:pr-5">
                <Link href={`/painel/produtos/${r.id}`} className="grid min-h-[68px] min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5">
                  <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{r.name}</b>
                  <span className={cn("truncate text-[13px] leading-snug", r.waiting ? "font-semibold text-coral" : "text-fg-2")}>{noteOf(r)}</span>
                </Link>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => (paused ? void back(r) : setOpen(r))}
                  aria-label={`${paused ? "Voltar à venda" : "Repor"}: ${r.name}`}
                  className="grid h-11 shrink-0 place-items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink transition-transform active:scale-[.97] disabled:opacity-60 motion-reduce:transition-none"
                >
                  {busy === r.id ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : paused ? "Voltar à venda" : "Repor"}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {open && <Restock key={open.id} item={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function Restock({ item, onClose }: { item: StockRow; onClose: () => void }) {
  const seen = item.stock ?? 0;
  const [n, setN] = useState<number | null>(seen > 0 ? seen : null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy || !n) return;
    setBusy(true);
    const r = await runAction(() => restockItem(item.id, n, seen));
    setBusy(false);
    if (!r?.ok) return;
    toast.success(item.available ? "Quantidade salva." : `De volta à venda: ${item.name}`);
    onClose();
  };
  return (
    <Window
      title="Quantas você tem agora?"
      note={item.name}
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" onClick={save} disabled={busy || !n} aria-busy={busy} className={cn(dark, "w-full")}>
          {busy && <Loader2 className="animate-spin" aria-hidden />} {item.available ? "Salvar" : "Repor e voltar à venda"}
        </button>
      }
    >
      <div className="flex items-center justify-between gap-3 rounded-[22px] bg-card p-4 shadow-float">
        <span className="text-[15px] font-semibold text-ink">Unidades</span>
        <Stepper label="unidades" value={n} onChange={setN} max={99_999} />
      </div>
    </Window>
  );
}
