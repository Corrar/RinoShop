"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/** Chave grande Tem / Acabou, com a palavra dentro. `on` = tem. Usada pelo dono e pelo atendente */
export function StockSwitch({ on, name, onChange, disabled }: { on: boolean; name: string; onChange: (on: boolean) => void; disabled?: boolean }) {
  const last = useRef(-1000);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name}: ${on ? "tem" : "acabou"}`}
      title={on ? "Tocar quando acabar" : "Tocar quando voltar"}
      disabled={disabled}
      onClick={(e) => {
        // dedo que bate duas vezes: o segundo toque desfaria o primeiro
        if (e.timeStamp - last.current < 400) return;
        last.current = e.timeStamp;
        onChange(!on);
      }}
      className={cn(
        "hit-y relative h-9 w-[92px] shrink-0 rounded-full text-[13px] font-semibold transition-colors duration-200 disabled:opacity-60",
        on ? "bg-[#1f7a4a] text-white" : "bg-raised text-ink",
      )}
    >
      <span
        aria-hidden
        className={cn("absolute left-1 top-1 size-7 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.3)] transition-transform duration-300 ease-spring motion-reduce:transition-none", on && "translate-x-[56px]")}
      />
      <span aria-hidden className={cn("absolute inset-y-0 grid place-items-center", on ? "left-0 right-8" : "left-8 right-0.5")}>
        {on ? "Tem" : "Acabou"}
      </span>
    </button>
  );
}
