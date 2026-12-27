"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Layers2, ListPlus, Loader2, Plus, Undo2, X } from "lucide-react";
import { transformProducts, undoTransform } from "@/app/painel/produtos/adicionais/convert-actions";
import { NOT_ADDONS_COOKIE, changeText, convertInput, leftKey, receivers, startStep, stepIssue, twinItems, type ConvertItem, type ConvertStep } from "@/lib/addon-convert";
import type { GroupQuestion } from "@/lib/addon-import-server";
import type { SuspectSet, Suspects } from "@/lib/addon-suspects";
import { itemsText, namesText } from "@/lib/addons";
import { money } from "@/lib/format";
import { groupBySection, sectionOf } from "@/lib/menu-order";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { ItemArt } from "@/components/site/item-art";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { sureText } from "../photo/texts";
import { SURFACE } from "../surface";
import { RuleField } from "./group-sheet";
import { Box } from "./items-sheet";
import { Action, Actions, AskWindow, Window, dark, line } from "./window";

type Finished = { storeId: string; texts: string[]; undo: string[] };
/** O conjunto da vez. `sets` e `items` são os de quando abriu: a página se atualiza por baixo a cada conjunto salvo */
type Flow = { key: string; sets: SuspectSet[]; items: ConvertItem[]; at: number; screen: "pick" | "where"; steps: ConvertStep[]; converted: string[]; texts: string[]; undo: string[] };
type Answer = { into?: string; rev?: number; sure?: boolean };

/** fica no aparelho enquanto o servidor aceita desfazer (UNDO_MS): recarregar ou fechar a aba não perde o "Desfazer" */
const lastDone = createLocalStore<(Finished & { at: number }) | null>("vitraa:adicionais-prontos", null, (v) => {
  const f = v as (Finished & { at: number }) | null;
  return f && f.at > Date.now() - 86_400_000 && Array.isArray(f.texts) && Array.isArray(f.undo) ? f : null;
});
// vale na visita toda: trocar de página não traz o aviso de volta. Só muda em toque, nunca no servidor
let refused = "";

/** "Estes 12 itens parecem adicionais": o aviso, a janela que transforma e o "Desfazer". Fica sempre montado, mesmo sem aviso */
export function ConvertAddons({ storeId, suspects, items, dismissed, place }: { storeId: string; suspects: Suspects | null; items: ConvertItem[]; /** a loja já tocou em "Agora não" para estes */ dismissed: boolean; place: "produtos" | "adicionais" }) {
  const last = useLocalStore(lastDone);
  const done = last?.storeId === storeId ? last : null;
  const [no, setNo] = useState(() => refused);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [open, setOpen] = useState(false);

  const finish = (f: Finished | null) => (f ? lastDone.set({ ...f, at: Date.now() }) : lastDone.remove());
  const refuse = (key: string) => {
    refused = key;
    setNo(key);
    document.cookie = `${NOT_ADDONS_COOKIE}=${key}; path=/painel; max-age=${365 * 86_400}; samesite=lax`;
  };
  const start = () => {
    if (!suspects) return;
    // fechou no meio: continua de onde parou
    if (flow?.key !== suspects.key) setFlow({ key: suspects.key, sets: suspects.sets, items, at: 0, screen: "pick", steps: suspects.sets.map(startStep), converted: [], texts: [], undo: [] });
    setOpen(true);
  };
  /** Fechou ou acabou. `saw`: respondeu a todos, então o que ficou de fora é produto mesmo */
  const close = (f: Flow, saw: boolean) => {
    setOpen(false);
    if (f.texts.length) finish({ storeId, texts: f.texts, undo: f.undo });
    if (saw || f.texts.length) setFlow(null);
    const left = saw ? leftKey(f.sets, new Set(f.converted)) : null;
    if (left) refuse(left);
  };

  const quiet = !!suspects && (no ? no === suspects.key : dismissed);
  const names = suspects?.sets.flatMap((s) => (s.strong ? s.items.map((i) => i.name) : [])) ?? [];
  const title = suspects?.total === 1 ? `“${names[0]}” parece um adicional` : `Estes ${suspects?.total} itens parecem adicionais`;
  return (
    <>
      {done && !open && <DoneCard done={done} place={place} onChange={finish} />}
      {suspects && !quiet && !(done && !open) && (
        <section aria-label="Itens que parecem adicionais" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-5")}>
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
              <ListPlus className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 leading-snug">
              <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{title}</h2>
              <p className="mt-0.5 text-[14px] text-fg-2 [overflow-wrap:anywhere]">{suspects.total === 1 ? "Hoje ele aparece solto na loja, como se fosse vendido sozinho." : `${namesText(names)} aparecem soltos na loja, como se fossem vendidos sozinhos.`}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={start} className={cn(dark, "flex-1 sm:flex-none")}>
              Transformar em adicionais
            </button>
            <button type="button" onClick={() => refuse(suspects.key)} className="inline-flex h-12 flex-1 items-center justify-center rounded-full px-4 text-[15px] font-semibold text-fg-2 transition-colors hover:text-ink sm:flex-none">
              Agora não
            </button>
          </div>
        </section>
      )}
      {/* disse "Agora não": na página dos adicionais o caminho continua, em uma linha */}
      {suspects && quiet && place === "adicionais" && !done && (
        <button type="button" onClick={start} className={cn(SURFACE, "flex min-h-[56px] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover sm:px-5")}>
          <ListPlus className="size-[18px] shrink-0 text-fg-2" aria-hidden />
          <span className="min-w-0 flex-1 text-[14.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{title}</span>
          <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
        </button>
      )}
      {open && flow && <ConvertSheet flow={flow} onFlow={setFlow} onClose={close} />}
    </>
  );
}

/** Depois de salvar: o que aconteceu e o caminho de volta, até a pessoa fechar */
function DoneCard({ done, place, onChange }: { done: Finished; place: "produtos" | "adicionais"; onChange: (f: Finished | null) => void }) {
  const [busy, setBusy] = useState(false);
  async function undo() {
    if (busy) return;
    setBusy(true);
    let after: Finished | null = done;
    try {
      // todos juntos: dois conjuntos podem ter entrado no mesmo grupo
      const r = await undoTransform(done.undo);
      if (!r.ok) toast.error(r.message);
      else if (r.left) after = { ...done, texts: [r.message], undo: r.left };
      else {
        after = null;
        toast.success(r.message);
      }
    } catch (e) {
      reportActionFailure(e);
    }
    setBusy(false);
    onChange(after);
  }
  return (
    <section aria-label="Itens transformados" role="status" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-5")}>
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep">
          <Check className="size-5" strokeWidth={2.5} aria-hidden />
        </span>
        <div className="grid min-w-0 flex-1 gap-1 self-center">
          {done.texts.map((t, i) => (
            <p key={i} className="text-[14.5px] leading-snug text-ink [overflow-wrap:anywhere]">
              {i ? t.replace(/^Pronto: /, "") : t}
            </p>
          ))}
        </div>
        <button type="button" onClick={() => onChange(null)} disabled={busy} aria-label="Fechar aviso" className="hit relative -mr-1 grid size-9 shrink-0 place-items-center rounded-full text-fg-3 transition-colors hover:bg-hover hover:text-ink">
          <X className="size-[18px]" />
        </button>
      </div>
      {(done.undo.length > 0 || place === "produtos") && (
        <div className="flex gap-2.5">
          {place === "produtos" && (
            <Link href="/painel/produtos/adicionais" className={cn(dark, "flex-1 sm:flex-none")}>
              Ver adicionais
            </Link>
          )}
          {done.undo.length > 0 && (
            <button type="button" onClick={undo} disabled={busy} className={cn(line, "flex-1 sm:flex-none")}>
              {busy ? <Loader2 className="animate-spin" /> : <Undo2 />} Desfazer
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Um conjunto por vez, em duas telas: quais são adicionais, e em quais itens valem */
function ConvertSheet({ flow, onFlow, onClose }: { flow: Flow; onFlow: (f: Flow) => void; onClose: (f: Flow, saw: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [wrong, setWrong] = useState<{ field?: string; message: string } | null>(null);
  const [ask, setAsk] = useState<GroupQuestion | null>(null);
  const [sure, setSure] = useState<{ text: string; answer: Answer } | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const { at, sets, screen } = flow;
  const set = sets[at];
  const step = flow.steps[at];
  const n = step.picked.length;
  const takes = receivers(flow.items, sets);
  const input = convertInput(set, step, takes);
  const change = (over: Partial<ConvertStep>) => {
    setWrong(null);
    onFlow({ ...flow, steps: flow.steps.map((s, i) => (i === at ? { ...s, ...over } : s)) });
  };
  const go = (to: Flow["screen"]) => {
    setWrong(null);
    onFlow({ ...flow, screen: to });
  };
  const next = (f: Flow) => {
    setWrong(null);
    setShown(null);
    if (at + 1 < sets.length) onFlow({ ...f, at: at + 1, screen: "pick" });
    else onClose(f, true);
  };
  const fail = (w: { field?: string; message: string }) => {
    setWrong(w);
    // o problema é num dos itens marcados: volta para onde dá para desmarcar
    if (w.field?.startsWith("choice:")) onFlow({ ...flow, screen: "pick" });
    else if (w.field === "name") document.getElementById("adic-nome")?.focus();
  };

  async function send(answer: Answer = {}) {
    if (sending.current) return;
    const missing = stepIssue(input);
    if (missing) return fail(missing);
    sending.current = true;
    setBusy(true);
    setAsk(null);
    setSure(null);
    try {
      const r = await transformProducts({ ...input, ...answer });
      if (r.ok) next({ ...flow, converted: [...flow.converted, ...step.picked], texts: [...flow.texts, r.message], undo: r.undo ? [...flow.undo, r.undo] : flow.undo });
      else if (r.code === "ASK" && r.ask) setAsk(r.ask);
      else if (r.code === "CONFIRM") setSure({ text: r.message, answer });
      else if (r.code === "CHANGED") {
        toast.error(r.message);
        router.refresh();
        onClose(flow, false);
      } else fail(r);
    } catch (e) {
      reportActionFailure(e);
    }
    sending.current = false;
    setBusy(false);
  }

  const saved = flow.converted.length;
  const lead = saved ? `${saved === 1 ? "1 já virou adicional" : `${saved} já viraram adicionais`}. ` : sets.length > 1 ? `Grupo ${at + 1} de ${sets.length}. ` : "";
  const error = wrong && (
    <p id="adic-erro" role="alert" className="text-[13.5px] font-medium leading-snug text-danger-deep [overflow-wrap:anywhere]">
      {wrong.message}
    </p>
  );
  if (screen === "pick") {
    const all = n === set.items.length;
    const badAt = wrong?.field?.startsWith("choice:") ? input.choices[Number(wrong.field.slice(7))]?.productId : null;
    return (
      <Window
        key={`${at}-pick`}
        title={at ? "Estes também são adicionais?" : set.items.length === 1 ? "Este item é um adicional?" : "Estes itens são adicionais?"}
        note={`${lead}${set.strong ? "Eles saem da lista de produtos e viram escolha dentro de outro item. Desmarque o que você vende sozinho." : "Marque só o que o cliente soma a outro item."}`}
        onClose={() => onClose(flow, false)}
        footer={
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2">
            {error}
            {n ? (
              <button type="button" onClick={() => go("where")} className={dark}>
                Continuar com {itemsText(n)}
              </button>
            ) : (
              <button type="button" onClick={() => next(flow)} className={line}>
                {set.items.length === 1 ? "Não, se vende sozinho" : "Não, se vendem sozinhos"}
              </button>
            )}
          </div>
        }
      >
        <section aria-label={sectionOf(set)} className="overflow-hidden rounded-[22px] bg-card shadow-float">
          <label className="flex min-h-[52px] cursor-pointer items-center gap-3 border-b border-line bg-sunken/40 px-3.5 py-2">
            <input type="checkbox" checked={all} onChange={() => change({ picked: all ? [] : set.items.map((i) => i.id) })} aria-label={`Todos de ${sectionOf(set)}`} className="peer sr-only" />
            <Box on={all} some={n > 0} />
            <span className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-ink">{sectionOf(set)}</span>
            <span className="shrink-0 text-[13px] tabular-nums text-fg-2">{n ? `${n} de ${set.items.length}` : "Marcar todos"}</span>
          </label>
          <ul className="divide-y divide-line">
            {set.items.map((i) => {
              const on = step.picked.includes(i.id);
              return (
                <li key={i.id}>
                  <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-3.5 py-2", badAt === i.id && "bg-coral-soft")}>
                    <input type="checkbox" checked={on} onChange={() => change({ picked: on ? step.picked.filter((x) => x !== i.id) : [...step.picked, i.id] })} className="peer sr-only" />
                    <Box on={on} />
                    <span className={cn("min-w-0 flex-1 text-[15px] font-medium leading-tight [overflow-wrap:anywhere]", on ? "text-ink" : "text-fg-2")}>{i.name}</span>
                    <span className="shrink-0 text-[14px] tabular-nums text-fg-2">{i.price ? `${on ? "+ " : ""}${money(i.price)}` : "grátis"}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      </Window>
    );
  }

  const chosen = new Set(input.targets);
  const mark = (list: ConvertItem[], on: boolean) => {
    const ids = new Set(list.map((p) => p.id));
    change({ targets: on ? [...new Set([...step.targets, ...ids])] : step.targets.filter((id) => !ids.has(id)) });
  };
  const twins = ask ? twinItems(takes, input.targets, step.name) : [];
  return (
    <>
      <Window
        key={`${at}-where`}
        title={n === 1 ? "Em quais itens ele vale?" : "Em quais itens eles valem?"}
        note={`${lead}O cliente vai poder somar ${n === 1 ? "este adicional" : `estes ${n} adicionais`} aos itens marcados.`}
        onClose={() => go("pick")}
        busy={busy}
        footer={
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2">
            {error}
            <div className="flex gap-2">
              <button type="button" onClick={() => go("pick")} disabled={busy} aria-label="Voltar" className={cn(line, "w-12 shrink-0 px-0!")}>
                <ArrowLeft />
              </button>
              <button type="button" onClick={() => void send()} disabled={busy} className={cn(dark, "min-w-0 flex-1")}>
                {busy && <Loader2 className="animate-spin" />} {busy ? "Transformando…" : `Transformar ${itemsText(n)}`}
              </button>
            </div>
          </div>
        }
      >
        <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float" aria-label="Itens da loja, por seção">
          {groupBySection(takes).map((s, i) => {
            const free = s.items.filter((p) => !p.full);
            const on = free.filter((p) => chosen.has(p.id)).length;
            const all = free.length > 0 && on === free.length;
            const opened = shown === s.section;
            return (
              <li key={s.section}>
                <div className="flex items-center">
                  <label className="flex min-h-[54px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-3.5">
                    <input type="checkbox" checked={all} disabled={!free.length} onChange={() => mark(free, !all)} className="peer sr-only" />
                    <Box on={all} some={on > 0} off={!free.length} />
                    <span className="min-w-0 flex-1 text-[15.5px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{s.section}</span>
                    <span className="shrink-0 text-[13px] tabular-nums text-fg-2">{on ? `${on} de ${s.items.length}` : itemsText(s.items.length)}</span>
                  </label>
                  <button type="button" aria-expanded={opened} aria-controls={`adic-secao-${i}`} aria-label={`Ver os itens de ${s.section}`} onClick={() => setShown(opened ? null : s.section)} className="grid size-12 shrink-0 place-items-center text-fg-2">
                    <ChevronDown className={cn("size-[18px] transition-transform", opened && "rotate-180")} />
                  </button>
                </div>
                {opened && (
                  <ul id={`adic-secao-${i}`} className="border-t border-line bg-sunken/40 py-1">
                    {s.items.map((p) => (
                      <li key={p.id}>
                        <label className={cn("flex min-h-[52px] items-center gap-3 py-1.5 pl-6 pr-3.5", p.full ? "cursor-not-allowed" : "cursor-pointer")}>
                          <input type="checkbox" checked={chosen.has(p.id)} disabled={p.full} onChange={(e) => mark([p], e.target.checked)} className="peer sr-only" />
                          <Box on={chosen.has(p.id)} off={p.full} />
                          <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} dim={!p.available || p.full} rounded="rounded-[9px]" className="size-9 shrink-0" />
                          <span className="min-w-0 flex-1 leading-tight">
                            <span className={cn("line-clamp-2 text-[14.5px] font-medium", p.full ? "text-fg-2" : "text-ink")}>{p.name}</span>
                            {p.full && <span className="text-[12.5px] text-fg-2">Já tem 8 grupos, o máximo por item</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <div className="grid gap-2">
          <label htmlFor="adic-nome" className="text-[14px] font-semibold text-ink">
            Nome que o cliente vê
          </label>
          <Input id="adic-nome" value={step.name} onChange={(e) => change({ name: e.target.value })} placeholder="Ex.: Adicionais" maxLength={40} autoComplete="off" aria-invalid={wrong?.field === "name" ? true : undefined} aria-describedby={wrong?.field === "name" ? "adic-erro" : undefined} className="h-12! text-[16px]!" />
        </div>
        <RuleField min={step.min} max={step.max} total={n} onChange={change} />
      </Window>
      {ask && (
        <Window title={`Você já tem “${ask.name}”`} note={ask.items ? `Ele vale em ${itemsText(ask.items)}. O que fazer?` : "Nenhum item usa ele hoje. O que fazer?"} onClose={() => setAsk(null)}>
          <Actions>
            <Action icon={<Layers2 />} label="Juntar tudo nele" hint={changeText(ask.change, ask.items)} onClick={() => void send({ into: ask.id, rev: ask.rev })} />
            <Action
              icon={<Plus />}
              label="Criar outro grupo"
              hint={twins.length ? "Você dá outro nome, para o cliente não ver dois iguais" : "Separado, só nos itens que você marcou"}
              onClick={() => {
                if (!twins.length) return void send({ into: "new" });
                setAsk(null);
                // a janela da pergunta devolve o foco ao fechar: o nome pega depois
                setTimeout(() => fail({ field: "name", message: "Dê outro nome a este grupo." }), 60);
              }}
            />
          </Actions>
        </Window>
      )}
      {sure && <AskWindow text={sure.text} yes="Transformar assim mesmo" {...sureText(sure.text)} onAnswer={(yes) => (yes ? void send({ ...sure.answer, sure: true }) : setSure(null))} />}
    </>
  );
}
