"use client";

import { useRef, useState, type ReactNode } from "react";
import { PackageCheck, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChargeTrade } from "@/lib/charge-mode";
import { answeredLook } from "@/lib/item-check/live";
import { completeFix, itemLook, lookAfter, type ItemAnswers, type ItemDraft, type ItemFix, type ItemWrong } from "@/lib/item-check/types";
import { LEAD_DAYS_MAX, daysText } from "@/lib/made-to-order";
import { cn } from "@/lib/utils";
import { Window } from "../addons/window";
import { Asks } from "../item-check/asks";
import { BeforeAfter } from "../item-check/look";
import { isGoods } from "./form";
import { Pills, TwoWay } from "./ui";

/** id do campo de cada pergunta */
const idOf = (key: string) => `conf-${key}`;

const DAYS = [1, 2, 3, 5, 7];

/** "Antes de salvar": o que parece errado, o antes e o depois, e as perguntas que faltam. Nunca impede de salvar */
export function CheckSheet({
  trade,
  name,
  draft,
  verdict,
  lead: startLead = null,
  dropsQuestions = false,
  loses = null,
  onFix,
  onKeep,
  onClose,
}: {
  trade: ChargeTrade;
  name: string;
  draft: ItemDraft;
  verdict: ItemWrong;
  /** prazo de encomenda que o item vai ter se deixar de ser orçamento */
  lead?: number | null;
  /** as perguntas são só as prontas do orçamento: deixando de ser, elas saem */
  dropsQuestions?: boolean;
  /** promoção ou estoque que o jeito novo não tem (fixLoses) */
  loses?: string | null;
  /** `lead` só vem quando a folha perguntou */
  onFix: (fix: ItemFix, lead?: number | null) => void;
  onKeep: () => void;
  onClose: () => void;
}) {
  const { asks, reason, care } = verdict;
  const box = useRef<HTMLFormElement>(null);
  const [answers, setAnswers] = useState<ItemAnswers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lead, setLead] = useState(startLead);
  // sob orçamento o prazo é combinado na resposta; com preço certo, o cliente precisa saber antes de pedir
  const asksLead = draft.mode === "quote" && verdict.fix.mode !== "quote" && isGoods(trade);
  const days = [...new Set([...DAYS, ...(lead ? [lead] : [])])].filter((d) => d <= LEAD_DAYS_MAX).sort((a, b) => a - b);

  const after = answeredLook(lookAfter(draft, verdict.fix), verdict, answers);

  const arrange = () => {
    const r = completeFix(verdict.fix, asks, answers);
    if (r.ok) return onFix(r.fix, asksLead ? lead : undefined);
    setErrors(r.errors);
    const first = asks.find((a) => r.errors[a.key]);
    if (first) box.current?.querySelector<HTMLElement>(`[id="${idOf(first.key)}"]`)?.focus();
  };

  return (
    <Window
      title="Antes de salvar"
      note={reason}
      onClose={onClose}
      footer={
        <div className="grid w-full grid-cols-[minmax(0,1fr)] gap-1">
          <Button type="submit" form="conferente" size="lg" className="w-full font-semibold">
            {care ? "Montar cada um e conferir" : <><Sparkles className="size-4" /> Arrumar para mim</>}
          </Button>
          <button type="button" onClick={onKeep} className="min-h-11 rounded-full text-[14px] font-semibold text-ink underline-offset-4 hover:underline">
            Salvar assim mesmo
          </button>
        </div>
      }
    >
      <form
        id="conferente"
        ref={box}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          arrange();
        }}
      >
        <BeforeAfter name={name} titles={["Como está", "Como fica"]} before={itemLook(draft)} after={dropsQuestions && verdict.fix.mode !== "quote" ? { ...after, questions: [] } : after} />
        {care && <p className="rounded-[18px] bg-amber-soft p-3.5 text-[13px] leading-snug text-ink">{care} Confira os preços antes de salvar.</p>}
        {loses && <p className="px-1 text-[13px] leading-snug text-fg-2">{loses}</p>}
        {(asks.length > 0 || asksLead) && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[22px] bg-card p-4 shadow-float">
            <Asks
              verdict={verdict}
              answers={answers}
              errors={errors}
              idOf={idOf}
              onChange={(key, v) => {
                setAnswers((s) => ({ ...s, [key]: v }));
                setErrors(({ [key]: _gone, ...rest }) => (void _gone, rest));
              }}
            />
            {asksLead && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <p className="text-[14px] font-semibold text-ink">Já tem pronto ou faz por encomenda?</p>
                <TwoWay
                  label="Já tem pronto ou faz por encomenda?"
                  value={Boolean(lead)}
                  onPick={(v) => setLead(v ? (lead ?? 3) : null)}
                  options={[
                    { value: false, text: "Tenho pronto", icon: <Zap /> },
                    { value: true, text: "Encomenda", icon: <PackageCheck /> },
                  ]}
                />
                {lead && <Pills label="Precisa de quanto tempo?" options={days.map((value) => ({ value, text: daysText(value) }))} value={lead} onPick={setLead} />}
              </div>
            )}
          </div>
        )}
      </form>
    </Window>
  );
}

/** Aviso curto no próprio cadastro, com o botão que já troca o jeito */
export const ModeNotice = ({ children, action, onUse, className }: { children: ReactNode; action: string; onUse: () => void; className?: string }) => (
  <div role="status" className={cn("flex flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[18px] bg-amber-soft p-3.5", className)}>
    <p className="min-w-0 flex-[1_1_240px] text-[13px] leading-snug text-ink">{children}</p>
    <Button type="button" variant="ink" onClick={onUse} className="h-11! px-4! font-semibold!">
      {action}
    </Button>
  </div>
);
