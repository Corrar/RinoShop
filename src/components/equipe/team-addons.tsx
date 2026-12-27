"use client";

import { useOptimistic, useState, useTransition } from "react";
import { TriangleAlert } from "lucide-react";
import type { AddonChoice } from "@/lib/addons";
import { money } from "@/lib/format";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { StockSwitch } from "@/components/painel/addons/stock-switch";
import { AskWindow } from "@/components/painel/addons/window";

type Group = { id: string; name: string; min: number; choices: AddonChoice[]; /** obrigatório sem escolha bastante */ short: boolean; /** "12 itens" */ where: string };
type Off = { groupId: string; choiceId: string; off: boolean };

/** Atendente: adicional que acabou ou voltou. O preço aparece só para conferir; quem muda é o dono */
export function TeamAddons({ groups: stored, action }: { groups: Group[]; action: (groupId: string, choiceId: string, off: boolean, sure?: boolean) => Promise<{ ok: boolean; message: string; code?: string }> }) {
  const [, start] = useTransition();
  const [groups, patch] = useOptimistic(stored, (all: Group[], o: Off) =>
    all.map((g) => (g.id === o.groupId ? { ...g, choices: g.choices.map((c) => (c.id === o.choiceId ? { ...c, off: o.off || undefined } : c)) } : g)),
  );
  const [ask, setAsk] = useState<{ text: string; go: () => void } | null>(null);
  const set = (o: Off, sure = false) =>
    start(async () => {
      patch(o);
      try {
        const r = await action(o.groupId, o.choiceId, o.off, sure);
        // o último de um grupo obrigatório: os itens dele saem de venda, então pergunta
        if (r.code === "CONFIRM") setAsk({ text: r.message, go: () => set(o, true) });
        else if (!r.ok) toast.error(r.message);
      } catch (e) {
        reportActionFailure(e);
      }
    });
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} aria-label={g.name}>
          <h2 className="flex items-baseline gap-2 px-1 pb-2 text-[16px] font-semibold text-ink">
            <span className="min-w-0 [overflow-wrap:anywhere]">{g.name}</span>
            <span className="shrink-0 text-[13px] font-medium text-fg-3">em {g.where}</span>
          </h2>
          {g.short && (
            <p className="mb-2 flex items-start gap-2 rounded-[18px] bg-amber-soft px-3.5 py-2.5 text-[13.5px] leading-snug text-amber-deep">
              <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden /> O cliente precisa escolher aqui e não sobrou o bastante: {g.where} fora de venda.
            </p>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-card shadow-float">
            {g.choices.map((c) => (
              <li key={c.id} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 leading-tight">
                  <span className={cn("block text-[15px] font-medium [overflow-wrap:anywhere]", c.off ? "text-fg-2" : "text-ink")}>{c.name}</span>
                  {c.price > 0 && <span className="text-[12.5px] text-fg-3">+ {money(c.price)}</span>}
                </span>
                <StockSwitch on={!c.off} name={c.name} onChange={(on) => set({ groupId: g.id, choiceId: c.id, off: !on })} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {ask && (
        <AskWindow
          text={ask.text}
          yes="Acabou mesmo"
          onAnswer={(yes) => {
            setAsk(null);
            if (yes) ask.go();
          }}
        />
      )}
    </>
  );
}
