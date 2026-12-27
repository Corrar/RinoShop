"use client";

import { useState } from "react";
import { MoneyInput } from "../fields";
import { typedPrice, type PhotoEffect, type PhotoQuestion } from "@/lib/product-photo/doubts";
import type { PhotoRow } from "@/lib/product-photo/rows";
import { rowPrice } from "./work";

/** As dúvidas da leitura, cada uma com respostas prontas. Responder não é obrigatório */
export function Questions({ questions, rows, onAnswer, onItems, disabled }: { questions: PhotoQuestion[]; rows: readonly PhotoRow[]; onAnswer: (q: PhotoQuestion, e: PhotoEffect, label: string) => void; /** escolher um por um os itens de cada grupo da pergunta */ onItems: (q: PhotoQuestion) => void; disabled: boolean }) {
  if (!questions.length) return null;
  return (
    <section aria-labelledby="duvidas" className="overflow-hidden rounded-[24px] bg-card shadow-float">
      <div className="px-4 pb-1 pt-4">
        <h2 id="duvidas" className="scroll-mt-24 text-[18px] font-bold tracking-[-0.02em] text-ink">
          {questions.length === 1 ? "Só uma dúvida" : `Só ${questions.length} dúvidas`}
        </h2>
        <p className="text-[13.5px] text-fg-2">Toque na resposta certa.</p>
      </div>
      <ul className="divide-y divide-line">
        {questions.map((q) => (
          <Question key={q.id} q={q} rows={rows} onAnswer={(e, label) => onAnswer(q, e, label)} onItems={() => onItems(q)} disabled={disabled} />
        ))}
      </ul>
    </section>
  );
}

const pill = "inline-flex min-h-11 items-center rounded-full border-[1.5px] border-line-2 bg-card px-4 text-left text-[14.5px] font-semibold leading-tight text-ink transition-[border-color,transform] hover:border-ink active:scale-[.98] disabled:opacity-40 [overflow-wrap:anywhere]";

function Question({ q, rows, onAnswer, onItems, disabled }: { q: PhotoQuestion; rows: readonly PhotoRow[]; onAnswer: (e: PhotoEffect, label: string) => void; onItems: () => void; disabled: boolean }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  // "os 12 itens de Adicionais": mostra quais são
  const about = q.kind === "addon" ? q.answers.flatMap((a) => ((a.effect.to === "choice" || a.effect.to === "skip") && a.effect.rows.length > 1 ? a.effect.rows : [])) : [];
  const list = rows.filter((r) => about.includes(r.key));
  const send = () => {
    const effect = typedPrice(q, text);
    if (effect) onAnswer(effect, `R$ ${text.trim()}`);
    else setBad(true);
  };
  /** já há um preço para tocar; sem nenhum, digitar vem primeiro */
  const ready = q.kind !== "price" || q.answers.some((a) => a.effect.to === "price" || a.effect.to === "ok");
  const answers = (
    <div className="flex flex-wrap gap-2">
      {q.answers.map((a) => (
        <button key={a.label} type="button" disabled={disabled} onClick={() => onAnswer(a.effect, a.label)} className={pill}>
          {a.label}
        </button>
      ))}
      {q.kind === "where" && q.about.group && (
        <button type="button" disabled={disabled} onClick={onItems} className={pill}>
          Escolher um por um
        </button>
      )}
    </div>
  );
  const field = q.input === "price" && (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex items-center gap-2"
    >
      <MoneyInput aria-label={ready ? "Outro preço" : "Preço"} placeholder={ready ? "outro preço" : "0,00"} value={text} maxLength={12} aria-invalid={bad || undefined} onChange={(e) => (setBad(false), setText(e.target.value))} className="w-[160px] [&_input]:text-[16px]!" />
      <button type="submit" disabled={disabled || !text.trim()} className="h-11 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink transition-opacity disabled:opacity-30">
        Pronto
      </button>
      {bad && <span className="text-[12.5px] text-danger">Preço inválido</span>}
    </form>
  );
  return (
    <li data-question={q.kind} data-q={q.id} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-2.5 px-4 py-3.5">
      <p className="text-[15.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{q.text}</p>
      {list.length > 0 && <p className="-mt-1.5 line-clamp-3 text-[13px] leading-snug text-fg-2">{list.map((r) => `${r.name} ${rowPrice(r).text}`).join(", ")}</p>}
      {ready ? answers : field}
      {ready ? field : answers}
    </li>
  );
}
