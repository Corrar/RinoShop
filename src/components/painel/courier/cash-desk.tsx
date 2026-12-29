"use client";

import { useId, useState } from "react";
import { Banknote, ChevronDown, Loader2 } from "lucide-react";
import { answerCashAction, collectCashAction } from "@/app/painel/pedidos/cash-actions";
import { said, SField } from "@/components/motoboy/signup-kit";
import { useAct } from "@/components/motoboy/use-act";
import { dark, line, Window } from "@/components/painel/addons/window";
import { MoneyInput } from "@/components/painel/fields";
import { ScrollToHash } from "@/components/site/scroll-to-hash";
import type { CashDropView, DeskCash } from "@/lib/courier/cash-text";
import { money, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pillInk, pillLine } from "./ui";

const count = (n: number) => `${n} ${n === 1 ? "entrega" : "entregas"}`;
type Ask = { kind: "collect"; p: DeskCash } | { kind: "count"; p: DeskCash; d: CashDropView };

/** Dinheiro que os clientes pagaram na porta: o que está com quem entrega e o que falta a loja conferir. Nada a tratar, nada na tela */
export function CashDesk({ people, className }: { people: DeskCash[]; className?: string }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const { busy, act } = useAct();
  const rows = people.map((p) => ({ p, open: p.drops.filter((d) => d.state !== "OK") })).filter(({ p, open }) => p.rides > 0 || open.length > 0);
  if (!rows.length) return <ScrollToHash id="dinheiro" />;
  const waiting = rows.reduce((n, r) => n + r.open.length, 0);
  const out = rows.reduce((n, r) => n + r.p.cents, 0);
  return (
    <div className={className}>
      <ScrollToHash id="dinheiro" />
      <details open={waiting > 0} className="group rounded-[22px] bg-card shadow-float">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <Banknote className="size-5 shrink-0 text-fg-2" aria-hidden />
          <span className="min-w-0 flex-1 leading-tight">
            <b className="block text-[14.5px] font-semibold text-ink">Dinheiro das entregas</b>
            <span className="text-[13px] text-fg-2">{[waiting > 0 && `${waiting} para conferir`, out > 0 && `${money(out)} com quem entrega`].filter(Boolean).join(" · ")}</span>
          </span>
          <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="divide-y divide-line border-t border-line">
          {rows.map(({ p, open }) => (
            <li key={p.staffId} className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 py-3">
              <p className="text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                {p.name}
                {!p.active && <span className="font-normal text-fg-2"> (saiu da equipe)</span>}
              </p>
              {open.map((d) => (
                <div key={d.id} className="grid gap-2 rounded-[16px] bg-amber-soft p-3 text-amber-deep">
                  <p className="text-[14px] leading-snug">
                    {d.state === "SAID" ? (
                      <>
                        Marcou que entregou <b className="font-semibold">{money(d.cents)}</b>, de {count(d.rides)}. Conte o dinheiro.
                      </>
                    ) : (
                      <>
                        Pelas entregas são <b className="font-semibold">{money(d.cents)}</b>, e a loja contou <b className="font-semibold">{money(d.countedCents)}</b>. Confiram juntos.
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => act(() => answerCashAction({ dropId: d.id, counted: null }))} className={cn(pillInk, "min-h-11")}>
                      {d.state === "SAID" ? "Está certo" : "Já acertamos"}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setAsk({ kind: "count", p, d })} className={cn(pillLine, "min-h-11")}>
                      Contei outro valor
                    </button>
                  </div>
                </div>
              ))}
              {p.rides > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0 text-[14px] leading-snug text-fg">
                    <b className="font-semibold tabular-nums text-ink">{money(p.cents)}</b> ainda com a pessoa, de {count(p.rides)}
                    {p.openPrice > 0 && <span className="block text-[13px] text-fg-2">Tem pedido com valor a combinar: o recebido pode ser outro.</span>}
                  </p>
                  <button type="button" disabled={busy} onClick={() => setAsk({ kind: "collect", p })} className={cn(pillLine, "min-h-11")}>
                    Recebi o dinheiro
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-4 py-2.5 text-[12.5px] leading-snug text-fg-2">É só o controle de vocês. O dinheiro não passa pelo Vitraa. O troco que a loja deu não entra na conta.</p>
      </details>
      {ask?.kind === "collect" && (
        <Window
          title={`Recebeu ${money(ask.p.cents)}?`}
          note={`${ask.p.name}, ${count(ask.p.rides)}. Quem entregou recebe um aviso.`}
          busy={busy}
          onClose={() => setAsk(null)}
          footer={
            <>
              <button type="button" disabled={busy} onClick={() => setAsk(null)} className={cn(line, "flex-1")}>
                Ainda não
              </button>
              <button type="button" disabled={busy} onClick={() => act(async () => { const r = await collectCashAction({ staffId: ask.p.staffId, cents: ask.p.cents }); setAsk(null); return r; })} className={cn(dark, "flex-1")}>
                {busy && <Loader2 className="animate-spin" aria-hidden />} Recebi
              </button>
            </>
          }
        >
          <p className="text-[14.5px] leading-snug text-fg">Conte o dinheiro antes de marcar.</p>
        </Window>
      )}
      {ask?.kind === "count" && <CountWindow d={ask.d} name={ask.p.name} onClose={() => setAsk(null)} />}
    </div>
  );
}

function CountWindow({ d, name, onClose }: { d: CashDropView; name: string; onClose: () => void }) {
  const id = useId();
  const { busy, act } = useAct();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  return (
    <Window
      title="Quanto você contou?"
      note={`Pelas entregas de ${name}, são ${money(d.cents)}.`}
      busy={busy}
      onClose={onClose}
      footer={
        <button type="submit" form={id} disabled={busy} className={cn(dark, "w-full")}>
          {busy && <Loader2 className="animate-spin" aria-hidden />} Avisar {name}
        </button>
      }
    >
      <form
        id={id}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const counted = value.trim() ? parseMoney(value) : Number.NaN;
          if (!(counted >= 0)) return setError("Escreva o valor. Exemplo: 35,00");
          act(() => answerCashAction({ dropId: d.id, counted }), onClose);
        }}
      >
        <SField id={`${id}-valor`} label="Valor contado" error={error}>
          <MoneyInput id={`${id}-valor`} value={value} onChange={(e) => (setValue(e.target.value), setError(undefined))} maxLength={12} className="[&_input]:h-12 [&_input]:text-[18px]" {...said(`${id}-valor`, error)} />
        </SField>
      </form>
    </Window>
  );
}
