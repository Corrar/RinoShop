"use client";

import { useState } from "react";
import { Banknote, Check, CircleAlert, Clock, Loader2 } from "lucide-react";
import { handCashAction, undoCashAction } from "@/app/motoboy/cash-actions";
import { Live } from "@/components/motoboy/live";
import { momentText } from "@/components/motoboy/text";
import { card, Empty, inkButton, Note, PageHead, Tag, textButton } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { dark, line, Window } from "@/components/painel/addons/window";
import type { CashDropView, RiderCash } from "@/lib/courier/cash-text";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

const count = (n: number) => `${n} ${n === 1 ? "entrega" : "entregas"}`;

/** O dinheiro que o cliente pagou na porta e que ainda vai para a loja. Cada loja, uma conta */
export function CashScreen({ stores, now }: { stores: RiderCash[]; now: string }) {
  const [asking, setAsking] = useState<RiderCash | null>(null);
  const { busy, act } = useAct();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {/* a loja responde com a tela aberta */}
      <Live />
      <PageHead back={{ href: "/motoboy/ganhos", label: "Ganhos" }} title="Dinheiro das entregas" sub="O que os clientes pagaram em dinheiro e você leva para a loja." />
      {stores.length === 0 && (
        <Empty icon={<Banknote />} title="Nenhum dinheiro com você.">
          <p className="max-w-[320px] text-balance text-[13.5px] leading-snug text-fg-2">Quando você concluir uma entrega paga em dinheiro, o valor entra aqui sozinho.</p>
        </Empty>
      )}
      {stores.map((s) => (
        <section key={s.staffId} aria-label={s.store} className={cn(card, "grid grid-cols-[minmax(0,1fr)] gap-3")}>
          <div>
            <h2 className="text-[15px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{s.store}</h2>
            <p className="mt-2 text-[13px] text-fg-2">Com você agora</p>
            <p className="text-[32px] font-bold leading-tight tracking-[-0.04em] tabular-nums text-ink [overflow-wrap:anywhere]">{money(s.cents)}</p>
            {s.rides > 0 && <p className="text-[13px] leading-snug text-fg-2">De {count(s.rides)}. O troco que a loja te deu não entra.</p>}
          </div>
          {s.openPrice > 0 && <Note>{s.openPrice === 1 ? "Uma entrega tinha" : `${s.openPrice} entregas tinham`} valor a combinar. Confira com a loja quanto você recebeu.</Note>}
          {s.rides > 0 && (
            <button type="button" disabled={busy} onClick={() => setAsking(s)} className={cn(inkButton, "min-h-14! w-full text-[16px]!")}>
              Já entreguei à loja
            </button>
          )}
          {s.drops.length > 0 && (
            <ul className="-mx-3.5 -mb-3.5 divide-y divide-line border-t border-line sm:-mx-5 sm:-mb-5">
              {s.drops.map((d) => (
                <li key={d.id} className="px-3.5 py-3 sm:px-5">
                  <Drop drop={d} when={momentText(d.saidAt, now, s.tz)} busy={busy} onUndo={() => act(() => undoCashAction(d.id))} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="px-1 text-[12.5px] leading-snug text-fg-2">Só para vocês dois anotarem e conferirem. O dinheiro não passa pelo Vitraa e não entra nos seus ganhos.</p>
      {asking && (
        <Window
          title={`Entregou ${money(asking.cents)}?`}
          note={`${asking.store} recebe um aviso para contar e confirmar.`}
          busy={busy}
          onClose={() => setAsking(null)}
          footer={
            <>
              <button type="button" disabled={busy} onClick={() => setAsking(null)} className={cn(line, "flex-1")}>
                Ainda não
              </button>
              <button type="button" disabled={busy} onClick={() => act(async () => { const r = await handCashAction({ staffId: asking.staffId, cents: asking.cents }); setAsking(null); return r; })} className={cn(dark, "flex-1")}>
                {busy && <Loader2 className="animate-spin" aria-hidden />} Entreguei
              </button>
            </>
          }
        >
          <p className="text-[14.5px] leading-snug text-fg">Marque só depois de deixar o dinheiro na loja.</p>
        </Window>
      )}
    </div>
  );
}

const STATE = {
  SAID: { tone: "wait", label: "Falta a loja conferir", icon: <Clock className="size-3.5" aria-hidden /> },
  DIFF: { tone: "bad", label: "Valor diferente", icon: <CircleAlert className="size-3.5" aria-hidden /> },
  OK: { tone: "good", label: "Conferido", icon: <Check className="size-3.5" aria-hidden /> },
} as const;

function Drop({ drop: d, when, busy, onUndo }: { drop: CashDropView; when: string; busy: boolean; onUndo: () => void }) {
  const s = STATE[d.state];
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <b className="text-[16px] font-semibold tabular-nums text-ink">{money(d.cents)}</b>
        <Tag tone={s.tone}>
          {s.icon} {s.label}
        </Tag>
      </div>
      <p className="text-[13px] leading-snug text-fg-2">
        {d.byStore ? "A loja marcou que recebeu" : "Você entregou"} {when}, de {count(d.rides)}.
      </p>
      {d.state === "DIFF" && <p className="text-[14px] leading-snug text-ink">A loja contou {money(d.countedCents)}. Fale com ela e confiram juntos.</p>}
      {d.state === "OK" && d.countedCents !== null && <p className="text-[13px] leading-snug text-fg-2">Antes a loja tinha contado {money(d.countedCents)}. Depois marcou que ficou certo.</p>}
      {d.state === "SAID" && (
        <button type="button" disabled={busy} onClick={onUndo} className={cn(textButton, "-mb-2 justify-self-start")}>
          Marquei sem querer
        </button>
      )}
    </div>
  );
}
