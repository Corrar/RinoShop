"use client";

import { useState } from "react";
import { removeCareAction, saveCareAction } from "@/app/motoboy/moto/actions";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { said, SField, SInput } from "@/components/motoboy/signup-kit";
import { softButton, textButton } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { CARES, EVERY_MAX, EVERY_MIN, isKm, kmText, nextYear, parseKm, type CareKind, type DateCare, type KmCare } from "@/lib/courier/bike-text";
import { dayText } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import { KM_HELP } from "./km-sheet";

export function CareSheet({ kind, care, km, guess, onClose }: { kind: CareKind; care: KmCare | DateCare | undefined; km: number | null; guess: boolean; onClose: () => void }) {
  const { busy, act } = useAct();
  const byKm = CARES[kind].by === "km";
  const old = care && "every" in care ? care : null;
  const [every, setEvery] = useState(old ? String(old.every) : "");
  const [last, setLast] = useState(old ? String(old.last) : km === null ? "" : String(km));
  const [due, setDue] = useState(care && "due" in care ? care.due : "");
  const [errors, setErrors] = useState<{ every?: string; last?: string; due?: string }>({});

  const save = () => {
    const [e, l] = [parseKm(every), parseKm(last)];
    const wrong = byKm
      ? { every: isKm(e) && e >= EVERY_MIN && e <= EVERY_MAX ? undefined : `Escreva de ${EVERY_MIN} a ${EVERY_MAX.toLocaleString("pt-BR")} km.`, last: isKm(l) ? undefined : KM_HELP }
      : { due: due ? undefined : "Escolha a data." };
    setErrors(wrong);
    if (Object.values(wrong).some(Boolean)) return;
    act(() => saveCareAction(kind, byKm ? { every: e, last: l } : { due }), onClose);
  };

  return (
    <ActSheet open onClose={onClose} busy={busy} title={CARES[kind].label} foot={<MainButton busy={busy} onClick={save}>Salvar lembrete</MainButton>}>
      {byKm ? (
        <>
          <SField id="moto-cada" label="A cada quantos km?" hint="O manual da moto diz o intervalo certo." error={errors.every}>
            <SInput id="moto-cada" inputMode="numeric" autoComplete="off" maxLength={8} value={every} onChange={(e) => setEvery(e.target.value)} {...said("moto-cada", errors.every, true)} />
          </SField>
          <SField id="moto-ultima" label="Com quantos km foi feito da última vez?" error={errors.last}>
            <SInput id="moto-ultima" inputMode="numeric" autoComplete="off" maxLength={10} value={last} onChange={(e) => setLast(e.target.value)} {...said("moto-ultima", errors.last)} />
          </SField>
          {old && km !== null && km > old.last && parseKm(last) !== km && (
            <button type="button" onClick={() => setLast(String(km))} className={cn(softButton, "w-full")}>
              Fiz agora, com {guess && "cerca de "}{kmText(km)}
            </button>
          )}
        </>
      ) : (
        <>
          <SField id="moto-vence" label="Vence em que dia?" error={errors.due}>
            <SInput id="moto-vence" type="date" value={due} onChange={(e) => setDue(e.target.value)} {...said("moto-vence", errors.due)} />
          </SField>
          {care && "due" in care && due === care.due && (
            <button type="button" onClick={() => setDue(nextYear(care.due))} className={cn(softButton, "w-full")}>
              Já renovei: mudar para {dayText(nextYear(care.due))}
            </button>
          )}
        </>
      )}
      {care && (
        <button type="button" disabled={busy} onClick={() => act(() => removeCareAction(kind), onClose)} className={cn(textButton, "justify-self-start text-danger-deep!")}>
          Tirar este lembrete
        </button>
      )}
    </ActSheet>
  );
}
