"use client";

import { useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { tapOf, unitsText, type PieceRow } from "@/components/painel/pieces/list";
import { SellSheet } from "@/components/painel/pieces/sheets";
import { useSales } from "@/components/painel/pieces/use-sales";
import { PieceArt } from "@/components/site/piece-art";
import type { VariantKey } from "@/lib/variants";
import type { CounterDone, CounterRefused } from "@/lib/variants-server";
import { teamAction, teamPieces } from "./team-rows";

const STEP = 40;

type Props = {
  pieces: PieceRow[];
  sell: (id: string, key: VariantKey | null) => Promise<(CounterDone & { sale: string }) | CounterRefused>;
  undo: (id: string, key: VariantKey | null, sale: string) => Promise<CounterDone | CounterRefused>;
  toggle: (id: string, next: boolean) => Promise<unknown>;
};

/** Loja de roupa: o atendente procura a peça, vê os tamanhos que tem e baixa a que vendeu no balcão */
export function TeamPieces({ pieces, sell, undo, toggle }: Props) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const { list, busy, held, take } = useSales(pieces, { sell, undo, onDone: () => setOpen(null) });
  const shown = teamPieces(list, q);
  const chosen = open ? list.find((p) => p.id === open) : undefined;

  const tap = (p: PieceRow) => {
    if (held(p.id)) return;
    const t = tapOf(p);
    if (t.go === "sell") void take(p, t.key);
    else setOpen(p.id);
  };

  if (!pieces.length) return <p className="rounded-[24px] bg-card p-6 text-center text-[14px] text-fg-2 shadow-float">A loja ainda não cadastrou peças.</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div role="search" className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
        <input
          ref={field}
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimit(STEP);
          }}
          placeholder="Buscar peça"
          aria-label="Buscar peça"
          autoComplete="off"
          enterKeyHint="search"
          className="h-12 w-full rounded-full bg-card pl-11 pr-12 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button type="button" onClick={() => (setQ(""), field.current?.focus())} aria-label="Limpar busca" className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-2 hover:text-ink">
            <X className="size-4" />
          </button>
        )}
      </div>
      {shown.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-card px-4 shadow-float">
          {shown.slice(0, limit).map((p, i) => (
            <Row key={p.id} piece={p} first={i < 6} busy={busy.has(p.id)} onSell={() => tap(p)} toggle={(next) => toggle(p.id, next)} />
          ))}
        </ul>
      ) : (
        <p className="rounded-[24px] bg-card px-6 py-10 text-center text-[15px] text-fg-2 shadow-float">{q.trim() ? `Nenhuma peça com “${q.trim()}”.` : "Nenhuma peça à venda agora."}</p>
      )}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + STEP)} className="h-11 justify-self-center rounded-full bg-card px-5 text-[14px] font-semibold text-ink shadow-float">
          Mostrar mais
        </button>
      )}
      {chosen && <SellSheet piece={chosen} busy={busy.has(chosen.id)} onPick={(key) => void take(chosen, key)} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Row({ piece: p, first, busy, onSell, toggle }: { piece: PieceRow; first: boolean; busy: boolean; onSell: () => void; toggle: (next: boolean) => Promise<unknown> }) {
  const act = teamAction(p);
  const units = unitsText(p);
  return (
    <li className="flex items-center gap-3 py-3">
      <PieceArt name="" imageUrl={p.imageUrl} emoji={p.emoji} dim={act === "sold"} priority={first} sizes="60px" rounded="rounded-[14px]" className="h-[76px] w-[60px] shrink-0" />
      <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
        <b className="line-clamp-2 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{p.name}</b>
        <span className="text-[14px] tabular-nums text-fg">{p.price}</span>
        {units && <span className="line-clamp-2 text-[13px] tabular-nums text-fg-2">{units}</span>}
      </span>
      {act === "sell" ? (
        <button
          type="button"
          onClick={onSell}
          disabled={busy}
          aria-label={`Vendi: ${p.name}`}
          className="inline-flex h-11 min-w-[76px] shrink-0 items-center justify-center rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-transform active:scale-[.97] disabled:opacity-60 motion-reduce:transition-none"
        >
          {busy ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : "Vendi"}
        </button>
      ) : act === "switch" ? (
        <AvailabilityToggle available={p.available} action={toggle} name={p.name} offLabel="Fora de venda" className="h-11 shrink-0" />
      ) : (
        <span className="shrink-0 px-2 text-[14px] font-medium text-fg-2">Vendida</span>
      )}
    </li>
  );
}
