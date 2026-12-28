"use client";

import { useEffect, useState } from "react";
import { DoorOpen } from "lucide-react";
import { claimMySeat } from "@/app/(site)/matricula/[id]/lesson-actions";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { countdown, holdText } from "./enroll-text";
import { MainButton } from "./step-parts";

/** A hora de agora, andando com a tela aberta */
export function useNow(every = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, every);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [every]);
  return now;
}

/** "Abriu uma vaga": a vaga guardada para quem é da vez, com o tempo que resta */
export function SeatCard({ id, token, until, classText, tz, onChange }: { id: string; token: string | null; until: string; classText: string; tz: StoreZone; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const now = useNow();
  const left = countdown(until, now);
  if (!left) return null;
  async function claim() {
    if (busy) return;
    setBusy(true);
    await runAction(() => claimMySeat({ id, token }));
    // recusada (o prazo acabou com a tela aberta): mostra o que vale agora
    await onChange();
    setBusy(false);
  }
  return (
    <section aria-label="Vaga guardada" className="rounded-[20px] bg-mint-soft p-3.5 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-white sm:size-11">
          <DoorOpen className="size-[18px] sm:size-5" strokeWidth={2.2} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink sm:text-[19px]">Abriu uma vaga para você!</h2>
          {classText && <p className="mt-1 text-[14px] text-fg [overflow-wrap:anywhere]">{classText}</p>}
          <p className="mt-1 text-[13.5px] tabular-nums text-fg-2" suppressHydrationWarning>
            Guardada até {holdText(until, now, tz)}. <b className="font-semibold text-ink">{left.endsWith("dias") ? "Restam" : "Resta"} {left}</b>
          </p>
        </div>
      </div>
      <div className="mt-3.5">
        <MainButton onClick={() => void claim()} busy={busy}>
          Quero a vaga
        </MainButton>
      </div>
    </section>
  );
}
