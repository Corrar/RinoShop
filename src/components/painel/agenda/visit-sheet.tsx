"use client";

import { useEffect, useState } from "react";
import { Plus, UserRound } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { fromMinutes, type Professional } from "@/lib/booking";
import { matchesClient } from "@/lib/clients/forms";
import type { VisitInput, VisitKind } from "@/lib/visits";
import { Pills } from "../charge/ui";
import { CourierSheet } from "../courier/sheet";
import { TALL } from "../nutrition/parts";
import type { NewBlock } from "./block-sheet";
import { FIELD, PILL } from "./ui";
import { LABEL, SaveNotes, useWhen, WhenFields, type NewSeed } from "./when-fields";

export type Person = { id: string; name: string; /** já teve consulta: a próxima é retorno */ seen?: boolean; /** ainda tem consulta no pacote, e quanto ela dura (null = a loja não disse) */ plan?: number | null };
/** A agenda de quem tem fichas. `matches`: consulta do app ainda sem ficha e quem tem o mesmo telefone */
export type People = { /** "Paciente" */ one: string; clients: Person[]; matches: Record<string, { id: string; name: string }[]> };
/** `clientId` ausente = nome novo, a ficha nasce junto */
export type NewVisit = Omit<VisitInput, "clientId"> & { clientId?: string; name: string };

/** De quem é a consulta, com o "já veio" da ficha: quem faltou à primeira marca a primeira de novo */
export const personOf = (people: People | null, i: { clientId: string | null; name: string }): Person | null =>
  i.clientId ? (people?.clients.find((c) => c.id === i.clientId) ?? { id: i.clientId, name: i.name }) : null;

const minutesOf = (kind: VisitKind, p: Person | null) => (kind === "FIRST" ? 60 : (kind === "PLAN" && p?.plan) || 30);
const KINDS: { value: VisitKind; text: string }[] = [
  { value: "FIRST", text: "Primeira" },
  { value: "RETURN", text: "Retorno" },
];
const OF_PLAN = { value: "PLAN" as const, text: "Do pacote" };
const inPlan = (p: Person | null) => p?.plan !== undefined;
const SHOWN = 5;
const kindOf = (p: Person | null): VisitKind => (inPlan(p) ? "PLAN" : p?.seen ? "RETURN" : "FIRST");

/** Marca a consulta de alguém da lista ou de um nome novo. `moving`: a consulta já existe e só muda de hora */
export function VisitSheet({ people, seed, client, moving = false, clash, today, pros, onDraft, onClose, onSave, onBlock }: {
  people: People;
  seed: NewSeed;
  client: Person | null;
  moving?: boolean;
  clash: (b: NewBlock) => string[];
  today: string;
  pros: Professional[];
  onDraft: (d: NewBlock | null) => void;
  onClose: () => void;
  onSave: (v: NewVisit) => Promise<string | null>;
  /** troca para a folha de bloqueio, no mesmo dia e hora */
  onBlock?: (seed: NewSeed) => void;
}) {
  const team = pros.length > 1;
  const [person, setPerson] = useState<Person | null>(client);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<VisitKind>(kindOf(client));
  const w = useWhen({ ...seed, end: moving ? seed.end : Math.min(1440, seed.start + minutesOf(kindOf(client), client)), proId: seed.proId ?? (team ? undefined : null) }, "A consulta", team, true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const one = people.one.toLowerCase();
  const typed = q.trim().replace(/\s+/g, " ");
  const found = typed ? people.clients.filter((c) => matchesClient({ name: c.name, phone: "" }, typed)) : [];
  // ninguém com esse nome: o que foi digitado já vale como ficha nova
  const name = person?.name ?? (found.length ? "" : typed);
  const { day, from, to, who, fits } = w;
  const taken = w.wrong ? [] : clash({ day, endDay: day, start: from, end: to, proId: w.proId, note: name });

  useEffect(() => {
    onDraft(fits ? { day, endDay: day, start: from, end: to, proId: who || null, note: name } : null);
  }, [fits, day, from, to, who, name, onDraft]);

  function pickKind(k: VisitKind, who = person) {
    setKind(k);
    w.setMinutes(minutesOf(k, who));
  }
  function pick(p: Person) {
    setPerson(p);
    setError(null);
    pickKind(kindOf(p), p);
  }
  async function save() {
    const wrong = !name ? (typed ? `Toque no ${one} ou em Criar ficha.` : `Escolha o ${one}.`) : w.wrong;
    if (wrong) return setError(wrong);
    setBusy(true);
    setError(null);
    const message = await onSave({ clientId: person?.id || undefined, name, kind, day, time: fromMinutes(from), minutes: to - from, proId: w.proId });
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <CourierSheet
      title={moving ? "Remarcar consulta" : "Nova consulta"}
      text={moving ? client?.name : undefined}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <SaveNotes error={error} taken={taken} />
          <button type="button" onClick={save} disabled={busy} className={buttonClass("ink", "lg", "w-full")}>
            {busy ? "Salvando…" : moving ? "Remarcar" : "Marcar consulta"}
          </button>
          {onBlock && (
            <button type="button" onClick={() => onBlock({ day: day || seed.day, start: fits ? from : seed.start, end: fits ? to : seed.end, proId: who === "" ? null : who })} disabled={busy} className={buttonClass("ghost", "md", "h-11! w-full")}>
              Só bloquear o horário
            </button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {!moving && (
          <>
            {person ? (
              <div className="flex min-h-14 items-center gap-3 rounded-[16px] bg-card py-2 pl-4 pr-2 shadow-float">
                <UserRound className="size-[18px] shrink-0 text-fg-3" aria-hidden />
                <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
                  <b className="truncate text-[15.5px] font-semibold text-ink">{person.name}</b>
                  {!person.id && <span className="text-[12.5px] text-fg-2">Ficha nova</span>}
                </span>
                <button type="button" onClick={() => {
                  setPerson(null);
                  if (kind === "PLAN") pickKind("FIRST", null);
                }} className={PILL}>
                  Trocar
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <label className={LABEL}>
                  {people.one}
                  <input value={q} maxLength={80} autoComplete="off" autoCapitalize="words" enterKeyHint="search" placeholder={`Nome do ${one}`} onChange={(e) => setQ(e.target.value)} className={FIELD} />
                </label>
                {typed && (
                  <ul aria-label={people.one} className="divide-y divide-line overflow-hidden rounded-[16px] bg-card shadow-float">
                    {found.slice(0, SHOWN).map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => pick(c)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[15px] text-ink transition-colors hover:bg-hover">
                          <UserRound className="size-[18px] shrink-0 text-fg-3" aria-hidden />
                          <span className="min-w-0 truncate">{c.name}</span>
                        </button>
                      </li>
                    ))}
                    <li>
                      <button type="button" onClick={() => pick({ id: "", name: typed })} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[15px] font-semibold text-ink transition-colors hover:bg-hover">
                        <Plus className="size-[18px] shrink-0" aria-hidden />
                        <span className="min-w-0 truncate">Criar ficha: {typed}</span>
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
            <Pills className={TALL} label="Tipo de consulta" value={kind} onPick={(k) => pickKind(k)} options={inPlan(person) ? [OF_PLAN, ...KINDS] : KINDS} />
          </>
        )}
        <WhenFields w={w} today={today} pros={pros} />
      </div>
    </CourierSheet>
  );
}
