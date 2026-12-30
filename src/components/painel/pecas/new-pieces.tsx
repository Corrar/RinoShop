"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ImagePlus, Images, Loader2 } from "lucide-react";
import { publishPieces } from "@/app/painel/produtos/pecas/actions";
import { MAX_PIECES } from "@/app/painel/produtos/pecas/input";
import { dark, line } from "@/components/painel/addons/window";
import { Card } from "@/components/ui/card";
import { DraftNotice } from "@/components/ui/draft-notice";
import { FormMessage } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { CommonCard } from "./common-card";
import { Done } from "./done";
import { photoFlow, type PhotoState } from "./flow";
import { PieceRow } from "./piece-row";
import { PieceSheet } from "./piece-sheet";
import { forgetPieces, keepPieces, openPieces, type Opened } from "./saved";
import { barOf, blankCommon, blockedText, editPiece, issueOf, newPiece, partly, sectionChoices, toInput, type Common, type Piece } from "./work";

type Props = {
  storeSlug: string;
  categorySlug: string;
  /** seções que a loja já tem, na ordem dela */
  sections: string[];
  /** página da loja; null = fora do ar */
  href: string | null;
  status: string;
  /** quantas peças ainda cabem no plano (null = sem limite) e o texto de quando não cabe mais */
  room: number | null;
  full: string;
  /** null no app da Play Store */
  planHref: string | null;
};
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif";
const LEAVE = "As fotos ainda estão subindo. Se sair agora, as que faltam não entram. Sair desta tela?";
const UNSURE = "Não consegui confirmar. Toque em Publicar de novo: nenhuma peça repete.";
const NO_PHOTO: PhotoState = {};
const never = () => () => {};

/** Várias fotos viram várias peças. O rascunho mora no aparelho, então a lista só monta no navegador */
export function NewPieces(props: Props) {
  const onDevice = useSyncExternalStore(never, () => true, () => false);
  return <Screen key={onDevice ? "aparelho" : "servidor"} {...props} onDevice={onDevice} />;
}

function Screen({ storeSlug, categorySlug, sections, href, status, room, full, planHref, onDevice }: Props & { onDevice: boolean }) {
  const [opened, setOpened] = useState<Opened | null>(() => (onDevice ? openPieces(storeSlug) : null));
  const [common, setCommon] = useState<Common>(() => opened?.common ?? blankCommon());
  const [pieces, setPieces] = useState<Piece[]>(() => opened?.pieces ?? []);
  const [photos, setPhotos] = useState<Record<string, PhotoState>>({});
  const [open, setOpen] = useState<{ key: string; guided: boolean } | null>(null);
  const [done, setDone] = useState(0);
  const [note, setNote] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const onePhoto = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const change = (key: string, fn: (p: Piece) => Piece) => setPieces((list) => list.map((p) => (p.key === key ? fn(p) : p)));
  const [flow] = useState(() =>
    photoFlow({
      photo: (key, patch) => setPhotos((all) => ({ ...all, [key]: { ...all[key], ...patch } })),
      uploaded: (key, url) => change(key, (p) => ({ ...p, url })),
      named: (names) => setPieces((list) => list.map((p) => (names.has(p.key) ? { ...p, ai: names.get(p.key) } : p))),
    }),
  );

  useEffect(() => () => flow.stop(), [flow]);
  useEffect(() => {
    // a primeira pintura, igual à do servidor, ainda não leu o que está guardado
    if (onDevice) keepPieces(storeSlug, common, pieces);
  }, [onDevice, storeSlug, common, pieces]);

  // no ônibus ou no provador sem sinal: as que caíram sobem sozinhas quando a internet volta
  useEffect(() => {
    const back = () => flow.resume();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [flow]);

  const busy = new Set(pieces.filter((p) => photos[p.key]?.busy).map((p) => p.key));
  useUnsavedGuard(busy.size > 0, { message: LEAVE });
  const bar = barOf(pieces, common, busy);
  const choices = sectionChoices(sections, categorySlug);
  const some = partly(pieces, common);

  function pick(files: FileList | null) {
    const list = [...(files ?? [])];
    if (!list.length) return;
    const take = list.slice(0, MAX_PIECES - pieces.length);
    if (take.length < list.length) toast(`São até ${MAX_PIECES} peças por vez. Publique estas e depois ponha mais.`, "info");
    const fresh = take.map((file) => ({ file, piece: newPiece() }));
    setNote(null);
    setDone(0);
    setOpened(null);
    setPieces((now) => [...now, ...fresh.map((f) => f.piece)]);
    for (const f of fresh) flow.add(f.piece.key, f.file);
  }
  function retry(key: string) {
    if (flow.retry(key)) return;
    target.current = key;
    onePhoto.current?.click();
  }
  function discard() {
    const was = { common, pieces };
    for (const p of pieces) flow.drop(p.key);
    forgetPieces(storeSlug);
    setOpened(null);
    setCommon(blankCommon());
    setPieces([]);
    toast.success("Peças descartadas.", { label: "Desfazer", run: () => (setCommon(was.common), setPieces((now) => (now.length ? now : was.pieces))) });
  }
  function remove(key: string) {
    flow.drop(key);
    setOpen(null);
    setPieces((list) => list.filter((p) => p.key !== key));
  }
  function goToMissing() {
    const m = bar.missing;
    if (!m) return;
    // as que o aparelho ainda tem sobem todas num toque só
    if (m.field === "photo" && pieces.filter((p) => !p.url && !busy.has(p.key) && flow.retry(p.key)).length) return;
    if (m.key && m.field !== "photo") return setOpen({ key: m.key, guided: true });
    const el = m.key ? document.querySelector(`[data-piece="${m.key}"]`) : document.getElementById("igual-para-todas");
    el?.scrollIntoView({ block: m.key ? "center" : "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  async function publish() {
    // dois toques seguidos chegam antes de o botão desligar
    if (sending.current) return;
    const ready = pieces.filter((p) => !issueOf(p, common));
    if (!ready.length) return;
    sending.current = true;
    setPending(true);
    setNote(null);
    try {
      const r = await publishPieces(ready.map((p) => toInput(p, common)));
      const saved = new Set(r.saved);
      setPieces((list) => list.filter((p) => !saved.has(p.key)));
      setDone((n) => n + saved.size);
      if (saved.size) setOpened(null);
      if (r.check) toast(r.check, "info");
      const problem = r.message ?? r.refused?.[0]?.message;
      if (problem) setNote({ ok: false, message: problem });
      else if (saved.size < pieces.length) setNote({ ok: true, message: `${saved.size === 1 ? "1 peça publicada" : `${saved.size} peças publicadas`}. ${pieces.length - saved.size === 1 ? "Falta completar 1." : `Falta completar ${pieces.length - saved.size}.`}` });
      if (saved.size) window.scrollTo({ top: 0 });
    } catch (e) {
      if (!reloadIfNewVersion(e)) setNote({ ok: false, message: UNSURE });
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  const input = (
    <>
      <input ref={picker} data-pick="pecas" type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
      <input
        ref={onePhoto}
        data-pick="uma"
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && target.current) flow.add(target.current, file);
          e.target.value = "";
        }}
      />
    </>
  );

  if (!pieces.length) {
    if (done > 0) return <Done count={done} href={href} onMore={() => setDone(0)} />;
    if (room === 0)
      return (
        <Card className="mx-auto grid w-full max-w-xl justify-items-start gap-4 p-5">
          <p className="text-[15.5px] leading-snug text-ink">{full}</p>
          <Link href={planHref ?? "/painel/produtos"} className={dark}>
            {planHref ? "Ver planos" : "Ver peças"}
          </Link>
        </Card>
      );
    return (
      <Card className="mx-auto w-full max-w-xl p-3">
        {input}
        <button
          type="button"
          onClick={() => picker.current?.click()}
          className="grid w-full justify-items-center gap-1.5 rounded-[16px] border-[1.5px] border-dashed border-line-2 px-4 py-14 text-center transition-colors hover:border-ink"
        >
          <span className="mb-3 grid size-14 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
            <Images className="size-6" />
          </span>
          <span className={dark}>Escolher fotos</span>
          <span className="mt-2 max-w-[280px] text-balance text-[14px] leading-snug text-fg-2">
            {status === "PENDING" ? "Cada foto vira uma peça. Com a loja em análise, dá para enviar até 8 fotos." : `Cada foto vira uma peça. Até ${MAX_PIECES} por vez.`}
          </span>
        </button>
      </Card>
    );
  }

  const current = open && pieces.find((p) => p.key === open.key);
  const over = room != null && bar.ready > room;
  const problem = note && !note.ok ? note.message : (blockedText(pieces, photos) ?? (over ? `No seu plano ${room === 1 ? "cabe mais 1 peça" : `cabem mais ${room} peças`}. As outras ficam aqui.` : null));
  // o problema aparece junto do botão: a lista pode estar rolada até o fim
  const buttons = (
    <>
      {problem && (
        <p role="alert" className="w-full px-2.5 py-1 text-[14px] leading-snug text-danger-deep">
          {problem}
        </p>
      )}
      {bar.missing && (
        <button type="button" onClick={goToMissing} disabled={pending} className={cn(bar.ready ? line : dark, "min-w-0 flex-1 px-3!")}>
          {bar.missing.text}
        </button>
      )}
      {(bar.ready > 0 || !bar.missing) && (
        <button type="button" onClick={publish} disabled={pending || !bar.ready} className={cn(dark, "min-w-0 flex-1 px-3!")}>
          {pending || !bar.ready ? <Loader2 className="animate-spin" /> : null}
          {pending ? "Publicando" : bar.ready ? bar.publish : "Enviando fotos"}
        </button>
      )}
    </>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
      {input}
      <aside className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
        <CommonCard common={common} sections={choices} categorySlug={categorySlug} onChange={(patch) => setCommon((c) => ({ ...c, ...patch }))} />
        <div className="hidden flex-wrap gap-2 lg:flex">{buttons}</div>
      </aside>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:col-start-1 lg:row-start-1">
        <DraftNotice
          show={Boolean(opened?.lost)}
          title="Suas peças ainda estão aqui"
          label={opened?.lost === 1 ? "1 foto não tinha subido." : `${opened?.lost} fotos não tinham subido.`}
          onDiscard={discard}
        />
        {note?.ok && <FormMessage state={note} />}
        <div className="flex min-h-11 items-center justify-between gap-3 pl-1">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="shrink-0 text-[17px] font-bold tracking-[-0.01em] text-ink">{pieces.length === 1 ? "1 peça" : `${pieces.length} peças`}</h2>
            {busy.size > 0 ? (
              <span role="status" className="truncate text-[13.5px] text-fg-2">
                {busy.size === 1 ? "1 foto subindo" : `${busy.size} fotos subindo`}
              </span>
            ) : (
              opened != null &&
              !opened.lost && (
                <button type="button" onClick={discard} disabled={pending} className="hit relative px-1 text-[13.5px] text-fg-2 hover:text-ink">
                  Descartar
                </button>
              )
            )}
          </div>
          {pieces.length < MAX_PIECES && (
            <button type="button" onClick={() => picker.current?.click()} disabled={pending} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3 text-[14.5px] font-semibold text-ink hover:bg-hover">
              <ImagePlus className="size-[18px]" /> Mais fotos
            </button>
          )}
        </div>
        <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">
          {pieces.map((p) => (
            <PieceRow key={p.key} piece={p} common={common} photo={photos[p.key] ?? NO_PHOTO} partly={some} disabled={pending} onOpen={() => setOpen({ key: p.key, guided: false })} onRetry={() => retry(p.key)} />
          ))}
        </ul>
      </div>
      <div data-save-bar="so" className="sticky bottom-[max(12px,env(safe-area-inset-bottom))] z-20 flex flex-wrap gap-2 rounded-[28px] bg-card p-2.5 shadow-pop lg:hidden">
        {buttons}
      </div>
      {open && current && (
        <PieceSheet
          piece={current}
          list={pieces}
          common={common}
          photo={photos[current.key] ?? NO_PHOTO}
          sections={choices}
          categorySlug={categorySlug}
          guided={open.guided}
          onChange={(p) => change(p.key, () => p)}
          onRemove={() => remove(current.key)}
          onClose={() => {
            // campo que ficou vazio volta a seguir "Igual para todas"
            change(current.key, (p) => editPiece(p, {}));
            setOpen(null);
          }}
          onNext={(key) => {
            change(current.key, (p) => editPiece(p, {}));
            setOpen({ key, guided: true });
          }}
        />
      )}
    </div>
  );
}
