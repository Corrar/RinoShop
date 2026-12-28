"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Check, ChevronRight, ImageUp, Loader2, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_PHRASE, prepareArt, readDeal, type DealReading } from "@/lib/deal-read/client";
import { uploadPlan } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";
import type { DealQuestion } from "./deal-values";
import { SURFACE } from "./surface";

export type Reading = Exclude<DealReading, { nothing: true }>;

const OFFLINE = "Sem internet. Confira sua conexão e tente de novo.";
const FAIL = "Não consegui abrir essa imagem. Tente outra.";
const CARD = cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-6");
const quiet = "inline-flex h-11 items-center gap-1.5 rounded-full bg-sunken px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-raised [&_svg]:size-4";

/** O que está sendo lido, para tentar de novo sem escolher outra vez */
type Asked = { file?: File; /** a imagem já estava na promoção: lê, mas não troca */ kept?: boolean; text: string };

/** Lê a imagem que já está na promoção, sem a loja escolher de novo */
export type DealReadHandle = { readArt: (url: string) => void };

/**
 * O caminho principal da promoção nova: a loja manda a arte ou escreve uma frase, e os campos vêm preenchidos.
 * Só devolve a leitura; quem preenche é o formulário, e nada é salvo aqui.
 */
export function DealReadBox({ handle, example, menu, onArt, onRead, onBusy }: { handle?: Ref<DealReadHandle>; example: string; /** "cardápio" ou "catálogo" */ menu: string; /** a arte escolhida já vira a arte da promoção */ onArt: (file: File) => void; /** `sent`: leu a arte que acabou de ser enviada aqui */ onRead: (r: Reading, sent: boolean) => void; onBusy: (reading: boolean) => void }) {
  const [text, setText] = useState("");
  const [thumb, setThumb] = useState<string | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [reading, setBusy] = useState(false);
  const setReading = (on: boolean) => {
    setBusy(on);
    onBusy(on);
  };
  const [problem, setProblem] = useState<{ text: string; again: boolean } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const run = useRef<AbortController | null>(null);
  // saiu da tela no meio: para a leitura (e o gasto) no servidor
  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => () => void (thumb?.startsWith("blob:") && URL.revokeObjectURL(thumb)), [thumb]);

  async function read(ask: Asked) {
    run.current?.abort();
    const ctl = new AbortController();
    run.current = ctl;
    setAsked(ask);
    setProblem(null);
    if (navigator.onLine === false) return setProblem({ text: OFFLINE, again: true });
    setReading(true);
    let image: string | undefined;
    let r: DealReading | { error: string };
    try {
      if (ask.file) image = await prepareArt(ask.file);
      r = ctl.signal.aborted ? { error: "" } : await readDeal({ image, text: ask.text }, ctl.signal);
    } catch (e) {
      // sem a imagem pronta, repetir daria o mesmo erro
      if (run.current === ctl) setProblem({ text: e instanceof Error && e.message ? e.message : FAIL, again: false });
      r = { error: "" };
    }
    // cancelada, ou outra leitura passou na frente
    if (run.current !== ctl) return;
    run.current = null;
    setReading(false);
    if ("error" in r) return r.error ? setProblem({ text: r.error, again: true }) : undefined;
    if ("nothing" in r) return setProblem({ text: r.message, again: false });
    onRead(r, Boolean(ask.file) && !ask.kept);
  }

  function take(file: File | undefined) {
    if (pick.current) pick.current.value = "";
    if (!file) return;
    const plan = uploadPlan(file, false);
    if (plan.kind === "error") return setProblem({ text: plan.message, again: false });
    setThumb(URL.createObjectURL(file));
    onArt(file);
    void read({ file, text: text.trim() });
  }
  useImperativeHandle(handle, () => ({
    readArt: async (url) => {
      const blob = await fetch(url).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
      if (!blob) return setProblem({ text: navigator.onLine === false ? OFFLINE : FAIL, again: false });
      setThumb(url);
      void read({ file: new File([blob], "arte", { type: blob.type }), kept: true, text: text.trim() });
    },
  }));
  const send = () => (text.trim() ? void read({ text: text.trim() }) : field.current?.focus());
  const cancel = () => {
    run.current?.abort();
    run.current = null;
    setReading(false);
  };

  if (reading && asked)
    return (
      <section aria-label="Leitura da promoção" className={cn(CARD, "animate-fade-up")}>
        <div className="flex min-w-0 items-center gap-4">
          {asked.file && thumb ? (
            <span className="relative grid h-[104px] w-[84px] shrink-0 place-items-center overflow-hidden rounded-[16px] bg-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element -- prévia local, ainda não enviada */}
              <img src={thumb} alt="" className="size-full animate-pulse object-contain motion-reduce:animate-none" />
            </span>
          ) : null}
          <div role="status" className="min-w-0 flex-1">
            <p className="flex items-center gap-2.5 text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">
              <Loader2 className="size-5 shrink-0 animate-spin text-coral" aria-hidden />
              {asked.file ? "Lendo a arte" : "Lendo a frase"}
            </p>
            {!asked.file && <p className="mt-2 line-clamp-3 text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">“{asked.text}”</p>}
            <p className="mt-1.5 text-pretty text-[14px] leading-snug text-fg-2">Procurando os itens no seu {menu}. Leva alguns segundos.</p>
          </div>
        </div>
        <button type="button" onClick={cancel} className={cn(quiet, "justify-self-start")}>
          Cancelar
        </button>
      </section>
    );

  return (
    <section
      aria-labelledby="ler-promocao"
      className={CARD}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        take(e.dataTransfer.files?.[0]);
      }}
    >
      <div>
        <h2 id="ler-promocao" className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-ink">
          Envie a arte ou escreva a promoção
        </h2>
        <p className="mt-1 text-[14px] leading-snug text-fg-2">Os campos se preenchem sozinhos. Você só confere.</p>
      </div>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[16px] bg-amber-soft py-2.5 pl-3.5 pr-2.5 text-[14px] leading-snug text-amber-deep">
          <p className="min-w-[180px] flex-1 [overflow-wrap:anywhere]">{problem.text}</p>
          {problem.again && asked && (
            <button type="button" onClick={() => void read(asked)} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-card px-4 text-[14px] font-semibold text-ink">
              <RotateCcw className="size-4" aria-hidden /> Tentar de novo
            </button>
          )}
        </div>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <button
          type="button"
          onClick={() => pick.current?.click()}
          className="flex min-h-[84px] items-center gap-3.5 rounded-[20px] bg-ink px-4 py-3.5 text-left text-on-ink transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[.985] md:flex-col md:items-start md:justify-between"
        >
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-on-ink/15">
            <ImageUp className="size-[22px]" aria-hidden />
          </span>
          <span className="grid gap-0.5">
            <b className="text-[17px] font-semibold leading-tight">Enviar a arte</b>
            <span className="text-[14px] leading-snug opacity-75">Foto ou print. Já fica na promoção.</span>
          </span>
        </button>
        <div className="flex flex-col rounded-[20px] border border-line-2 bg-card transition-[border-color,box-shadow] focus-within:border-ink focus-within:ring-4 focus-within:ring-ink/[.06]">
          <textarea
            ref={field}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter lê; para pular linha, Shift+Enter
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              send();
            }}
            maxLength={MAX_PHRASE}
            rows={2}
            enterKeyHint="go"
            aria-label="Escreva a promoção"
            placeholder={example}
            className="block w-full flex-1 resize-none bg-transparent px-4 pt-3.5 text-[16px] leading-snug text-ink outline-none placeholder:text-fg-3"
          />
          <div className="flex justify-end p-2">
            <Button type="button" variant={text.trim() ? "ink" : "secondary"} onClick={send} disabled={!text.trim()} className="h-11! font-semibold!">
              Preencher
            </Button>
          </div>
        </div>
      </div>
      <input ref={pick} data-pick="arte" type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => take(e.target.files?.[0])} />
    </section>
  );
}

/** Depois da leitura (ou da sugestão): o que foi entendido, o que falta responder e o caminho de volta */
export function DealFilled({ title, found, asks, missing, changed, onGo, onUndo, undo, onMore }: { title: string; found: string[]; asks: DealQuestion[]; /** quantas perguntas são de campo ainda sem resposta; as outras só pedem uma olhada */ missing: number; /** a leitura trocou algo que a pessoa já tinha preenchido */ changed: boolean; onGo: (field: DealQuestion["field"]) => void; onUndo: () => void; undo: string; onMore?: () => void }) {
  return (
    <section aria-label="Resumo do que foi preenchido" className={cn(CARD, "animate-fade-up")}>
      <div role="status" className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
          <Check className="size-5" strokeWidth={2.6} />
        </span>
        <div className="min-w-0">
          <p className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink">{title}</p>
          <p className="mt-0.5 text-[14px] leading-snug text-fg-2">{missing ? `${missing > 1 ? `Faltam ${missing} respostas` : "Falta 1 resposta"}. Depois é só salvar.` : asks.length ? "Veja o aviso, confira e salve." : "Confira e salve."}</p>
        </div>
      </div>
      {found.length > 0 && (
        <ul aria-label="O que entendi" className="flex flex-wrap gap-1.5">
          {found.map((f) => (
            <li key={f} className="max-w-full rounded-full bg-sunken px-3 py-1.5 text-[14px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">
              {f}
            </li>
          ))}
        </ul>
      )}
      {asks.length > 0 && (
        <ul aria-label="Perguntas" className="grid grid-cols-[minmax(0,1fr)] divide-y divide-amber-deep/15 overflow-hidden rounded-[18px] bg-amber-soft">
          {asks.map((a) => (
            <li key={a.field}>
              <button type="button" onClick={() => onGo(a.field)} className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left text-[14.5px] font-medium leading-snug text-amber-deep">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{a.text}</span>
                <ChevronRight className="size-[18px] shrink-0" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {changed && <p className="text-[13.5px] leading-snug text-fg-2">Troquei campos que você já tinha preenchido. Se não era isso, toque em {undo}.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onUndo} className={quiet}>
          <Undo2 aria-hidden /> {undo}
        </button>
        {onMore && (
          <button type="button" onClick={onMore} className={cn(quiet, "bg-transparent!")}>
            Ler outra
          </button>
        )}
      </div>
    </section>
  );
}
