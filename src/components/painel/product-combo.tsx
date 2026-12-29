"use client";

import { useState } from "react";
import { Check, Minus, Plus, Search, X } from "lucide-react";
import { COMBO_ITEMS_MAX, COMBO_QTY_MAX, comboUnits, type ComboItem } from "@/lib/combo";
import { money } from "@/lib/format";
import { cn, normalize } from "@/lib/utils";
import { splitCombo } from "./combo-lost";

/** Produto que a loja pode pôr no combo */
export type ComboChoice = { id: string; name: string; price: number; section: string; /** o cliente escolhe algo nele (sabor, adicionais) */ picks?: boolean };

/** Escolhe os produtos do combo e a quantidade de cada um */
export function ComboEditor({
  choices,
  value,
  onChange,
  price,
  lostNames = [],
}: {
  choices: ComboChoice[];
  value: ComboItem[];
  onChange: (v: ComboItem[]) => void;
  /** preço do combo digitado no formulário (centavos) */
  price: number;
  /** nome dos itens que ainda existem, mas não podem mais entrar no combo */
  lostNames?: { id: string; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const qty = new Map(value.map((i) => [i.productId, i.qty]));
  const { valid, lost, apart } = splitCombo(value, choices);
  const full = valid.length >= COMBO_ITEMS_MAX;
  const token = normalize(query).trim();
  const shown = choices.filter((c) => !token || normalize(`${c.name} ${c.section}`).includes(token));

  function set(id: string, n: number) {
    if (n <= 0) onChange(value.filter((i) => i.productId !== id));
    else if (qty.has(id)) onChange(value.map((i) => (i.productId === id ? { ...i, qty: Math.min(COMBO_QTY_MAX, n) } : i)));
    else if (!full) onChange([...value, { productId: id, qty: 1 }]);
  }

  return (
    <div className="grid gap-3">
      {lost.length > 0 && (
        <div role="status" className="grid gap-2 rounded-[20px] bg-amber-soft p-4">
          <p className="text-[13px] leading-snug text-fg">
            <b className="font-semibold text-ink">{lost.length === 1 ? "Um item não pode mais entrar no combo" : "Alguns itens não podem mais entrar no combo"}.</b>{" "}
            Por isso o combo aparece esgotado para o cliente. Tire da lista e, se quiser, ponha outro no lugar.
          </p>
          <ul className="grid gap-1">
            {lost.map((i) => {
              const name = lostNames.find((p) => p.id === i.productId)?.name ?? "Produto que não existe mais";
              return (
                <li key={i.productId} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug text-ink">
                    {i.qty}× {name}
                  </span>
                  <button
                    type="button"
                    onClick={() => set(i.productId, 0)}
                    aria-label={`Tirar ${name} do combo`}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-card px-4 text-[13px] font-semibold text-ink"
                  >
                    <X className="size-4" /> Tirar
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {choices.length > 8 && (
        <label className="flex h-12 items-center gap-2.5 rounded-full bg-sunken px-4">
          <Search className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder="Procurar produto"
            aria-label="Procurar produto para o combo"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-fg-3"
          />
        </label>
      )}
      <ul className="max-h-[340px] divide-y divide-line overflow-y-auto rounded-[20px] border-[1.5px] border-line-2 px-4">
        {shown.map((c) => {
          const n = qty.get(c.id) ?? 0;
          return (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className={cn("block text-[14.5px] leading-snug text-ink", n > 0 && "font-semibold")}>{c.name}</span>
                <span className="block text-[12.5px] tabular-nums text-fg-2">{money(c.price)}</span>
                {n > 0 && c.picks && <span className="block text-[12.5px] leading-snug text-fg-2">{n > 1 ? "O cliente monta cada um" : "O cliente monta este"}</span>}
              </span>
              {n > 0 ? (
                <span className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => set(c.id, n - 1)} aria-label={n === 1 ? `Tirar ${c.name}` : `Menos ${c.name}`} className="grid size-10 place-items-center rounded-full bg-sunken text-ink">
                    <Minus className="size-4" />
                  </button>
                  <b className="w-6 text-center text-[15px] font-semibold tabular-nums text-ink">{n}</b>
                  <button type="button" onClick={() => set(c.id, n + 1)} disabled={n >= COMBO_QTY_MAX} aria-label={`Mais ${c.name}`} className="grid size-10 place-items-center rounded-full bg-sunken text-ink disabled:opacity-40">
                    <Plus className="size-4" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => set(c.id, 1)}
                  disabled={full}
                  aria-label={`Pôr ${c.name} no combo`}
                  className="h-10 shrink-0 rounded-full border-[1.5px] border-line-2 px-4 text-[13px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-40"
                >
                  Pôr
                </button>
              )}
            </li>
          );
        })}
        {!shown.length && <li className="py-4 text-[13.5px] text-fg-2">Nenhum produto com esse nome.</li>}
      </ul>
      {comboUnits(valid) >= 2 ? (
        <p role="status" className="flex items-start gap-2 rounded-[14px] bg-sunken p-3 text-[13px] leading-snug text-fg-2">
          <Check className="mt-px size-4 shrink-0 text-mint" strokeWidth={3} aria-hidden />
          <span>
            Separado sai por <b className="font-semibold text-ink">{money(apart)}</b>.{" "}
            {price <= 0 ? "Ponha o preço do combo lá em cima." : price < apart ? (
              <>
                No combo por {money(price)}, o cliente economiza <b className="font-semibold text-ink">{money(apart - price)}</b>.
              </>
            ) : (
              "O combo não está mais barato que os itens separados."
            )}
          </span>
        </p>
      ) : (
        <p className="text-[12.5px] leading-snug text-fg-2">Escolha pelo menos 2 itens (pode ser 2 do mesmo).</p>
      )}
    </div>
  );
}
