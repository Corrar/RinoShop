"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { showReport } from "@/app/relatorio/[id]/actions";
import { Field, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { failureMessage } from "@/lib/safe-action";
import type { OpenedReport } from "@/lib/clients/report";
import { PrintReport } from "./print-report";
import { ReportGone } from "./report-gone";
import { ReportSheet } from "./report-sheet";

type State = OpenedReport | { state: "failed"; message: string } | null;

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SAYS = {
  wrong: "Não confere. Veja o dia e o mês.",
  wait: "Muitas tentativas. Espere um pouco ou peça outro link.",
} as const;

/**
 * O React 19 limpa o formulário depois de cada envio: errar o dia apagava o mês também. Quando abre, o formulário sai
 * da tela; enquanto está nela, o que foi escolhido fica
 */
const keepBirth = (form: HTMLFormElement) => {
  const stay = (e: Event) => e.preventDefault();
  form.addEventListener("reset", stay);
  return () => form.removeEventListener("reset", stay);
};

/** Os dados só chegam na resposta deste botão. Nada fica guardado: ao recarregar, a página pergunta de novo */
export function ReportDoor({ id, token, asksBirth }: { id: string; token: string; asksBirth: boolean }) {
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [state, open] = useActionState<State>(async () => {
    try {
      return await showReport(id, token, asksBirth ? { day: Number(day), month: Number(month) } : null);
    } catch (e) {
      return { state: "failed", message: failureMessage(e) };
    }
  }, null);
  const top = useRef<HTMLDivElement>(null);
  const opened = state?.state === "ok";
  // quem usa leitor de tela continua do começo da folha, e não de um botão que sumiu
  useEffect(() => {
    if (opened) top.current?.focus();
  }, [opened]);

  if (state?.state === "ok")
    return (
      <div ref={top} tabIndex={-1} className="mx-auto grid w-full max-w-[794px] grid-cols-[minmax(0,1fr)] gap-4 outline-none">
        <h1 className="sr-only">Seu relatório</h1>
        <ReportSheet sheet={state.sheet} />
        <PrintReport label="Salvar em PDF" variant="ink" className="w-full sm:w-auto sm:justify-self-center" />
      </div>
    );
  if (state?.state === "gone") return <ReportGone />;

  const error = state && (state.state === "failed" ? state.message : SAYS[state.state]);
  return (
    <form ref={keepBirth} action={open} className="mx-auto grid w-full max-w-[360px] grid-cols-[minmax(0,1fr)] gap-5">
      <div className="text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink">Seu relatório</h1>
        <p className="mt-2 text-[15px] leading-snug text-fg-2">{asksBirth ? "Para abrir, diga quando você faz aniversário." : "Toque para abrir."}</p>
      </div>
      {asksBirth && (
        <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3">
          <Field label="Dia">
            <Select required value={day} onChange={(e) => setDay(e.target.value)} autoComplete="bday-day" className="h-12 text-[16px]">
              <option value="" disabled />
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mês">
            <Select required value={month} onChange={(e) => setMonth(e.target.value)} autoComplete="bday-month" className="h-12 text-[16px]">
              <option value="" disabled />
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      <p role="alert" className="text-center text-[14px] font-medium text-danger-deep empty:hidden">
        {error}
      </p>
      <SubmitButton variant="ink" size="lg" pendingText="Abrindo" className="w-full">
        Abrir
      </SubmitButton>
    </form>
  );
}
