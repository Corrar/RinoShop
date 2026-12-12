"use client";

import { useState } from "react";
import { MapPinned } from "lucide-react";
import { centsToInput, parseMoney } from "@/lib/format";
import { hoodKey, type DeliveryZone } from "@/lib/cart";
import { cn } from "@/lib/utils";
import { MoneyInput } from "./fields";

/**
 * Taxa por bairro (opcional). Bairro em branco paga a taxa padrão; com "só entrego
 * nesses bairros" marcado, quem escolher outro bairro só pode retirar.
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
  const names = [...neighborhoods];
  for (const z of zones) if (!names.some((n) => hoodKey(n) === hoodKey(z.neighborhood))) names.push(z.neighborhood);
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(zones.map((z) => [hoodKey(z.neighborhood), centsToInput(z.fee)])),
  );
  const [open, setOpen] = useState(zones.length > 0);

  function emit(nextText: Record<string, string>, nextOnly: boolean) {
    const list: DeliveryZone[] = [];
    for (const n of names) {
      const t = nextText[hoodKey(n)]?.trim();
      if (t) list.push({ neighborhood: n, fee: parseMoney(t) || 0 });
    }
    onChange(list, nextOnly);
  }

  const set = (name: string, v: string) => {
    const next = { ...text, [hoodKey(name)]: v };
    setText(next);
    emit(next, only);
  };

  return (
    <div className="sm:col-span-3">
      <input type="hidden" name="deliveryZones" value={JSON.stringify(zones)} />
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
              {only
                ? "Em branco: a loja não entrega no bairro."
                : `Em branco: o bairro paga a taxa padrão${defaultFee.trim() ? ` (R$ ${defaultFee.trim()})` : ""}.`}{" "}
              Use 0,00 para entrega grátis no bairro.
            </p>
          </div>
          <ul className="grid gap-x-6 gap-y-2 xl:grid-cols-2">
            {names.map((n) => (
              <li key={n} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-[13.5px] leading-tight text-fg">
                  {n}
                </span>
                <MoneyInput
                  aria-label={`Taxa para ${n}`}
                  value={text[hoodKey(n)] ?? ""}
                  onChange={(e) => set(n, e.target.value)}
                  placeholder={only ? "—" : "padrão"}
                  className="w-[128px] shrink-0"
                />
              </li>
            ))}
          </ul>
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
        </div>
      )}
    </div>
  );
}
