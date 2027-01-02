"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Check, Loader2 } from "lucide-react";
import { linkThumbs, saveLinkWork, type WorkResult } from "@/app/painel/trabalhos/link/actions";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { openLink } from "@/lib/link-read/client";
import type { LinkPhoto } from "@/lib/link-read/types";
import { PORTFOLIO_MAX_PHOTOS } from "@/lib/portfolio";
import { failureMessage } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { line } from "../addons/window";
import { PHOTOS_PER_TURN, THUMBS_PER_PAGE, THUMBS_PER_TURN } from "./limits";
import { LinkBox, emptyLink } from "./link-box";

const NONE = "Não achei fotos nessa página.";

/** Trabalhos realizados pelo link: abre a página, a pessoa marca as fotos de cada trabalho, dá um nome e salva */
export function LinkWorks({ room, health }: { /** quantos trabalhos ainda cabem na loja */ room: number; health: boolean }) {
  const [draft, setDraft] = useState(emptyLink);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [photos, setPhotos] = useState<LinkPhoto[] | null>(null);
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);

  const open = async (url: string) => {
    const ctrl = new AbortController();
    call.current = ctrl;
    setTrouble(null);
    setOpening(true);
    const page = await openLink(url, ctrl.signal);
    if (call.current !== ctrl) return;
    setOpening(false);
    if (ctrl.signal.aborted) return;
    if ("error" in page) return setTrouble(page.code === "EMPTY" ? NONE : onlyWhat(page.error));
    if (!page.photos.length) return setTrouble(NONE);
    setPhotos(page.photos);
  };

  if (photos)
    return (
      <PickPhotos
        photos={photos}
        room={room}
        health={health}
        onEmpty={() => {
          setPhotos(null);
          setTrouble(NONE);
        }}
      />
    );
  if (opening)
    return (
      <div className="grid max-w-xl justify-items-start gap-5 rounded-[24px] bg-card px-5 py-8 shadow-float">
        <p role="status" className="flex items-center gap-3.5 text-[17px] font-semibold text-ink">
          <span className="grid size-9 place-items-center rounded-full bg-ink text-on-ink">
            <Loader2 className="size-5 animate-spin" aria-hidden />
          </span>
          Abrindo a página
        </p>
        <button type="button" onClick={() => call.current?.abort()} className="inline-flex h-11 items-center rounded-full border-[1.5px] border-line-2 px-5 text-[14.5px] font-semibold text-ink transition-colors hover:border-ink">
          Cancelar
        </button>
      </div>
    );
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      {trouble && (
        <section role="alert" className="grid gap-3.5 rounded-[24px] bg-card p-5 shadow-float">
          <p className="text-[16px] font-semibold leading-snug text-ink">{trouble}</p>
          <Link href="/painel/trabalhos/novo" className={line}>
            <Camera /> Enviar as fotos do celular
          </Link>
        </section>
      )}
      <Card>
        <CardBody>
          <LinkBox title="Link do seu site ou galeria" example="www.minhaloja.com.br/trabalhos" confirm="Estas fotos são minhas" action={trouble ? "Tentar de novo" : "Ver as fotos"} draft={draft} onDraft={setDraft} onGo={open} />
        </CardBody>
      </Card>
    </div>
  );
}

/** O motivo sem o "mande prints ou cole o texto", que é conselho de quem traz itens */
const onlyWhat = (error: string) => `${error.split(/[.!](?:\s|$)/)[0]}.`;

function PickPhotos({ photos, room, health, onEmpty }: { photos: LinkPhoto[]; room: number; health: boolean; onEmpty: () => void }) {
  // o de quando a tela abriu: cada trabalho salvo atualiza a página por baixo
  const [limit] = useState(room);
  const [shown, setShown] = useState(THUMBS_PER_PAGE);
  /** n -> miniatura; null = não abriu ou é pequena demais */
  const [thumbs, setThumbs] = useState<Record<number, string | null>>({});
  const [marked, setMarked] = useState<number[]>([]);
  const [used, setUsed] = useState<ReadonlySet<number>>(new Set());
  const [title, setTitle] = useState("");
  const [works, setWorks] = useState(0);
  const [saving, setSaving] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const slots = photos.slice(0, shown).filter((p) => thumbs[p.n] !== null);
  const next = photos.slice(0, shown).filter((p) => !(p.n in thumbs)).slice(0, THUMBS_PER_TURN);
  const turn = next.map((p) => p.n).join(",");
  useEffect(() => {
    if (!turn) return;
    let gone = false;
    const ask = photos.filter((p) => turn.split(",").includes(String(p.n)));
    void linkThumbs(ask.map((p) => p.url))
      .catch((e) => ({ ok: false as const, message: failureMessage(e) }))
      .then((r) => {
        if (gone) return;
        if (!r.ok) setNote(r.message);
        // com erro, as que faltam somem em vez de ficar carregando para sempre
        setThumbs((t) => ({ ...t, ...Object.fromEntries(r.ok ? ask.map((p, i) => [p.n, r.list[i] ?? null]) : photos.filter((p) => !(p.n in t)).map((p) => [p.n, null])) }));
      });
    return () => void (gone = true);
  }, [turn, photos]);
  const empty = !turn && shown >= photos.length && !slots.length && !works;
  useEffect(() => {
    if (empty && !note) onEmpty();
  }, [empty, note, onEmpty]);

  const full = works >= limit;
  const toggle = (p: LinkPhoto) => {
    setNote(null);
    if (marked.includes(p.n)) return setMarked(marked.filter((n) => n !== p.n));
    if (marked.length >= PORTFOLIO_MAX_PHOTOS) return setNote(`Até ${PORTFOLIO_MAX_PHOTOS} fotos por trabalho.`);
    setMarked([...marked, p.n]);
    if (!marked.length && !title.trim()) setTitle(p.label.trim().slice(0, 60));
  };
  // a resposta se perdeu e a pessoa salvou de novo, sem mudar nada: é o mesmo trabalho
  const attempt = useRef({ of: "", key: "" });
  const save = async () => {
    if (!title.trim()) return setNote("Dê um nome ao trabalho.");
    setNote(null);
    const of = JSON.stringify([title, marked]);
    if (attempt.current.of !== of) attempt.current = { of, key: crypto.randomUUID() };
    const { key } = attempt.current;
    let id: string | null = null;
    let got = 0;
    let sent = 0;
    let wrong: string | null = null;
    for (let at = 0; at < marked.length; at += PHOTOS_PER_TURN) {
      setSaving(at);
      const urls = marked.slice(at, at + PHOTOS_PER_TURN).flatMap((n) => photos.find((p) => p.n === n)?.url ?? []);
      const r: WorkResult = await saveLinkWork({ id, key, title, urls }).catch((e) => ({ ok: false as const, message: failureMessage(e) }));
      if (!r.ok) {
        wrong = r.message;
        break;
      }
      id = r.id;
      got += r.photos;
      sent = at + urls.length;
    }
    setSaving(null);
    if (id) attempt.current = { of: "", key: "" };
    if (!id) return setNote(wrong ?? "Essas fotos não abriram. Marque outras.");
    // parou no meio: as que nem foram pedidas continuam livres para outro trabalho
    setUsed(new Set([...used, ...marked.slice(0, sent)]));
    setNote(wrong ?? (got < marked.length ? `O trabalho entrou com ${got} de ${marked.length} fotos.` : null));
    setMarked([]);
    setTitle("");
    setWorks(works + 1);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="px-1">
        <h2 className="text-[20px] font-bold tracking-[-0.02em] text-ink">{works ? "Marque as fotos do próximo" : "Marque as fotos de um trabalho"}</h2>
        {health && <p className="mt-0.5 text-[14px] text-fg-2">Só do espaço e da equipe, sem pacientes.</p>}
      </div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {slots.map((p, i) => {
          const src = thumbs[p.n];
          const at = marked.indexOf(p.n);
          const done = used.has(p.n);
          return (
            <li key={p.n}>
              <button
                type="button"
                aria-pressed={done ? undefined : at >= 0}
                aria-label={`${p.label || `Foto ${i + 1}`}${done ? ", já salva" : ""}`}
                disabled={!src || done || saving != null || full}
                onClick={() => toggle(p)}
                className={cn("relative block aspect-square w-full overflow-hidden rounded-[16px] bg-sunken outline-offset-2", at >= 0 && "ring-[3px] ring-ink", !src && "animate-pulse motion-reduce:animate-none")}
              >
                {src && (
                  // eslint-disable-next-line @next/next/no-img-element -- miniatura pronta (data URL)
                  <img src={src} alt="" className={cn("size-full object-cover", done && "opacity-35")} />
                )}
                {src && (
                  <span className={cn("absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full border-[1.5px] text-[13px] font-bold tabular-nums", done ? "border-mint bg-mint text-white" : at >= 0 ? "border-ink bg-ink text-on-ink" : "border-white bg-black/30")}>
                    {done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : at >= 0 ? at + 1 : null}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {shown < photos.length && !turn && (
        <button type="button" onClick={() => setShown(shown + THUMBS_PER_PAGE)} className={cn(line, "justify-self-center")}>
          Ver mais fotos
        </button>
      )}
      {(marked.length > 0 || works > 0 || note) && (
        <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[24px] bg-card p-2.5 shadow-pop lg:bottom-4 lg:max-w-xl">
          {note && (
            <p role="alert" className="px-2 pt-1 text-[13.5px] font-medium text-ink">
              {note}
            </p>
          )}
          {marked.length > 0 ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
              className="grid gap-2"
            >
              <Input aria-label="Nome do trabalho" placeholder="Nome do trabalho" value={title} maxLength={60} disabled={saving != null} onFocus={(e) => e.target.select()} onChange={(e) => (setNote(null), setTitle(e.target.value))} className="h-12! text-[16px]!" />
              <Button type="submit" size="lg" disabled={saving != null}>
                {saving != null && <Loader2 className="size-4 animate-spin" aria-hidden />}
                {saving != null ? saving ? `Salvando ${saving} de ${marked.length}` : "Salvando" : marked.length === 1 ? "Salvar com 1 foto" : `Salvar com ${marked.length} fotos`}
              </Button>
            </form>
          ) : (
            works > 0 && (
              <div className="flex items-center justify-between gap-3 pl-2">
                <p role="status" className="min-w-0 text-[14.5px] font-semibold leading-snug text-ink">
                  {works === 1 ? "1 trabalho salvo" : `${works} trabalhos salvos`}
                  {full && <span className="block text-[13px] font-normal text-fg-2">Você chegou ao limite.</span>}
                </p>
                <ButtonLink href="/painel/trabalhos" variant="ink" size="lg">
                  Pronto
                </ButtonLink>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
