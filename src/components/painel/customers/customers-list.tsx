"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { calledCustomer } from "@/app/painel/clientes/actions";
import { SURFACE } from "@/components/painel/surface";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button } from "@/components/ui/button";
import { matchesClient, whenText } from "@/lib/clients/forms";
import { callMessage, seenText, type CameWord, type Customer } from "@/lib/clients/light-rules";
import { calledText } from "@/lib/clients/return-text";
import { runAction } from "@/lib/safe-action";
import { cn, initials, whatsappLink } from "@/lib/utils";

const PAGE = 60;
/** até aqui a lista inteira cabe no olho: sem busca */
const EASY = 8;

/** `call`: na aba "Para voltar", cada pessoa ganha o WhatsApp com a conversa pronta. A busca acontece no aparelho: o nome nunca vai no endereço */
export function CustomersList({ rows, call, one, came, today }: { rows: Customer[]; call: { link: string | null; orders: boolean } | null; /** "cliente" ou "paciente" */ one: string; came: CameWord; today: string }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(PAGE);
  const q = useDeferredValue(text);
  const found = q.trim() ? rows.filter((r) => matchesClient(r, q)) : rows;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {rows.length > EASY && (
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
            aria-label={`Buscar ${one}`}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="search"
            className="h-12 w-full rounded-full bg-card pl-11 pr-4 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
          />
        </div>
      )}
      {found.length === 0 ? (
        <p role="status" className="px-4 py-10 text-center text-[14.5px] text-fg-2">
          Ninguém com esse nome ou telefone.
        </p>
      ) : (
        <ul className={cn(SURFACE, "divide-y divide-line overflow-hidden")}>
          {found.slice(0, shown).map((r) => (
            <Row key={r.id} row={r} call={call} came={came} today={today} />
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

function Row({ row: r, call, came, today }: { row: Customer; call: { link: string | null; orders: boolean } | null; came: CameWord; today: string }) {
  const chat = call && whatsappLink(r.phone, callMessage(r, call.link, call.orders));
  return (
    <li className="flex items-center">
      <Link href={`/painel/clientes/${r.id}`} className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-[13px] font-semibold text-fg-2" aria-hidden>
          {initials(r.name)}
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[15.5px] font-semibold text-ink">{r.name}</b>
          <span className="block truncate text-[13.5px] text-fg-2">{call ? r.returnOn === today ? "Volta hoje" : `Volta era ${whenText(r.returnOn!, today)}` : (calledText(r, today) ?? seenText(r, today, came))}</span>
        </span>
        {!call && r.returnOn && (
          <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-semibold tabular-nums", r.due ? "bg-amber-soft text-amber-deep" : "bg-sunken text-fg-2")}>Volta {whenText(r.returnOn, today)}</span>
        )}
        {!call && <ChevronRight className="hidden size-4 shrink-0 text-fg-3 sm:block" aria-hidden />}
      </Link>
      {chat && (
        <a
          href={chat}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void runAction(() => calledCustomer(r.id))}
          aria-label={`Chamar ${r.name} no WhatsApp`}
          className="mr-3 inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink [&_svg]:size-[17px]"
        >
          <WhatsAppIcon />
          Chamar
        </a>
      )}
    </li>
  );
}
