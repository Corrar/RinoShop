"use client";

import { useState, useTransition } from "react";
import { MapPin, Pencil, Trash2 } from "lucide-react";
import { servedCityBySlug } from "@/lib/served-cities";
import type { SavedAddressView } from "@/lib/saved-addresses";
import { runAction } from "@/lib/safe-action";
import { formatAddress } from "@/components/site/address-store";
import { AddAddress } from "@/components/site/add-address";
import { useSaveOnChange } from "@/components/pwa/offline-copy";
import { deleteMyAddress, renameMyAddress } from "./address-actions";

/** Endereços da conta: adicionar (uma folha só para isso), renomear e apagar */
export function SavedAddressesList({ addresses, max }: { addresses: SavedAddressView[]; max: number }) {
  // a cópia para usar sem internet acompanha a lista
  useSaveOnChange(addresses.map((a) => `${a.id}:${a.label}:${formatAddress(a)}`).join("|"));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 sm:justify-items-start">
      {addresses.length > 0 ? (
        <ul className="grid w-full grid-cols-[minmax(0,1fr)] gap-2">
          {addresses.map((a) => (
            <Row key={a.id} a={a} />
          ))}
        </ul>
      ) : (
        <p className="text-[13.5px] leading-snug text-fg-2 sm:text-[14px]">Você ainda não salvou nenhum. O endereço de um pedido com entrega também aparece aqui.</p>
      )}
      {addresses.length < max ? <AddAddress /> : <p className="text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">Você já tem {max} endereços. Apague um para salvar outro.</p>}
    </div>
  );
}

function Row({ a }: { a: SavedAddressView }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(a.label);
  const [pending, start] = useTransition();
  const city = servedCityBySlug(a.city);

  const rename = () =>
    start(async () => {
      const res = await runAction(() => renameMyAddress(a.id, name));
      if (res?.ok) setEditing(false);
    });
  const remove = () => {
    if (!window.confirm(`Apagar o endereço "${a.label}" da sua conta?`)) return;
    start(async () => {
      await runAction(() => deleteMyAddress(a.id));
    });
  };

  return (
    <li className="flex items-center gap-3 rounded-[18px] bg-sunken/60 px-3 py-2 sm:py-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card text-fg-2">
        <MapPin className="size-[17px]" />
      </span>
      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            rename();
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 20))}
            maxLength={20}
            autoFocus
            aria-label="Nome do endereço"
            className="h-10 min-w-0 flex-1 rounded-[12px] border border-line-2 bg-card px-3 text-[14.5px] text-ink outline-none focus:border-ink"
          />
          <button type="submit" disabled={pending} className="hit relative h-10 shrink-0 rounded-full bg-ink px-4 text-[13px] sm:text-[13.5px] font-semibold text-on-ink disabled:opacity-60">
            Salvar
          </button>
        </form>
      ) : (
        <>
          <span className="grid min-w-0 flex-1 leading-tight">
            <b className="truncate text-[14px] sm:text-[14.5px] font-semibold text-ink">{a.label}</b>
            <small className="truncate text-[12px] sm:text-[12.5px] text-fg-2">
              {formatAddress(a)}
              {city ? ` · ${city.name}` : ""}
            </small>
          </span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={`Renomear ${a.label}`}
            className="hit relative grid size-9 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={pending}
            aria-label={`Apagar ${a.label}`}
            className="hit relative grid size-9 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-coral-soft hover:text-coral disabled:opacity-60"
          >
            <Trash2 className="size-4" />
          </button>
        </>
      )}
    </li>
  );
}
