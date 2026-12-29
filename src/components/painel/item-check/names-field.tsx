"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/field";
import { splitNames, splitReady } from "../charge/form";

/**
 * Vários nomes num campo só: a vírgula (ou Enter) separa, e colar uma lista também serve. O que ainda está sem vírgula
 * já conta em `value`, então ninguém perde o último nome por tocar direto em "Arrumar".
 */
export function NamesField({ id, value, onChange, placeholder, wrong, describedBy }: { id: string; value: string; onChange: (v: string) => void; placeholder: string; wrong?: boolean; describedBy?: string }) {
  const [names, setNames] = useState(() => splitNames(value));
  const [text, setText] = useState("");
  const tell = (list: string[], typed: string) => {
    setNames(list);
    setText(typed);
    onChange([...list, ...splitNames(typed)].join("\n"));
  };
  const add = (typed: string) => {
    const has = new Set(names.map((n) => n.toLocaleLowerCase("pt-BR")));
    tell([...names, ...splitNames(typed).filter((n) => !has.has(n.toLocaleLowerCase("pt-BR")) && has.add(n.toLocaleLowerCase("pt-BR")))], "");
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {names.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {names.map((n) => (
            <li key={n} className="inline-flex min-h-9 max-w-full items-center rounded-full bg-sunken pl-3.5 pr-0.5 text-[14px] font-medium text-ink">
              <span className="min-w-0 [overflow-wrap:anywhere]">{n}</span>
              <button type="button" aria-label={`Tirar ${n}`} onClick={() => tell(names.filter((x) => x !== n), text)} className="hit relative grid size-8 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:text-ink">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id={id}
        value={text}
        onChange={(e) => (splitReady(e.target.value) ? add(e.target.value) : tell(names, e.target.value))}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          add(text);
        }}
        placeholder={names.length ? "Mais um" : placeholder}
        enterKeyHint="done"
        autoComplete="off"
        aria-invalid={wrong || undefined}
        aria-describedby={describedBy}
      />
    </div>
  );
}
