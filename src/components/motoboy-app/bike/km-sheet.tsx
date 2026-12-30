"use client";

import { useState } from "react";
import { setKmAction } from "@/app/motoboy/moto/actions";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { said, SField, SInput } from "@/components/motoboy/signup-kit";
import { useAct } from "@/components/motoboy/use-act";
import { isKm, parseKm } from "@/lib/courier/bike-text";

export const KM_HELP = "Escreva só os números. Exemplo: 18420";

export function KmSheet({ km, onClose }: { km: number | null; onClose: () => void }) {
  const { busy, act } = useAct();
  const [value, setValue] = useState(km === null ? "" : String(km));
  const [error, setError] = useState<string>();
  const save = () => {
    const n = parseKm(value);
    if (!isKm(n)) return setError(KM_HELP);
    act(() => setKmAction(n), onClose);
  };
  return (
    <ActSheet open onClose={onClose} busy={busy} title="Km da moto" foot={<MainButton busy={busy} onClick={save}>Salvar</MainButton>}>
      <SField id="moto-km" label="Quantos km aparecem no painel?" error={error}>
        <SInput id="moto-km" inputMode="numeric" autoComplete="off" maxLength={10} value={value} onChange={(e) => (setValue(e.target.value), setError(undefined))} {...said("moto-km", error)} />
      </SField>
    </ActSheet>
  );
}
