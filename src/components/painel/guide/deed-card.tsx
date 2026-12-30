"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { ArrowRight, Check, ChevronDown, Info, Loader2, MessageCircleQuestion, Undo2 } from "lucide-react";
import { doDeeds, undoDeeds } from "@/app/painel/assistente/deed-actions";
import { runAction } from "@/lib/safe-action";
import type { Deed, DeedAsk, DeedDone, DeedLine, DeedOption, DeedReply } from "@/lib/store-guide/deeds/types";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { SURFACE } from "../surface";
import { quietOnPage } from "./parts";

/* ------------------------------ o que o cartão mostra ------------------------------ */

type Body = { kind: "done"; done: DeedDone; /** sem Desfazer */ closed?: boolean; /** isto é o que voltou */ undone?: boolean } | { kind: "ask"; ask: DeedAsk } | { kind: "said"; text: string; /** é o motivo de um Desfazer que não deu, inteiro ou em parte */ kept?: boolean };
export type DeedEntry = Body & { id: number };
/** `already`, `missed` e `left` vêm da leitura (DeedRead), não da gravação */
type More = { already?: readonly string[]; missed?: boolean; left?: readonly string[]; /** a resposta é de um "desfaz" escrito: diz o que voltou, sem outro Desfazer */ undone?: boolean };
const missedText = (left: readonly string[]) => (left.length ? `Não achei o lugar de ${left.join(" e ")}. Escreva só essa parte de novo.` : "Não entendi uma parte. Escreva só ela de novo.");

/** o que voltou anda de trás para a frente: a lista fica na ordem em que a pessoa viu */
const bodies = ({ done, asks, problems }: DeedReply, { already = [], missed = false, left = [], undone = false }: More = {}): Body[] => [
  ...(done ? [undone ? { kind: "done" as const, done: { ...done, lines: done.lines.toReversed() }, undone, closed: true } : { kind: "done" as const, done }] : []),
  ...asks.map((ask) => ({ kind: "ask" as const, ask })),
  ...[...problems, ...already, ...(missed ? [missedText(left)] : [])].map((text) => ({ kind: "said" as const, text, ...(undone && problems.includes(text) ? { kept: true } : {}) })),
];
/** Troca uma parte do cartão pelo que veio no lugar dela */
const swap = (list: readonly DeedEntry[], id: number, next: Body[]): DeedEntry[] => {
  const from = Math.max(...list.map((e) => e.id)) + 1;
  return list.flatMap((e) => (e.id === id ? next.map((b, i) => ({ ...b, id: from + i })) : [e]));
};
export const entriesOf = (reply: DeedReply, more?: More): DeedEntry[] => bodies(reply, more).map((b, id) => ({ ...b, id }));
/** `reply` null = escolheu deixar como está, ou tirar só da lista */
export const afterAsk = (list: readonly DeedEntry[], id: number, reply: DeedReply | null, text = "Deixei como está.") => swap(list, id, reply ? bodies(reply) : [{ kind: "said", text }]);
/** Faz a opção tocada. `onDone`: alguma coisa mudou na loja, e como volta */
export async function doPick(deeds: Deed[], onDone?: (undo: Deed[]) => void): Promise<DeedReply> {
  const r = await doDeeds(deeds);
  if (r.done) onDone?.(r.done.undo);
  return r;
}
/** Volta uma ordem. `onUndone`: não precisa mais ser oferecida */
export async function doUndo(undo: Deed[], onUndone?: (undo: Deed[]) => void): Promise<DeedReply> {
  const r = await undoDeeds(undo);
  if (r.done) onUndone?.(undo);
  return r;
}
/** O que voltou entra no lugar do que tinha sido feito; se não deu, fica só o motivo: o valor de antes já não é o da loja */
export function afterUndo(list: readonly DeedEntry[], id: number, reply: DeedReply): DeedEntry[] {
  return list.some((e) => e.id === id && e.kind === "done") ? swap(list, id, bodies(reply, { undone: true })) : [...list];
}
/** só leva a outra tela: não há o que confirmar aqui */
const onlyTells = (e: DeedEntry) => e.kind === "ask" && !e.ask.options.some((o) => o.deeds?.length);
export function titleOf(list: readonly DeedEntry[]): string {
  if (list.some((e) => e.kind === "done" && !e.undone)) return "Pronto";
  const asks = list.filter((e) => e.kind === "ask");
  if (asks.length) return asks.every(onlyTells) ? "Resposta" : "Preciso confirmar";
  const kept = list.some((e) => e.kind === "said" && e.kept);
  if (list.some((e) => e.kind === "done")) return kept ? "Desfiz só uma parte" : "Desfeito";
  return kept ? "Não desfiz" : "Nada mudou";
}
/** Pergunta de sim ou não: a única opção que faz alguma coisa. Com várias, ou num susto ("é isso mesmo?"), nenhuma chama mais */
function mainOf(list: readonly DeedEntry[], { options }: DeedAsk): DeedOption | null {
  const does = options.filter((o) => o.deeds?.length);
  return list.filter((e) => e.kind === "ask").length === 1 && does.length === 1 && !does[0].deeds!.some((d) => "sure" in d && d.sure) ? does[0] : null;
}

/* ------------------------------ a tela ------------------------------ */

function Line({ title, what, before, after, note }: DeedLine) {
  return (
    <li className="min-w-0 py-2.5 [overflow-wrap:anywhere]">
      <p className="text-[15px] font-semibold leading-snug text-ink">
        {title} <span className="font-normal text-fg-2">· {what}</span>
      </p>
      <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] leading-snug tabular-nums">
        {before != null && (
          <>
            <span className="min-w-0 text-fg-2">
              <span className="sr-only">de </span>
              {before}
            </span>
            <ArrowRight className="size-4 shrink-0 text-fg-3" aria-hidden />
            <span className="sr-only">para </span>
          </>
        )}
        <span className="min-w-0 font-semibold text-ink">{after}</span>
      </p>
      {note && <p className="mt-1 text-[14px] leading-snug text-fg-2">{note}</p>}
    </li>
  );
}

const SHOWN = 6;
/** Lista comprida: as primeiras à vista e o resto num toque */
function Lines({ lines }: { lines: readonly DeedLine[] }) {
  // um item a mais não vale um botão
  const cut = lines.length > SHOWN + 1 ? SHOWN : lines.length;
  const list = (some: readonly DeedLine[]) => (
    <ul className="divide-y divide-line">
      {some.map((l, i) => (
        <Line key={i} {...l} />
      ))}
    </ul>
  );
  return (
    <>
      {list(lines.slice(0, cut))}
      {cut < lines.length && (
        <details className="group border-t border-line">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[14.5px] font-semibold text-ink group-open:hidden [&::-webkit-details-marker]:hidden">
            {`Ver mais ${lines.length - cut}`}
            <ChevronDown className="size-4 text-fg-3" aria-hidden />
          </summary>
          {list(lines.slice(cut))}
        </details>
      )}
    </>
  );
}

const Badge = ({ icon: Icon, tone }: { icon: typeof Check; tone: string }) => (
  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", tone)} aria-hidden>
    <Icon className="size-[18px]" strokeWidth={2.3} />
  </span>
);

/**
 * O que o Assistente acabou de fazer, com o antes, o depois e o Desfazer, e o que ele precisa perguntar.
 * Quem usa troca a `key` a cada resposta nova: daqui para a frente o cartão anda sozinho.
 */
export function DeedCard({ reply, already, missed, left, undone, focus = false, onDone, onUndone, onDrop }: { reply: DeedReply; /** acabou de chegar no lugar do que a pessoa tocou: leva o foco ao título */ focus?: boolean; /** fez alguma coisa a partir de uma pergunta */ onDone?: (undo: Deed[]) => void; /** o botão Desfazer voltou esta */ onUndone?: (undo: Deed[]) => void; /** tira o item só da sugestão que está na tela */ onDrop?: (name: string) => void } & More) {
  const id = useId();
  const [list, setList] = useState(() => entriesOf(reply, { already, missed, left, undone }));
  /** a parte que está sendo feita agora */
  const [at, setAt] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(focus);
  // o botão tocado saiu da tela: o foco vai para o título, que diz o que aconteceu
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    title.current?.focus({ preventScroll: true });
  }, [list]);

  const settle = (next: (now: DeedEntry[]) => DeedEntry[]) => {
    moved.current = true;
    setList(next);
  };
  function act(key: string, run: () => Promise<DeedReply>, then: (now: DeedEntry[], r: DeedReply) => DeedEntry[]) {
    if (busy) return;
    setAt(key);
    start(async () => {
      const r = await runAction(run);
      if (r) start(() => settle((now) => then(now, r)));
    });
  }
  function pick(entry: number, key: string, o: DeedOption) {
    if (o.deeds?.length) return act(key, () => doPick(o.deeds, onDone), (now, r) => afterAsk(now, entry, r));
    if (busy) return;
    if (o.drop) onDrop?.(o.drop);
    settle((now) => afterAsk(now, entry, null, o.drop ? "Tirei desta lista. Na loja nada mudou." : undefined));
  }

  if (!list.length) return null;
  return (
    <section data-guide-card className={cn(SURFACE, "min-w-0 overflow-hidden px-4 pb-4 pt-4 motion-safe:animate-fade-up sm:px-5 sm:pt-5")} aria-labelledby={`${id}-t`}>
      <h2 ref={title} id={`${id}-t`} tabIndex={-1} className="text-[17px] font-bold leading-tight tracking-[-0.01em] text-ink outline-none">
        {titleOf(list)}
      </h2>
      <div className="mt-1.5 divide-y divide-line">
        {list.map((e) => {
          if (e.kind === "done") {
            const key = `${e.id}`;
            return (
              <div key={e.id} className="flex min-w-0 gap-3 py-2">
                {e.undone ? <Badge icon={Undo2} tone="mt-2 bg-sunken text-fg-2" /> : <Badge icon={Check} tone="mt-2 bg-mint-soft text-mint-deep" />}
                <div className="min-w-0 flex-1">
                  <Lines lines={e.done.lines} />
                  {e.done.undo.length > 0 && !e.closed && (
                    <button type="button" onClick={() => act(key, () => doUndo(e.done.undo, onUndone), (now, r) => afterUndo(now, e.id, r))} aria-disabled={busy} className={cn(quietOnPage, "my-1 aria-disabled:opacity-60")}>
                      {busy && at === key ? <Loader2 className="motion-safe:animate-spin" aria-hidden /> : <Undo2 aria-hidden />} Desfazer
                    </button>
                  )}
                </div>
              </div>
            );
          }
          if (e.kind === "ask") {
            const main = mainOf(list, e.ask);
            return (
              <div key={e.id} role="group" aria-labelledby={`${id}-${e.id}`} className="flex min-w-0 gap-3 py-3">
                {onlyTells(e) ? <Badge icon={Info} tone="bg-sunken text-fg-2" /> : <Badge icon={MessageCircleQuestion} tone="bg-amber-soft text-amber-deep" />}
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p id={`${id}-${e.id}`} className="pt-1.5 text-[15px] font-semibold leading-snug text-ink">
                    {e.ask.question}
                  </p>
                  {e.ask.why && <p className="mt-1 text-[14.5px] leading-snug text-fg-2">{e.ask.why}</p>}
                  {e.ask.lines && <Lines lines={e.ask.lines} />}
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {e.ask.options.map((o, i) => {
                      const key = `${e.id}-${i}`;
                      return o.href ? (
                        <Link key={key} href={o.href} className={quietOnPage}>
                          {o.label}
                        </Link>
                      ) : (
                        <button key={key} type="button" onClick={() => pick(e.id, key, o)} aria-disabled={busy} className={cn(o === main ? cn(dark, "h-auto min-h-12 whitespace-normal py-2.5") : quietOnPage, "text-left aria-disabled:opacity-60")}>
                          {busy && at === key && <Loader2 className="motion-safe:animate-spin" aria-hidden />} {o.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          }
          return (
            <div key={e.id} className="flex min-w-0 items-center gap-3 py-3">
              <Badge icon={Info} tone="bg-sunken text-fg-2" />
              <p className="min-w-0 flex-1 text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">{e.text}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
