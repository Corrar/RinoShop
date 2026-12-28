"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { AddressSection } from "./address-section";
import { useCity } from "./city-context";
import { Sheet } from "./store/sheet";

/** "Adicionar endereço" do Perfil: a folha tem só os dois jeitos de criar um (GPS ou digitar) */
export function AddAddress() {
  const city = useCity();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="press inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] font-semibold text-on-ink sm:w-auto"
      >
        <Plus className="size-[18px]" strokeWidth={2.4} aria-hidden /> Adicionar endereço
      </button>
      <Sheet open={open} onClose={close} labelledBy={titleId} size="sm">
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-3.5 overflow-y-auto overscroll-contain bg-card px-4 pb-6 pt-7">
          <div className="flex items-start justify-between gap-3 px-1">
            <div className="grid gap-0.5">
              <h2 id={titleId} className="text-[16px] font-semibold tracking-[-0.02em] text-ink">
                Novo endereço
              </h2>
              <p className="text-[12.5px] leading-snug text-fg-2">
                Em {city.name}, {city.uf}. Para outra cidade, troque no topo do app.
              </p>
            </div>
            <button type="button" onClick={close} aria-label="Fechar" className="hit relative z-30 grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 transition-colors hover:bg-raised hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          <AddressSection adding onSaved={close} />
        </div>
      </Sheet>
    </>
  );
}
