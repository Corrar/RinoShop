"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { addCashAction, changeCashAction, removeCashAction } from "@/app/painel/caixa/actions";
import type { ActionResult } from "@/components/painel/action-state";
import { dark, Window } from "@/components/painel/addons/window";
import { MoneyInput } from "@/components/painel/fields";
import { Field, Input } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { toast } from "@/components/ui/toast";
import { addDays } from "@/lib/calendar-grid";
import { centsToInput, money } from "@/lib/format";
import { reportActionFailure, runAction } from "@/lib/safe-action";
import { entryText, FIRST_DAY, LABEL_MAX, typedCash, type CashEntry, type CashKind } from "@/lib/store-cash-rules";
import type { CashWords } from "@/lib/store-cash-words";
import { cn } from "@/lib/utils";

const KINDS = [
  { key: "IN", label: "Entrou" },
  { key: "OUT", label: "Saiu" },
];
const newKey = () => crypto.randomUUID();
const dataOf = ({ kind, amount, label, day }: CashEntry) => ({ kind, amount, label, day });

/** Folha de anotar e de corrigir. Cada mudança no que já existia traz "Desfazer" */
export function EntryWindow({ entry, today, one, words, onClose, onSaved }: { entry: CashEntry | null; today: string; /** "Pedido", "Consulta" */ one: string; words: CashWords; onClose: () => void; /** fecha e mostra o mês do dia salvo */ onSaved: (month: string) => void }) {
  const router = useRouter();
  const id = useId();
  const amount = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  // a mesma até a folha fechar: salvar de novo depois de uma falha não anota duas vezes
  const [key] = useState(newKey);
  const [kind, setKind] = useState<CashKind>(entry?.kind ?? "IN");
  const [value, setValue] = useState(entry ? centsToInput(entry.amount) : "");
  const [label, setLabel] = useState(entry?.label ?? "");
  const [day, setDay] = useState(entry?.day ?? today);
  const yesterday = addDays(today, -1);
  const [other, setOther] = useState(day !== today && day !== yesterday);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (entry) return;
    // depois de a janela pegar o foco para ela
    const t = window.setTimeout(() => amount.current?.focus({ preventScroll: true }), 50);
    return () => window.clearTimeout(t);
  }, [entry]);

  const send = (work: () => Promise<ActionResult>, done: () => void) =>
    start(async () => {
      try {
        const r = await work();
        if (r.ok) return done();
        setErrors(r.errors ?? {});
        if (!r.errors) toast.error(r.message ?? "Não deu certo. Tente de novo.");
      } catch (e) {
        reportActionFailure(e);
      }
    });
  const undo = (work: () => Promise<ActionResult>) => ({
    label: "Desfazer",
    run: () => void runAction(work).then(() => router.refresh()),
  });

  const pickKind = (k: CashKind) => {
    setKind(k);
    // a sugestão do outro lado não serve aqui ("Venda no balcão" em Saiu); o que a pessoa escreveu fica
    if (words[kind === "IN" ? "in" : "out"].includes(label)) setLabel("");
  };
  const pickDay = (d: string) => {
    setDay(d);
    if (errors.day) setErrors({});
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    const typed = typedCash(value);
    if ("error" in typed) {
      setErrors({ amount: [typed.error] });
      return amount.current?.focus();
    }
    setErrors({});
    const data = { kind, amount: typed.cents, label, day };
    send(
      () => (entry ? changeCashAction(entry.id, data, dataOf(entry)) : addCashAction(key, data)),
      () => {
        onSaved(day.slice(0, 7));
        if (entry) toast.success("Anotação corrigida.", undo(() => changeCashAction(entry.id, dataOf(entry), data)));
        else toast.success("Anotado.");
      },
    );
  };
  const remove = (e: CashEntry) =>
    send(
      () => removeCashAction(e.id),
      () => {
        onClose();
        const again = newKey();
        toast.success(`Apagado: ${entryText(e)}, ${money(e.amount)}.`, undo(() => addCashAction(again, dataOf(e))));
      },
    );

  return (
    <Window
      title={entry ? "Corrigir" : "Anotar"}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {entry && (
            <button type="button" disabled={busy} onClick={() => remove(entry)} aria-label="Apagar anotação" title="Apagar" className="grid size-12 shrink-0 place-items-center rounded-full bg-sunken text-danger-deep transition-colors hover:bg-raised disabled:opacity-40">
              <Trash2 className="size-[18px]" aria-hidden />
            </button>
          )}
          <button type="submit" form={id} disabled={busy} className={cn(dark, "flex-1")}>
            {busy && <Loader2 className="animate-spin" aria-hidden />} Salvar
          </button>
        </>
      }
    >
      <form id={id} onSubmit={save} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <div className="grid gap-3">
          <GlassTabs kind="radio" fill label="Entrou ou saiu" className="[&_button]:h-11" items={KINDS} value={kind} onSelect={(k) => pickKind(k as CashKind)} />
          <Field label="Valor" htmlFor={`${id}-valor`} error={errors.amount} hint={kind === "IN" ? `${one} do app entra quando você conclui.` : undefined}>
            <MoneyInput
              ref={amount}
              id={`${id}-valor`}
              value={value}
              maxLength={14}
              enterKeyHint="done"
              onChange={(e) => {
                setValue(e.target.value);
                if (errors.amount) setErrors({});
              }}
              aria-invalid={Boolean(errors.amount)}
              className="[&>span]:text-[18px] [&_input]:h-14 [&_input]:pl-12 [&_input]:text-[24px] [&_input]:font-bold [&_input]:tracking-[-0.02em]"
            />
          </Field>
        </div>
        <Field label="O quê" htmlFor={`${id}-que`} error={errors.label} hint={words.care ?? undefined}>
          <div className="grid gap-2.5">
            <Input id={`${id}-que`} value={label} maxLength={LABEL_MAX} autoComplete="off" enterKeyHint="done" placeholder="Opcional" onChange={(e) => setLabel(e.target.value)} className="h-12 text-[16px]" />
            <div className="flex flex-wrap gap-2">
              {words[kind === "IN" ? "in" : "out"].map((w) => (
                <Chip key={w} on={label === w} onClick={() => setLabel(label === w ? "" : w)}>
                  {w}
                </Chip>
              ))}
            </div>
          </div>
        </Field>
        <div className="grid gap-1.5" role="group" aria-labelledby={`${id}-dia`}>
          <p id={`${id}-dia`} className="text-[13px] font-medium text-fg-2">
            Dia
          </p>
          <div className="flex flex-wrap gap-2">
            <Chip on={!other && day === today} onClick={() => (setOther(false), pickDay(today))}>
              Hoje
            </Chip>
            <Chip on={!other && day === yesterday} onClick={() => (setOther(false), pickDay(yesterday))}>
              Ontem
            </Chip>
            <Chip on={other} onClick={() => setOther(true)}>
              Outro dia
            </Chip>
          </div>
          {other && <Input type="date" aria-label="Qual dia" value={day} min={FIRST_DAY} max={today} onChange={(e) => pickDay(e.target.value)} aria-invalid={Boolean(errors.day)} className="mt-1 h-12 text-[16px]" />}
          {errors.day && <p className="text-xs text-danger-deep">{errors.day[0]}</p>}
        </div>
      </form>
    </Window>
  );
}

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn("hit-y relative inline-flex h-9 items-center rounded-full px-3.5 text-[14px] font-medium transition-colors", on ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float hover:bg-hover")}>
    {children}
  </button>
);
