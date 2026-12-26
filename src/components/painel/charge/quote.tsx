"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Input } from "@/components/ui/field";
import type { ChargeTrade } from "@/lib/charge-mode";
import { money } from "@/lib/format";
import { questionPresets, type ServiceKind } from "@/lib/service-kinds";
import { MAX_QUESTIONS, QUESTION_LABEL_MAX, type ServiceQuestion } from "@/lib/service-questions";
import { cn } from "@/lib/utils";
import { ServiceQuestionsEditor } from "../service-questions-editor";
import { PRICE, isGoods, newId } from "./form";
import type { PartProps } from "./price-fields";
import { AddLink, Block, Price, Title, Wrong } from "./ui";

const text = (label: string): Omit<ServiceQuestion, "id"> => ({ label, kind: "text", required: false });

/** Perguntas prontas do orçamento: serviço usa as do ramo dele */
export function quotePresets(trade: ChargeTrade): Omit<ServiceQuestion, "id">[] {
  if (!isGoods(trade)) return questionPresets(trade as ServiceKind);
  return [text(trade === "fashion" ? "Quais tamanhos?" : trade === "food" ? "Quantas pessoas?" : "Qual é o tema?"), text("Quantas unidades?"), text("Para que dia?")];
}

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");

/** Item novo sob orçamento já nasce perguntando o básico (ids fixos: ver emptyCharge) */
export const startQuestions = (trade: ChargeTrade): ServiceQuestion[] => quotePresets(trade).slice(0, MAX_QUESTIONS).map((q, i) => ({ ...q, id: `cb_p${i + 1}` }));

/** "O que você precisa saber do cliente?": toque para pôr ou tirar */
export function QuoteQuestions({ value, seed, onChange, trade }: { value: ServiceQuestion[]; /** muda quando o rascunho troca a lista: o editor completo abre com ela */ seed: number; onChange: (v: ServiceQuestion[]) => void; trade: ChargeTrade }) {
  const presets = quotePresets(trade);
  // tirada com um toque, a pergunta escrita pela loja continua na lista para voltar
  const [off, setOff] = useState<ServiceQuestion[]>([]);
  const [full, setFull] = useState(false);
  const idle = [...off, ...presets.map((q, i) => ({ ...q, id: `cb_p${i + 1}` }))].filter((q, i, all) => !value.some((v) => same(v.label, q.label)) && all.findIndex((x) => same(x.label, q.label)) === i);
  const room = value.length < MAX_QUESTIONS;
  const isPreset = (q: ServiceQuestion) => presets.some((p) => same(p.label, q.label));

  return (
    <Block label="O que você precisa saber do cliente?">
      <Title hint="Ele responde antes de enviar. Toque para tirar ou pôr.">O que você precisa saber do cliente?</Title>
      {full ? (
        <ServiceQuestionsEditor key={seed} initial={value} presets={presets} onChange={onChange} />
      ) : (
        <>
          <input type="hidden" name="questions" value={JSON.stringify(value)} />
          {value.map((q) => (
            <div key={q.id} className="flex items-center gap-2.5">
              <Mark
                on
                label={q.label || "Pergunta"}
                onClick={() => {
                  if (q.label.trim() && !isPreset(q)) setOff((o) => [...o, q]);
                  onChange(value.filter((x) => x.id !== q.id));
                }}
              />
              {isPreset(q) ? (
                <p className="text-[14px] text-ink">
                  {q.label}
                  {q.required && <span className="text-fg-3"> (obrigatória)</span>}
                </p>
              ) : (
                <Input aria-label="Pergunta" value={q.label} onChange={(e) => onChange(value.map((x) => (x.id === q.id ? { ...x, label: e.target.value } : x)))} placeholder="Ex.: Qual cor você quer?" maxLength={QUESTION_LABEL_MAX} />
              )}
            </div>
          ))}
          {idle.map((q) => (
            <div key={`fora-${q.label}`} className={cn("flex items-center gap-2.5", !room && "opacity-50")}>
              <Mark
                on={false}
                label={q.label}
                disabled={!room}
                onClick={() => {
                  setOff((o) => o.filter((x) => x.id !== q.id));
                  onChange([...value, value.some((v) => v.id === q.id) ? { ...q, id: newId() } : q]);
                }}
              />
              <p className="text-[14px] text-fg-2">{q.label}</p>
            </div>
          ))}
          {room ? <AddLink onClick={() => onChange([...value, { ...text(""), id: newId() }])}>Outra pergunta</AddLink> : <p className="text-[12.5px] text-fg-3">São até {MAX_QUESTIONS} perguntas: menos perguntas, mais pedidos.</p>}
        </>
      )}
      <button type="button" onClick={() => setFull((v) => !v)} className="hit-y relative justify-self-start text-[12.5px] font-medium text-fg-2 underline underline-offset-4">
        {full ? "Voltar para a lista" : "Mudar o tipo de resposta"}
      </button>
    </Block>
  );
}

const Mark = ({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={on}
    aria-label={label}
    onClick={onClick}
    disabled={disabled}
    className={cn("hit relative grid size-6 shrink-0 place-items-center rounded-full", on ? "bg-ink text-on-ink" : "border-2 border-line-2 text-transparent")}
  >
    <Check className="size-3.5" strokeWidth={3} />
  </button>
);

/** "Mostrar um valor de referência?" */
export function QuoteReference({ form, change, err, wire }: PartProps) {
  const { on, price } = form.quote;
  return (
    <Block label="Valor de referência">
      <input type="hidden" name="charge" value={wire} />
      <label className="flex cursor-pointer items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-ink">Mostrar um valor de referência?</span>
          <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">Ex.: “a partir de {money(400)} cada”. O cliente já tem uma ideia.</span>
        </span>
        <input type="checkbox" role="switch" checked={on} onChange={(e) => change((f) => ({ ...f, quote: { ...f.quote, on: e.target.checked } }))} className="peer sr-only" />
        <span aria-hidden className={cn("flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-ink/10", on ? "bg-ink" : "bg-raised")}>
          <i className={cn("size-5 rounded-full bg-card shadow-key transition-transform", on && "translate-x-5")} />
        </span>
      </label>
      {on && (
        <div className="grid gap-1 border-t border-line pt-3">
          <div className="flex items-center gap-2.5">
            <label htmlFor="price" className="min-w-0 flex-1 text-[14px] font-semibold text-ink">
              A partir de
            </label>
            <Price id="price" name={PRICE} value={price} onChange={(v) => change((f) => ({ ...f, quote: { ...f.quote, price: v } }))} wrong={Boolean(err(PRICE))} className="w-[130px]" />
          </div>
          <Wrong>{err(PRICE)}</Wrong>
        </div>
      )}
      <Wrong>{err("charge")}</Wrong>
    </Block>
  );
}
