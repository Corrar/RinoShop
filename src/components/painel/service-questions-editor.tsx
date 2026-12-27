"use client";

import { useState } from "react";
import { MessageCircleQuestion, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/field";
import {
  CHOICE_MAX,
  CHOICE_TEXT_MAX,
  MAX_QUESTIONS,
  QUESTION_LABEL_MAX,
  type QuestionKind,
  type ServiceQuestion,
} from "@/lib/service-questions";

type Draft = { id: string; label: string; kind: QuestionKind; required: boolean; choices: string[] };

const newId = () => Math.random().toString(36).slice(2, 10);
const KIND_LABEL: Record<QuestionKind, string> = { text: "Texto curto", yesno: "Sim ou não", choice: "Escolha" };

const toDraft = (q: ServiceQuestion | Omit<ServiceQuestion, "id">): Draft => ({
  id: "id" in q ? q.id : newId(),
  label: q.label,
  kind: q.kind,
  required: q.required,
  choices: q.kind === "choice" ? [...(q.choices ?? [])] : [],
});

/**
 * "O que o cliente precisa informar": até 3 perguntas por serviço. Vai num campo
 * escondido em JSON; o servidor limpa e confere tudo de novo.
 */
export function ServiceQuestionsEditor({
  initial,
  presets,
  example = "Modelo do carro",
  onChange,
}: {
  initial: ServiceQuestion[];
  presets: Omit<ServiceQuestion, "id">[];
  /** exemplo do campo da pergunta */
  example?: string;
  /** a prévia do formulário acompanha */
  onChange?: (qs: Draft[]) => void;
}) {
  const [qs, setQs] = useState<Draft[]>(() => initial.map(toDraft));
  const set = (next: Draft[]) => {
    setQs(next);
    onChange?.(next);
  };
  const update = (id: string, fn: (q: Draft) => Draft) => set(qs.map((q) => (q.id === id ? fn(q) : q)));
  const full = qs.length >= MAX_QUESTIONS;
  const unused = presets.filter((p) => !qs.some((q) => q.label.trim().toLowerCase() === p.label.toLowerCase()));

  return (
    <div className="grid gap-3">
      <input
        type="hidden"
        name="questions"
        value={JSON.stringify(
          qs.map((q) => ({ id: q.id, label: q.label, kind: q.kind, required: q.required, ...(q.kind === "choice" ? { choices: q.choices } : {}) })),
        )}
      />
      {qs.map((q, i) => {
        const choiceOk = q.kind !== "choice" || q.choices.filter((c) => c.trim()).length >= 2;
        return (
          <fieldset key={q.id} className="grid gap-3 rounded-[20px] border-[1.5px] border-line-2 p-4">
            <legend className="sr-only">Pergunta {i + 1}</legend>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Input
                aria-label={`Pergunta ${i + 1}`}
                value={q.label}
                onChange={(e) => update(q.id, (x) => ({ ...x, label: e.target.value }))}
                placeholder={`Ex.: ${example}`}
                maxLength={QUESTION_LABEL_MAX}
              />
              <button
                type="button"
                aria-label={`Remover pergunta ${q.label || i + 1}`}
                onClick={() => set(qs.filter((x) => x.id !== q.id))}
                className="grid size-9 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink [&_svg]:size-4"
              >
                <X />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Tipo de resposta">
              {(Object.keys(KIND_LABEL) as QuestionKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={q.kind === k}
                  onClick={() => update(q.id, (x) => ({ ...x, kind: k, choices: k === "choice" && x.choices.length < 2 ? ["", ""] : x.choices }))}
                  className={cn(
                    "h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                    q.kind === k ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
                  )}
                >
                  {KIND_LABEL[k]}
                </button>
              ))}
              <label className="ml-auto inline-flex items-center gap-2 text-[13px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={q.required}
                  onChange={(e) => update(q.id, (x) => ({ ...x, required: e.target.checked }))}
                  className="size-4 accent-ink"
                />
                Obrigatória
              </label>
            </div>
            {q.kind === "choice" && (
              <div className="grid gap-2">
                {q.choices.map((c, k) => (
                  <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <Input
                      aria-label={`Opção ${k + 1} de ${q.label || "pergunta"}`}
                      value={c}
                      onChange={(e) => update(q.id, (x) => ({ ...x, choices: x.choices.map((y, j) => (j === k ? e.target.value : y)) }))}
                      placeholder={k === 0 ? "Ex.: Pequeno" : "Ex.: Grande"}
                      maxLength={CHOICE_TEXT_MAX}
                    />
                    <button
                      type="button"
                      aria-label={`Remover opção ${c || k + 1}`}
                      disabled={q.choices.length <= 2}
                      onClick={() => update(q.id, (x) => ({ ...x, choices: x.choices.filter((_, j) => j !== k) }))}
                      className="grid size-9 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken hover:text-ink disabled:opacity-30 [&_svg]:size-4"
                    >
                      <X />
                    </button>
                  </div>
                ))}
                {q.choices.length < CHOICE_MAX && (
                  <button
                    type="button"
                    onClick={() => update(q.id, (x) => ({ ...x, choices: [...x.choices, ""] }))}
                    className="hit-y relative inline-flex min-h-9 items-center gap-1.5 justify-self-start text-[13px] font-semibold text-ink underline-offset-4 hover:underline"
                  >
                    <Plus className="size-4" /> Adicionar opção
                  </button>
                )}
              </div>
            )}
            {(!q.label.trim() || !choiceOk) && (
              <p className="text-[12.5px] text-coral">
                {!q.label.trim() ? "Sem o texto da pergunta, ela não é salva." : "Escolha precisa de pelo menos 2 opções, senão não é salva."}
              </p>
            )}
          </fieldset>
        );
      })}

      {!full && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => set([...qs, { id: newId(), label: "", kind: "text", required: false, choices: [] }])}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
          >
            <MessageCircleQuestion className="size-4" /> Nova pergunta
          </button>
          {unused.slice(0, MAX_QUESTIONS - qs.length).map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => set([...qs, toDraft(p)])}
              className="h-9 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
            >
              + {p.label}
            </button>
          ))}
        </div>
      )}
      <p className="text-[12.5px] text-fg-3">
        {full
          ? `Limite de ${MAX_QUESTIONS} perguntas por serviço: menos perguntas, mais pedidos.`
          : "O cliente responde antes de pôr na sacola. As respostas chegam no pedido e no WhatsApp."}
      </p>
    </div>
  );
}
