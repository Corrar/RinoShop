"use client";

import { useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { removeEntryAction, saveEntryAction } from "@/app/motoboy/ganhos/actions";
import { Choices } from "@/components/motoboy/sheets";
import { said, SField, SInput, SSelect } from "@/components/motoboy/signup-kit";
import { textButton } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { dark, line, Window } from "@/components/painel/addons/window";
import { MoneyInput } from "@/components/painel/fields";
import { CARE_KINDS, CARES, isKm, parseKm, type CareKind } from "@/lib/courier/bike-text";
import { ENTRY_KINDS, ENTRY_NOTE_MAX, hasKm, type EntryKind } from "@/lib/courier/earnings-text";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** com `id`, é uma anotação que já existe */
export type EntryStart = { id?: string; kind: EntryKind; cents?: number; day: string; note?: string; km?: number };
const KINDS = (["FUEL", "MAINTENANCE", "OTHER"] as const).map((key) => ({ key, label: ENTRY_KINDS[key] }));

export function EntryWindow({ start, firstDay, today, onClose }: { start: EntryStart; firstDay: string; today: string; onClose: () => void }) {
  const income = start.kind === "INCOME";
  const id = useId();
  const { busy, act } = useAct();
  const [kind, setKind] = useState<EntryKind>(start.kind);
  const [value, setValue] = useState(centsToInput(start.cents));
  const [day, setDay] = useState(start.day);
  const [note, setNote] = useState(start.note ?? "");
  const [km, setKm] = useState(start.km === undefined ? "" : String(start.km));
  const [care, setCare] = useState<CareKind | "">("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [asking, setAsking] = useState(false);
  const what = income ? "ganho" : "gasto";

  const save = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseMoney(value);
    if (!(cents > 0)) return setErrors({ cents: ["Escreva o valor. Exemplo: 35,00"] });
    const kms = hasKm(kind) ? parseKm(km) : null;
    if (kms !== null && !isKm(kms)) return setErrors({ km: ["Escreva só os números. Exemplo: 18420"] });
    setErrors({});
    act(async () => {
      const r = await saveEntryAction(start.id ?? null, { kind, cents, day, note, km: kms, care: kind === "MAINTENANCE" && care ? care : null });
      if (!r.ok) setErrors(r.errors ?? {});
      return r;
    }, onClose);
  };

  if (asking)
    return (
      <Window
        title="Apagar esta anotação?"
        note={`${ENTRY_KINDS[start.kind]}, ${money(start.cents)}. Não dá para desfazer.`}
        busy={busy}
        onClose={onClose}
        footer={
          <>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={cn(line, "flex-1")}>
              Manter
            </button>
            <button type="button" disabled={busy} onClick={() => act(() => removeEntryAction(start.id!), onClose)} className={cn(dark, "flex-1")}>
              {busy && <Loader2 className="animate-spin" aria-hidden />} Apagar
            </button>
          </>
        }
      >
        {null}
      </Window>
    );

  return (
    <Window
      title={start.id ? `Editar ${what}` : income ? "Anotar ganho por fora" : "Anotar gasto"}
      note={income ? "O que você recebeu e não passou pela rede do Vitraa." : undefined}
      busy={busy}
      onClose={onClose}
      footer={
        <button type="submit" form={id} disabled={busy} className={cn(dark, "w-full")}>
          {busy && <Loader2 className="animate-spin" aria-hidden />} Salvar
        </button>
      }
    >
      <form id={id} onSubmit={save} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {!income && <Choices name={`${id}-tipo`} label="Com o quê?" value={kind} options={KINDS} onChange={setKind} />}
        {kind === "MAINTENANCE" && !start.id && (
          <SField id={`${id}-feito`} label="O que foi feito?" optional hint="Se tiver lembrete em Minha moto, ele recomeça sozinho.">
            <SSelect id={`${id}-feito`} value={care} onChange={(e) => setCare(e.target.value as CareKind | "")} {...said(`${id}-feito`, undefined, true)}>
              <option value="">Outra coisa</option>
              {CARE_KINDS.filter((k) => CARES[k].by === "km").map((k) => (
                <option key={k} value={k}>
                  {CARES[k].label}
                </option>
              ))}
            </SSelect>
          </SField>
        )}
        <SField id={`${id}-valor`} label="Valor" error={errors.cents?.[0]}>
          <MoneyInput id={`${id}-valor`} value={value} onChange={(e) => setValue(e.target.value)} maxLength={12} className="[&_input]:h-12 [&_input]:text-[18px]" {...said(`${id}-valor`, errors.cents?.[0])} />
        </SField>
        <SField id={`${id}-dia`} label="Dia" error={errors.day?.[0]}>
          <SInput id={`${id}-dia`} type="date" value={day} min={firstDay} max={today} onChange={(e) => setDay(e.target.value)} {...said(`${id}-dia`, errors.day?.[0])} />
        </SField>
        {hasKm(kind) && (
          <SField id={`${id}-km`} label="Km da moto" optional hint="Mostra quanto a gasolina custa por km e acerta os lembretes." error={errors.km?.[0]}>
            <SInput id={`${id}-km`} inputMode="numeric" value={km} maxLength={10} autoComplete="off" onChange={(e) => setKm(e.target.value)} {...said(`${id}-km`, errors.km?.[0], true)} />
          </SField>
        )}
        <SField id={`${id}-obs`} label="Observação" optional error={errors.note?.[0]}>
          <SInput id={`${id}-obs`} value={note} maxLength={ENTRY_NOTE_MAX} autoComplete="off" onChange={(e) => setNote(e.target.value)} {...said(`${id}-obs`, errors.note?.[0])} />
        </SField>
        {errors.kind?.[0] && <p className="text-[13px] font-medium text-danger">{errors.kind[0]}</p>}
        {start.id && (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className={cn(textButton, "justify-self-start text-danger-deep!")}>
            Apagar anotação
          </button>
        )}
      </form>
    </Window>
  );
}
