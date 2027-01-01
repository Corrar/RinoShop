"use client";

import { useState } from "react";
import { CalendarOff } from "lucide-react";
import { awayAction } from "@/app/(site)/motoboys/actions";
import { awayLimits } from "@/lib/courier/away-text";
import type { StoreZone } from "@/lib/store-zone";
import { ActSheet, MainButton } from "./sheets";
import { said, SField, SInput } from "./signup-kit";
import { softButton } from "./ui";
import { useAct } from "./use-act";
import { cn } from "@/lib/utils";

/** "Vou ficar fora": escolhe o dia da volta */
export function AwayButton({ tz }: { tz: StoreZone }) {
  const { busy, act } = useAct();
  const [limits, setLimits] = useState<{ min: string; max: string } | null>(null);
  const [day, setDay] = useState("");
  const [error, setError] = useState<string>();
  const close = () => setLimits(null);
  const save = () => {
    if (!limits || day < limits.min || day > limits.max) return setError("Escolha um dia de amanhã até 90 dias.");
    act(() => awayAction(day), close);
  };
  return (
    <>
      <button type="button" onClick={() => setLimits(awayLimits(new Date(), tz))} className={cn(softButton, "w-full")}>
        <CalendarOff className="size-4" aria-hidden /> Tirar folga com data de volta
      </button>
      <ActSheet open={limits !== null} onClose={close} busy={busy} title="Tirar folga" foot={<MainButton busy={busy} onClick={save}>Confirmar folga</MainButton>}>
        <p className="text-[14px] leading-snug text-fg">Até lá você sai da lista das lojas e não recebe aviso de vaga. No dia escolhido, volta sozinho. O que já combinou continua valendo.</p>
        <SField id="folga-volta" label="Que dia você volta?" error={error}>
          <SInput id="folga-volta" type="date" min={limits?.min} max={limits?.max} value={day} onChange={(e) => (setDay(e.target.value), setError(undefined))} {...said("folga-volta", error)} />
        </SField>
      </ActSheet>
    </>
  );
}
