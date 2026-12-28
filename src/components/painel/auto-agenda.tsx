"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { SUGGESTED_CHANGE_HOURS, type Booking } from "@/lib/booking";
import { CHANGE_OPTIONS, withAuto, withChangeHours } from "./booking-auto";
import { Pills } from "./charge/ui";

/** Horário marcado: a loja deixa entrar confirmado e escolhe até quando o cliente mexe no horário dele */
export function AutoAgenda({ value, onChange }: { value: Booking; onChange: (b: Booking) => void }) {
  const on = value.auto === true;
  // o prazo veio da chave, não da loja: a tela conta, e desligar a chave desfaz
  const [filled, setFilled] = useState(false);
  return (
    <section aria-labelledby="agenda-sozinha" className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex items-center justify-between gap-3">
        <p id="agenda-sozinha" className="text-[13.5px] font-semibold text-ink">
          Agenda que anda sozinha
        </p>
        <Link href="/painel/agenda" className="hit-y relative inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-ink underline-offset-4 hover:underline">
          Ver a Agenda <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[18px] border-[1.5px] border-line-2 p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-ink">Confirmar sozinho</span>
            <span id="confirmar-sozinho-dica" className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">
              Horário livre já entra confirmado, sem esperar você. Orçamento, encomenda e atendimento na casa do cliente ainda esperam você.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Confirmar sozinho"
            aria-describedby="confirmar-sozinho-dica"
            checked={on}
            onChange={(e) => {
              setFilled(e.target.checked && !value.changeHours);
              onChange(withAuto(value, e.target.checked, filled));
            }}
            className="peer sr-only"
          />
          <span aria-hidden className={cn("flex h-7 w-12 shrink-0 items-center rounded-full px-1 transition-colors peer-focus-visible:ring-4 peer-focus-visible:ring-ink/10", on ? "bg-ink" : "bg-raised")}>
            <i className={cn("size-5 rounded-full bg-card shadow-key transition-transform", on && "translate-x-5")} />
          </span>
        </label>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 border-t border-line pt-3.5">
          <div>
            <p className="text-[14px] font-semibold text-ink">Cliente pode remarcar e cancelar</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">
              {value.changeHours ? "Sozinho, até esse tempo antes do horário. Depois, ou com Pix pago, ele fala com você." : "Horário confirmado só muda falando com você."}
            </p>
          </div>
          <Pills
            label="Cliente pode remarcar e cancelar"
            options={CHANGE_OPTIONS}
            value={value.changeHours ?? 0}
            onPick={(h) => {
              setFilled(false);
              onChange(withChangeHours(value, h));
            }}
          />
          <p role="status" className="text-[12.5px] font-medium leading-snug text-mint-deep empty:hidden">
            {filled && on ? `Deixamos ${SUGGESTED_CHANGE_HOURS} h antes. Se preferir outro prazo, é só trocar.` : null}
          </p>
        </div>
      </div>
    </section>
  );
}
