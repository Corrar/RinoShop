"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { cutPrices } from "@/app/painel/produtos/agent-actions";
import { saveAuto, undoAuto } from "@/app/painel/produtos/auto-actions";
import { PieceArt } from "@/components/site/piece-art";
import { toast } from "@/components/ui/toast";
import { money } from "@/lib/format";
import { cutPrice } from "@/lib/piece-agent/cut";
import { CUTS, type Cut, type MovesDone } from "@/lib/piece-agent/types";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Window, dark, line } from "../../addons/window";
import { SwitchRow } from "../../charge/ui";
import type { PieceRow } from "../list";
import { undoReceipt } from "./use-say";
import { autoText, cutText, daysText, skippedOf, type Quiet } from "./view";

/* As duas folhas de preço do ajudante: baixar o das paradas, e o que ele baixou sozinho */

/** `items` = as peças que ainda estão com o preço que ele pôs; `waits` = ligado, ele ainda espera a loja marcar vendas por um tempo */
export type Auto = { on: boolean; pct: Cut; items: string[]; waits?: boolean };

const box = "rounded-[22px] bg-card shadow-float";
const art = { sizes: "44px", rounded: "rounded-[12px]", className: "h-[56px] w-[44px] shrink-0" } as const;

export function StaleSheet({ quiet, rows, auto, onAuto, onDone, onClose }: { quiet: Quiet[]; rows: PieceRow[]; auto: Auto; onAuto: (auto: { on: boolean; pct: Cut }) => void; onDone: (done: MovesDone["done"]) => void; onClose: () => void }) {
  // a lista de quando abriu: baixou o preço, a peça sai das paradas
  const [pieces] = useState(() => quiet.flatMap((q) => ({ ...q, row: rows.find((p) => p.id === q.id) })).filter((q): q is Quiet & { row: PieceRow } => Boolean(q.row)));
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [pct, setPct] = useState<Cut>(auto.on ? auto.pct : 20);
  const [on, setOn] = useState(auto.on);
  const [busy, setBusy] = useState(false);
  const ids = pieces.filter((p) => !off.has(p.id)).map((p) => p.id);
  // as desmarcadas vão junto, para o automático não baixar justamente as que ela não quis
  const told = useRef<ReadonlySet<string>>(off);

  const flip = (id: string) =>
    setOff((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const keepAuto = async (next: boolean, cut: Cut) => {
    setOn(next);
    const r = await runAction(() => saveAuto(next, cut, skippedOf(next, off)));
    if (!r?.ok) return setOn(auto.on);
    told.current = off;
    onAuto({ on: next, pct: cut });
  };
  const pickPct = (cut: Cut) => {
    setPct(cut);
    // ligado, ele usa o desconto que está na tela
    if (on) void keepAuto(true, cut);
  };
  const cut = async () => {
    if (busy || !ids.length) return;
    setBusy(true);
    const r = await runAction(() => cutPrices(ids, pct, skippedOf(on, off)));
    setBusy(false);
    if (!r?.ok) return;
    const receipt = r.undo;
    toast.success(cutText(r, ids.length), receipt ? { label: "Desfazer", run: () => void undoReceipt(receipt).then(onDone) } : undefined);
    onDone(r.done);
    onClose();
  };

  // ligou, desmarcou mais uma e fechou sem baixar
  const close = () => {
    if (on && [...off].some((id) => !told.current.has(id))) void runAction(() => saveAuto(true, pct, [...off]));
    onClose();
  };

  return (
    <Window
      title="Baixar o preço"
      note="O preço de antes aparece riscado na loja."
      onClose={close}
      busy={busy}
      footer={
        <button type="button" onClick={cut} disabled={busy || !ids.length} aria-busy={busy} className={cn(dark, "w-full")}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {ids.length ? `Baixar ${ids.length} ${ids.length === 1 ? "preço" : "preços"}` : "Escolha as peças"}
        </button>
      }
    >
      <fieldset disabled={busy} className="grid grid-cols-3 gap-2">
        <legend className="sr-only">Desconto</legend>
        {CUTS.map((c) => (
          <label key={c} className={cn("grid h-12 cursor-pointer place-items-center rounded-full text-[16px] font-semibold tabular-nums transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink has-[:focus-visible]:ring-offset-2", c === pct ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float")}>
            <input type="radio" name="desconto" value={c} checked={c === pct} onChange={() => pickPct(c)} className="sr-only" />
            {c}%
          </label>
        ))}
      </fieldset>
      <ul className={cn(box, "divide-y divide-line px-3.5")}>
        {pieces.map(({ id, days, price, row }) => {
          const picked = !off.has(id);
          return (
            <li key={id}>
              <label className="flex cursor-pointer items-center gap-3 py-2.5">
                <input type="checkbox" checked={picked} disabled={busy} onChange={() => flip(id)} className="peer sr-only" />
                <PieceArt name="" imageUrl={row.imageUrl} emoji={row.emoji} dim={!picked} {...art} />
                <span className="grid min-w-0 flex-1 leading-snug">
                  <b className="line-clamp-2 text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{row.name}</b>
                  <span className="text-[13px] text-fg-2">{daysText(days)}</span>
                </span>
                <span className="grid shrink-0 justify-items-end leading-snug tabular-nums">
                  {picked && <s className="text-[12.5px] text-fg-3">{money(price)}</s>}
                  <b className="text-[14.5px] font-semibold text-ink">{money(picked ? cutPrice(price, pct) : price)}</b>
                </span>
                <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full transition-colors [label:has(:focus-visible)_&]:ring-2 [label:has(:focus-visible)_&]:ring-ink [label:has(:focus-visible)_&]:ring-offset-2", picked ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2")}>
                  {picked && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className={cn(box, "p-4")}>
        <SwitchRow title="Fazer isso sozinho toda semana" hint={`${autoText(pct, auto.waits)} Eu aviso, e dá para desfazer.`} on={on} onChange={(v) => void keepAuto(v, pct)} />
      </div>
    </Window>
  );
}

/** O que ele baixou sozinho: ver, desfazer e desligar */
export function AutoSheet({ auto, rows, onAuto, onClose }: { auto: Auto; rows: PieceRow[]; onAuto: (auto: { on: boolean; pct: Cut }) => void; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"undo" | "off" | null>(null);
  // a lista de quando abriu: desfazer já traz a página nova por baixo
  const [mine] = useState(() => rows.filter((p) => auto.items.includes(p.id)));

  const run = async (what: "undo" | "off") => {
    if (busy) return;
    setBusy(what);
    const r = await runAction(() => (what === "undo" ? undoAuto() : saveAuto(false, auto.pct, [])));
    setBusy(null);
    if (!r?.ok) return;
    if (what === "off") onAuto({ on: false, pct: auto.pct });
    if (!r.message) toast.success(what === "off" ? "Desligado. Os preços ficam como estão." : "Desfeito. As peças voltaram ao preço normal.");
    onClose();
    router.refresh();
  };
  const spin = <Loader2 className="animate-spin" aria-hidden />;
  return (
    <Window
      title="Baixar preço sozinho"
      note={auto.on ? `Toda semana, ${autoText(auto.pct, auto.waits)}` : "Está desligado."}
      onClose={onClose}
      busy={Boolean(busy)}
      footer={
        <>
          {auto.on && (
            <button type="button" onClick={() => void run("off")} disabled={Boolean(busy)} className={cn(line, "flex-1")}>
              {busy === "off" && spin} Desligar
            </button>
          )}
          {mine.length > 0 && (
            <button type="button" onClick={() => void run("undo")} disabled={Boolean(busy)} className={cn(dark, "flex-1")}>
              {busy === "undo" && spin} Desfazer
            </button>
          )}
        </>
      }
    >
      {mine.length ? (
        <ul aria-label="Peças que baixaram" className={cn(box, "divide-y divide-line px-3.5")}>
          {mine.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <PieceArt name="" imageUrl={p.imageUrl} emoji={p.emoji} {...art} />
              <b className="line-clamp-2 min-w-0 flex-1 text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{p.name}</b>
              <span className="grid shrink-0 justify-items-end leading-snug tabular-nums">
                {p.old && <s className="text-[12.5px] text-fg-3">{p.old}</s>}
                <b className="text-[14.5px] font-semibold text-ink">{p.price}</b>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={cn(box, "px-5 py-6 text-center text-[14.5px] text-fg-2")}>Nenhuma peça com desconto dele agora.</p>
      )}
    </Window>
  );
}
