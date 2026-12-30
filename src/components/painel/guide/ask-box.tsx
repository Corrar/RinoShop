"use client";

import { cn } from "@/lib/utils";
import { line } from "../addons/window";
import { SURFACE } from "../surface";
import { Grow, Thinking, quietOnPage } from "./parts";

/** Um pedido ou uma pergunta sem voltar ao começo. Enter manda */
export function AskBox({ id, label, value, max, placeholder, button, note, waiting = false, onChange, onSend, onCancel }: { id: string; label: string; value: string; max: number; placeholder: string; button: string; /** um cuidado, embaixo do campo */ note?: string; /** a resposta está vindo: a espera fica no lugar do campo */ waiting?: boolean; onChange: (v: string) => void; onSend: () => void; onCancel?: () => void }) {
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() && !waiting) onSend();
      }}
      className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-3 p-5")}
    >
      {waiting ? (
        <>
          <Thinking className="text-[17px]" />
          <p className="line-clamp-3 border-l-[3px] border-line-2 pl-3.5 text-[15px] leading-relaxed text-fg-2 [overflow-wrap:anywhere]">{value}</p>
          <button type="button" onClick={onCancel} className={cn(quietOnPage, "justify-self-start")}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          <label htmlFor={id} className="text-[16px] font-semibold leading-snug text-ink">
            {label}
          </label>
          <div className="flex flex-wrap items-end gap-2.5">
            <Grow
              id={id}
              value={value}
              maxLength={max}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                // Enter manda; para pular linha, Shift+Enter
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }}
              enterKeyHint="send"
              placeholder={placeholder}
              aria-describedby={note ? `${id}-aviso` : undefined}
              className="px-3.5 py-3 text-[16px] leading-snug text-ink placeholder:text-fg-3"
              box="min-h-12 min-w-[210px] flex-1 rounded-[16px] border border-line-2 transition-[border-color,box-shadow] focus-within:border-ink focus-within:ring-4 focus-within:ring-ink/[.06]"
            />
            <button type="submit" data-guide-send disabled={!value.trim()} className={cn(line, "w-full sm:w-auto")}>
              {button}
            </button>
          </div>
          {note && (
            <p id={`${id}-aviso`} className="text-[13.5px] leading-snug text-fg-2">
              {note}
            </p>
          )}
        </>
      )}
    </form>
  );
}
