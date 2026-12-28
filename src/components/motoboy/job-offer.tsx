"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { applyAction, previewJobAction } from "@/app/(site)/motoboys/actions";
import { MoneyInput } from "@/components/painel/fields";
import { Field } from "@/components/ui/field";
import type { JobDay } from "@/lib/courier/queries-courier";
import type { PayKind } from "@/lib/courier/types";
import { parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { type Place, PLACES } from "@/lib/courier/places";
import { Choices } from "./sheets";
import { noDayText } from "./text";
import { SignSheet } from "./sign-sheet";
import { inkButton, textButton, upper } from "./ui";

const newKey = () => (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `vaga-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** Campos de "Outro valor", conforme a forma de pagar. Vazio = fica como a loja pôs */
export function OtherValue({ pay, daily, per, onDaily, onPer, errors }: { pay: PayKind; daily: string; per: string; onDaily: (v: string) => void; onPer: (v: string) => void; errors?: Record<string, string[]> }) {
  return (
    <div className="flex gap-3 [&>*]:min-w-0 [&>*]:flex-1">
      {pay !== "DELIVERY" && (
        <Field label="Diária" htmlFor="outra-diaria" error={errors?.dailyCents}>
          <MoneyInput id="outra-diaria" value={daily} onChange={(e) => onDaily(e.target.value)} />
        </Field>
      )}
      {pay !== "DAILY" && (
        <Field label="Por entrega" htmlFor="outra-entrega" error={errors?.perCents}>
          <MoneyInput id="outra-entrega" value={per} onChange={(e) => onPer(e.target.value)} />
        </Field>
      )}
    </div>
  );
}
/** "7,50" → 750; vazio ou ilegível não vai */
export const otherCents = (daily: string, per: string) => {
  const cents = (v: string) => {
    const n = v.trim() ? parseMoney(v) : Number.NaN;
    return Number.isFinite(n) ? n : undefined;
  };
  return { dailyCents: cents(daily), perCents: cents(per) };
};

/** Escolher os dias, a moto e aceitar a vaga */
export function JobOffer({ code, urgent, days, pay, anyBike, storeName, at }: { code: string; urgent: boolean; days: JobDay[]; pay: PayKind; anyBike: boolean; storeName: string; at: Place }) {
  const router = useRouter();
  const open = days.filter((d) => d.free && !d.busy);
  const [starts, setStarts] = useState(() => open.map((d) => d.start));
  const [bike, setBike] = useState<"COURIER" | "STORE" | null>(null);
  const [asking, setAsking] = useState(false);
  const [daily, setDaily] = useState("");
  const [per, setPer] = useState("");
  const [sheet, setSheet] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  // a mesma chave em toda a página: tocar duas vezes não cria duas propostas
  const [key] = useState(newKey);
  const choices = { starts, ...(bike ? { bike } : {}), ...(asking ? { other: otherCents(daily, per) } : {}) };
  const cta = urgent ? "Posso ir" : "Aceito e quero esta vaga";

  function go() {
    if (!starts.length) return setMissing("Escolha pelo menos um dia.");
    if (anyBike && !bike) return setMissing("Escolha a moto que vai usar.");
    setMissing(null);
    setSheet(true);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {days.length > 1 && (
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-[13.5px] font-semibold text-ink">Dias que você pode</legend>
          {days.map((d) => {
            const off = !d.free || d.busy;
            const on = starts.includes(d.start);
            return (
              <label key={d.start} className={cn("flex min-h-11 items-center gap-3 rounded-[14px] bg-sunken px-3 py-2 has-focus-visible:ring-4 has-focus-visible:ring-ink/10", off ? "opacity-60" : "cursor-pointer")}>
                <input type="checkbox" disabled={off} checked={on} onChange={() => setStarts((s) => (on ? s.filter((x) => x !== d.start) : [...s, d.start].sort()))} className="sr-only" />
                <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink">
                  {upper(d.when)}
                  {off && <span className="block text-[12.5px] font-medium text-fg-2">{d.busy ? "Você já tem trabalho nesse horário" : "Já preenchido"}</span>}
                </span>
                {!off && (
                  <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-[6px] border-[1.5px]", on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-transparent")}>
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>
      )}
      {anyBike && (
        <Choices
          name="bike"
          label="Com que moto?"
          value={bike}
          onChange={setBike}
          options={[
            { key: "COURIER", label: "A minha" },
            { key: "STORE", label: "A da loja", hint: "A gasolina das entregas é por conta dela" },
          ]}
        />
      )}
      {asking && (
        <div className="grid gap-2">
          <OtherValue pay={pay} daily={daily} per={per} onDaily={setDaily} onPer={setPer} />
          <p className="text-[12.5px] leading-snug text-fg-2">Você propõe uma vez. A loja aceita ou não.</p>
        </div>
      )}
      {missing && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {missing}
        </p>
      )}
      <div className="grid gap-1">
        <button type="button" onClick={go} disabled={!open.length} className={`${inkButton} min-h-12! w-full text-[15px]!`}>
          {cta}
        </button>
        {!open.length && <p className="text-center text-[13px] font-medium leading-snug text-fg-2">{noDayText(days)}</p>}
        {!asking && open.length > 0 && (
          <button type="button" onClick={() => setAsking(true)} className={`${textButton} justify-self-center`}>
            Propor outro valor
          </button>
        )}
      </div>
      <SignSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={`Contrato com ${storeName}`}
        cta={cta}
        after="Falta a loja confirmar. Até lá, você pode retirar."
        load={() => previewJobAction(code, choices)}
        sign={(read, safety) => applyAction(code, choices, read, key, safety)}
        onDone={(r) => router.push(PLACES[at].deal(String(r.data?.dealId)))}
      />
    </div>
  );
}
