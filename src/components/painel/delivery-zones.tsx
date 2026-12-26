"use client";

import { useEffect, useRef, useState } from "react";
import { MapPinned, X } from "lucide-react";
import { Select } from "@/components/ui/field";
import { centsToInput, parseMoney } from "@/lib/format";
import { hoodKey, MAX_ZONE_FEE, type DeliveryZone } from "@/lib/cart";
import { typedMoneyError } from "@/lib/typed-money";
import { cn } from "@/lib/utils";
import { MoneyInput } from "./fields";

/**
 * O que vale para os bairros fora da lista. "Só entrego nos bairros com taxa" sem nenhuma taxa não vale
 * (a loja ficaria sem entregar em lugar nenhum): a tela avisa em vez de prometer.
 */
export function zonesNote(only: boolean, zones: number, defaultFee: string): { others: string; warning: string | null } {
  const fee = defaultFee.trim();
  return {
    others: only && zones > 0 ? "Nos outros bairros a loja não entrega." : `Os outros bairros pagam a taxa padrão${fee ? ` (R$ ${fee})` : ""}.`,
    warning: only && zones === 0 ? "Coloque pelo menos um bairro com taxa. Sem isso, a loja continua entregando em todos." : null,
  };
}

/** Bairros com taxa digitada. O que não dá para ler vai como NaN (vazio no JSON) e o servidor recusa; antes virava grátis */
export const zonesFromText = (names: string[], text: Record<string, string>): DeliveryZone[] =>
  names.flatMap((n) => {
    const t = text[hoodKey(n)]?.trim();
    return t ? [{ neighborhood: n, fee: parseMoney(t) }] : [];
  });

/**
 * Taxa por bairro (opcional). Só aparecem os bairros com taxa própria; os outros pagam a taxa
 * padrão ou, com "só entrego nesses bairros" marcado, só podem retirar.
 * Vai para o servidor como JSON num campo escondido ("deliveryZones").
 */
export function DeliveryZonesEditor({
  neighborhoods,
  zones,
  only,
  defaultFee,
  onChange,
}: {
  neighborhoods: string[];
  zones: DeliveryZone[];
  only: boolean;
  defaultFee: string;
  onChange: (zones: DeliveryZone[], only: boolean) => void;
}) {
  // bairros da cidade + os que a loja já tinha (mesmo que tenham saído da lista)
  // guardados desde o começo: apagar a taxa para digitar outra não pode tirar o bairro do que é salvo
  const [own] = useState(() => zones.map((z) => z.neighborhood));
  const names = [...neighborhoods];
  for (const o of own) if (!names.some((n) => hoodKey(n) === hoodKey(o))) names.push(o);
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(zones.map((z) => [hoodKey(z.neighborhood), centsToInput(z.fee)])),
  );
  const [open, setOpen] = useState(zones.length > 0);
  // bairros na lista, na ordem em que entraram (o recém-colocado ainda sem taxa também fica)
  const [rows, setRows] = useState<string[]>(() => zones.map((z) => z.neighborhood));
  const rest = names.filter((n) => !rows.some((r) => hoodKey(r) === hoodKey(n)));
  const blank = rows.filter((r) => !text[hoodKey(r)]?.trim());
  const note = zonesNote(only, zones.length, defaultFee);
  const listRef = useRef<HTMLUListElement>(null);
  const added = useRef(false);
  // bairro novo na lista: o próximo passo é digitar a taxa
  useEffect(() => {
    if (!added.current) return;
    added.current = false;
    listRef.current?.querySelector<HTMLInputElement>("li:last-child input")?.focus();
  }, [rows]);

  function emit(nextText: Record<string, string>, nextOnly: boolean) {
    onChange(zonesFromText(names, nextText), nextOnly);
  }

  const set = (name: string, v: string) => {
    const next = { ...text, [hoodKey(name)]: v };
    setText(next);
    emit(next, only);
  };

  const add = (name: string) => {
    if (!name) return;
    added.current = true;
    setRows((r) => [...r, name]);
  };
  const remove = (name: string) => {
    setRows((r) => r.filter((x) => x !== name));
    set(name, "");
  };

  return (
    <div className="sm:col-span-3">
      <input type="hidden" name="deliveryZones" value={JSON.stringify(zonesFromText(names, text))} />
      <input type="hidden" name="deliveryZonesOnly" value={only ? "on" : ""} />
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink underline-offset-4 hover:underline"
        >
          <MapPinned className="size-4" /> Cobrar taxa diferente por bairro
        </button>
      ) : (
        <div className="grid gap-3 rounded-[16px] bg-card p-4">
          <div>
            <p className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
              <MapPinned className="size-4" /> Taxa por bairro
            </p>
            <p className="mt-0.5 text-[12.5px] text-fg-2">
              {note.others} Use 0,00 para entrega grátis no bairro.
            </p>
          </div>
          {rows.length > 0 && (
            <ul ref={listRef} className="grid gap-x-6 gap-y-2 xl:grid-cols-2">
              {rows.map((n) => {
                const wrong = typedMoneyError(text[hoodKey(n)] ?? "", MAX_ZONE_FEE);
                return (
                <li key={n} className="flex flex-wrap items-center gap-2">
                  {/* sem min-w-0: a palavra não quebra no meio; se não couber ao lado, a taxa desce uma linha */}
                  <span className="max-w-full flex-1 text-[13.5px] leading-tight text-fg">{n}</span>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <MoneyInput
                      aria-label={`Taxa para ${n}`}
                      value={text[hoodKey(n)] ?? ""}
                      onChange={(e) => set(n, e.target.value)}
                      placeholder="0,00"
                      aria-invalid={wrong ? true : undefined}
                      className="w-[104px] shrink-0 sm:w-[128px]"
                    />
                    <button
                      type="button"
                      onClick={() => remove(n)}
                      aria-label={`Tirar ${n} da lista`}
                      className="grid size-10 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-hover hover:text-ink"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  {wrong && (
                    <p role="status" className="basis-full text-xs text-danger">
                      {wrong}
                    </p>
                  )}
                </li>
                );
              })}
            </ul>
          )}
          {blank.length > 0 && (
            <p className="text-[12.5px] text-fg-2" role="status">
              Falta a taxa de {blank.length === 1 ? blank[0] : `${blank.length} bairros`}. Sem ela, o bairro não entra na lista.
            </p>
          )}
          {rest.length > 0 && (
            <Select aria-label="Colocar um bairro" value="" onChange={(e) => add(e.target.value)}>
              <option value="">{rows.length ? "Colocar outro bairro" : "Escolha um bairro"}</option>
              {rest.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
          <label className={cn("flex cursor-pointer items-start gap-2.5 rounded-[12px] p-2 text-[13.5px]", only && "bg-amber/10")}>
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => emit(text, e.target.checked)}
              className="mt-0.5 size-4 accent-ink"
            />
            <span>
              <b className="font-semibold text-ink">Só entrego nos bairros com taxa</b>
              <span className="block text-fg-2">Quem escolher outro bairro vê que a loja não entrega lá e pode retirar no balcão.</span>
            </span>
          </label>
          {note.warning && (
            <p className="rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-fg" role="status">
              {note.warning}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
