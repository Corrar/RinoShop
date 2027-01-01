"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { changePrice, changeStock } from "@/app/painel/produtos/quick-actions";
import { toast } from "@/components/ui/toast";
import { LOW_STOCK, STOCK_MAX } from "@/lib/catalog-list";
import { centsToInput, money } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Window, dark } from "../addons/window";
import { MoneyInput } from "../fields";
import { Stepper } from "../pieces/units";

/* O preço e a quantidade da linha: um toque abre uma folha com um campo só, salva na hora e deixa desfazer */

const pill = "hit-y relative z-10 inline-flex h-8 max-w-full shrink-0 items-center rounded-full px-3 text-[14px] font-semibold tabular-nums transition-[scale] active:scale-[.97] motion-reduce:transition-none";

/** O foco vai para o campo depois que a janela assume o dela */
function useFirstFocus(find: () => HTMLInputElement | null | undefined) {
  const run = useRef(find);
  useEffect(() => {
    const t = requestAnimationFrame(() => {
      const el = run.current();
      el?.focus();
      el?.select();
    });
    return () => cancelAnimationFrame(t);
  }, []);
}

const Save = ({ form, busy, off }: { form: string; busy: boolean; off?: boolean }) => (
  <button type="submit" form={form} disabled={busy || off} className={cn(dark, "w-full")}>
    {busy && <Loader2 className="animate-spin" aria-hidden />} Salvar
  </button>
);

export function PriceTap({ id, name, cents, text, from = false, className }: { id: string; name: string; cents: number; /** como o cliente lê */ text: string; /** "a partir de" */ from?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Mudar o preço de ${name}: ${text}`} className={cn(pill, "bg-sunken text-ink", className)}>
        {text}
      </button>
      {open && <PriceSheet id={id} name={name} cents={cents} from={from} onClose={() => setOpen(false)} />}
    </>
  );
}

function PriceSheet({ id, name, cents, from, onClose }: { id: string; name: string; cents: number; from: boolean; onClose: () => void }) {
  // a folha guarda o que mostrou ao abrir: é com ele que o servidor confere
  const [seen] = useState(cents);
  const [typed, setTyped] = useState(() => centsToInput(cents));
  const [busy, setBusy] = useState(false);
  const form = useId();
  const field = useRef<HTMLInputElement>(null);
  useFirstFocus(() => field.current);

  const undo = async (was: number, now: number) => {
    const r = await runAction(() => changePrice(id, centsToInput(was), now));
    if (r?.ok) toast.success(`${name}: voltou para ${money(was)}`);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await runAction(() => changePrice(id, typed, seen));
    setBusy(false);
    if (!r?.ok) return;
    onClose();
    if (r.was !== r.now) toast.success(`${name}: ${money(r.now)}`, { label: "Desfazer", run: () => void undo(r.was, r.now) });
  };
  return (
    <Window title={from ? "A partir de quanto?" : "Qual é o preço?"} note={name} onClose={onClose} busy={busy} footer={<Save form={form} busy={busy} off={!typed.trim()} />}>
      <form id={form} onSubmit={save} noValidate>
        <MoneyInput ref={field} aria-label={from ? "Preço mínimo" : "Preço"} value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={14} enterKeyHint="done" className="[&_input]:h-14 [&_input]:rounded-[18px] [&_input]:font-semibold [&_input]:tabular-nums" />
      </form>
    </Window>
  );
}

export function StockTap({ id, name, stock, className }: { id: string; name: string; stock: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const out = stock <= 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={out ? `Repor ${name}` : `Mudar a quantidade de ${name}: tem ${stock}`}
        className={cn(pill, !out && stock <= LOW_STOCK ? "bg-amber-soft text-amber-deep" : "bg-sunken text-ink", className)}
      >
        {out ? "Repor" : `Tem ${stock}`}
      </button>
      {open && <StockSheet id={id} name={name} stock={stock} onClose={() => setOpen(false)} />}
    </>
  );
}

function StockSheet({ id, name, stock, onClose }: { id: string; name: string; stock: number; onClose: () => void }) {
  const [seen] = useState(stock);
  const [n, setN] = useState(stock);
  const [busy, setBusy] = useState(false);
  const form = useId();
  const box = useRef<HTMLFormElement>(null);
  useFirstFocus(() => box.current?.querySelector("input"));

  const undo = async (r: { was: number; now: number; wasOn: boolean }) => {
    const back = await runAction(() => changeStock(id, r.was, r.now, r.wasOn));
    if (back?.ok) toast.success(`${name}: voltou para ${r.was}`);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (n === seen) return onClose();
    setBusy(true);
    const r = await runAction(() => changeStock(id, n, seen));
    setBusy(false);
    if (!r?.ok) return;
    onClose();
    toast.success(r.now ? `${name}: tem ${r.now}` : `${name}: saiu de venda`, { label: "Desfazer", run: () => void undo(r) });
  };
  return (
    <Window title="Quantas você tem agora?" note={name} onClose={onClose} busy={busy} footer={<Save form={form} busy={busy} />}>
      <form ref={box} id={form} onSubmit={save} className="grid justify-items-center gap-3 rounded-[22px] bg-card p-5 shadow-float [&_input]:w-20">
        <Stepper label={name} value={n} onChange={setN} max={STOCK_MAX} />
        {n === 0 && <p className="text-[13.5px] text-fg-2">Com zero, sai de venda até você repor.</p>}
      </form>
    </Window>
  );
}
