"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { reviewAction, undoAction, withdrawAction } from "@/app/painel/motoboys/actions";
import { cn } from "@/lib/utils";
import { useAct } from "./act";
import { pillInk, pillLine } from "./ui";

/** 15 minutos para desfazer sem registro; some sozinho quando o prazo acaba */
export function UndoDeal({ dealId, until, now }: { dealId: string; until: string; now: string }) {
  const [left, setLeft] = useState(() => Math.ceil((Date.parse(until) - Date.parse(now)) / 60_000));
  const { run, pending } = useAct();
  useEffect(() => {
    // conta a partir da hora do servidor: o relógio do celular pode estar errado
    const t = window.setInterval(() => setLeft((n) => n - 1), 60_000);
    return () => window.clearInterval(t);
  }, []);
  if (left <= 0) return null;
  return (
    <button type="button" disabled={pending} onClick={() => run("undo", () => undoAction(dealId))} className={cn(pillLine, "w-full")}>
      {pending && <Loader2 className="size-4 animate-spin" />} Desfazer <span className="font-normal text-fg-2">({left === 1 ? "falta 1 minuto" : `faltam ${left} minutos`})</span>
    </button>
  );
}

export function WithdrawDeal({ dealId }: { dealId: string }) {
  const router = useRouter();
  const { run, pending } = useAct();
  return (
    <button type="button" disabled={pending} onClick={() => run("withdraw", () => withdrawAction(dealId), () => router.replace("/painel/motoboys?aba=vagas"))} className={cn(pillLine, "w-full")}>
      {pending && <Loader2 className="size-4 animate-spin" />} Retirar convite
    </button>
  );
}

const QUESTIONS = [
  { key: "asAgreed", text: "Veio como combinado?" },
  { key: "goodWork", text: "Cuidou dos pedidos?" },
  { key: "again", text: "Chamaria de novo?" },
] as const;

/** Três perguntas de sim ou não. O outro lado só vê quando os dois responderem, ou depois de 7 dias */
export function ReviewBox({ dealId, name }: { dealId: string; name: string }) {
  const [a, setA] = useState<Partial<Record<(typeof QUESTIONS)[number]["key"], boolean>>>({});
  const { run, pending } = useAct();
  const full = QUESTIONS.every((q) => a[q.key] !== undefined);
  return (
    <section aria-labelledby="avaliar" className="rounded-[24px] bg-card p-4 shadow-float">
      <h2 id="avaliar" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Como foi com {name}?</h2>
      <div className="mt-2 divide-y divide-line">
        {QUESTIONS.map((q) => (
          <div key={q.key} role="radiogroup" aria-label={q.text} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1 text-[14.5px] text-ink">{q.text}</span>
            {([true, false] as const).map((v) => (
              <button key={String(v)} type="button" role="radio" aria-checked={a[q.key] === v} onClick={() => setA((x) => ({ ...x, [q.key]: v }))} className={cn("h-11 min-w-14 rounded-full border px-4 text-[14px] font-semibold transition-colors", a[q.key] === v ? "border-ink bg-ink text-on-ink" : "border-line-2 text-fg hover:border-fg-3")}>
                {v ? "Sim" : "Não"}
              </button>
            ))}
          </div>
        ))}
      </div>
      <button type="button" disabled={!full || pending} onClick={() => run("review", () => reviewAction(dealId, { asAgreed: a.asAgreed!, goodWork: a.goodWork!, again: a.again! }))} className={cn(pillInk, "mt-2 w-full")}>
        {pending && <Loader2 className="size-4 animate-spin" />} Enviar
      </button>
      <p className="mt-2 text-center text-[12.5px] leading-snug text-fg-3">{name} só vê quando os dois responderem, ou depois de 7 dias.</p>
    </section>
  );
}
