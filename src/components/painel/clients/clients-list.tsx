"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { SURFACE } from "@/components/painel/surface";
import { Button } from "@/components/ui/button";
import { matchesClient, whenText } from "@/lib/clients/forms";
import { calledText } from "@/lib/clients/return-text";
import type { BackRow } from "@/lib/clients/queue";
import { cn, initials } from "@/lib/utils";

const PAGE = 60;

/** `due`: quem está na fila "Para voltar". Só essas pessoas ganham o amarelo; a data que ainda vem fica cinza. Quem está com o acompanhamento acabando mostra isso */
export function ClientsList({ rows, due, today }: { rows: BackRow[]; due: string[]; today: string }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const q = useDeferredValue(text);
  const queue = new Set(due);
  const found = q.trim() ? rows.filter((r) => matchesClient(r, q)) : rows;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div role="search" className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
        <input
          type="search"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setShown(PAGE);
          }}
          placeholder="Nome ou telefone"
          aria-label="Buscar paciente"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="search"
          className="h-12 w-full rounded-full bg-card pl-11 pr-4 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
        />
      </div>
      {found.length === 0 ? (
        <p role="status" className="px-4 py-10 text-center text-[14.5px] text-fg-2">
          Ninguém com esse nome ou telefone.
        </p>
      ) : (
        <ul className={cn(SURFACE, "divide-y divide-line overflow-hidden")}>
          {found.slice(0, shown).map((r) => (
            <li key={r.id}>
              <Link href={`/painel/pacientes/${r.id}`} className="flex min-h-[68px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-[13px] font-semibold text-fg-2" aria-hidden>
                  {initials(r.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[15.5px] font-semibold text-ink">{r.name}</b>
                  <span className="block truncate text-[13.5px] text-fg-2">{calledText(r, today) ?? (r.lastSeenOn ? `Última consulta ${whenText(r.lastSeenOn, today)}` : "Sem avaliação ainda")}</span>
                </span>
                {(r.plan || (r.returnOn && (queue.has(r.id) || r.returnOn > today))) && (
                  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-semibold tabular-nums", queue.has(r.id) ? "bg-amber-soft text-amber-deep" : "bg-sunken text-fg-2")}>
                    {r.plan?.text ?? `Voltar ${whenText(r.returnOn!, today)}`}
                  </span>
                )}
                <ChevronRight className="hidden size-4 shrink-0 text-fg-3 sm:block" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {found.length > shown && (
        <Button type="button" variant="secondary" className="h-11 justify-self-center" onClick={() => setShown((n) => n + PAGE)}>
          Mostrar mais
        </Button>
      )}
    </div>
  );
}
