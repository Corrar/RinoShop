"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useId, useState } from "react";
import { Check, Copy, Download, ImageOff, Loader2, Share2 } from "lucide-react";
import { markKitShared } from "@/app/painel/divulgar/actions";
import { copyText } from "@/components/site/copy-code-button";
import { WhatsAppIcon } from "@/components/site/icons";
import { buttonClass } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { whatsappShareUrl } from "@/lib/promo-kit";
import { cn } from "@/lib/utils";
import { Window, dark, line } from "./addons/window";

type Props = {
  id: string;
  title: string;
  /** mensagem pronta, com a regra, quando vale e o link */
  message: string;
  /** a loja enviou uma arte; sem ela, a imagem é feita pelo app */
  art: boolean;
  /** a loja não está no ar: o link ainda não abre para os clientes */
  offline: boolean;
};

/** Botão "Divulgar" da promoção: abre a imagem e a mensagem prontas. Quem envia é a loja, pelo celular dela */
export function DealShare(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Divulgar ${props.title}`} className={buttonClass("secondary", "md", "h-11! shrink-0 px-4! text-[14px]! font-semibold!")}>
        <Share2 className="size-4" aria-hidden /> Divulgar
      </button>
      {open && <ShareWindow {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

const marked = () => void markKitShared("whatsapp").catch(() => undefined);

function ShareWindow({ id, title, message, art, offline, onClose }: Props & { onClose: () => void }) {
  const [text, setText] = useState(message);
  const [copied, setCopied] = useState(false);
  // a imagem chega antes do toque: o celular só abre o compartilhar logo depois dele
  const [image, setImage] = useState<{ file: File; url: string } | null | "erro">(null);
  const field = useId();
  useEffect(() => {
    const stop = new AbortController();
    let url = "";
    fetch(`/api/painel/kit/promocao?d=${encodeURIComponent(id)}`, { signal: stop.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const blob = await r.blob();
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setImage({ file: new File([blob], "promocao.jpg", { type: "image/jpeg" }), url });
      })
      .catch(() => stop.signal.aborted || setImage("erro"));
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  const ready = image && image !== "erro" ? image : null;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy() {
    if (!(await copyText(text))) return void toast.error("Não deu para copiar. Segure o dedo na mensagem.");
    marked();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }
  async function share() {
    const files = ready ? [ready.file] : [];
    try {
      await navigator.share(files.length && navigator.canShare?.({ files }) ? { files, text } : { text });
      marked();
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Não deu para abrir o compartilhar. Copie a mensagem.");
    }
  }
  const save = ready && (
    <a href={ready.url} download="promocao.jpg" className={canShare ? "inline-flex h-11 items-center justify-center gap-1.5 text-[14px] font-semibold text-ink" : cn(dark, "w-full")}>
      <Download className="size-4" aria-hidden /> Baixar{canShare ? "" : " a imagem"}
    </a>
  );

  return (
    <Window
      title="Divulgar promoção"
      note={title}
      onClose={onClose}
      footer={
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          <div className="col-span-2 empty:hidden">
            {canShare ? (
              <button type="button" onClick={() => void share()} disabled={image === null} className={cn(dark, "w-full")}>
                {image === null ? <Loader2 className="animate-spin" /> : <Share2 />}
                {image === "erro" ? "Compartilhar a mensagem" : "Compartilhar imagem e mensagem"}
              </button>
            ) : (
              save
            )}
          </div>
          <a href={whatsappShareUrl(text)} target="_blank" rel="noopener noreferrer" onClick={marked} className={cn(line, "px-3!")}>
            <WhatsAppIcon /> WhatsApp
          </a>
          <button type="button" onClick={() => void copy()} className={cn(line, "px-3!")}>
            {copied ? <Check /> : <Copy />} {copied ? "Copiada" : "Copiar"}
          </button>
        </div>
      }
    >
      {offline && <p className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">Sua loja não está no ar. O link só abre para os clientes quando ela estiver.</p>}
      <div className="grid grid-cols-[116px_minmax(0,1fr)] items-start gap-3.5 sm:grid-cols-[170px_minmax(0,1fr)]">
        <div className="grid justify-items-center gap-0.5">
          {ready ? (
            <img src={ready.url} alt={art ? "Arte da promoção" : "Imagem da promoção, feita pelo app"} className="h-auto max-h-[330px] w-full rounded-[14px] object-contain shadow-float" />
          ) : (
            <span className="grid aspect-[9/16] w-full place-items-center rounded-[14px] bg-sunken text-fg-3" role="status" aria-label={image === "erro" ? "A imagem não abriu" : "Preparando a imagem"}>
              {image === "erro" ? <ImageOff className="size-6" aria-hidden /> : <Loader2 className="size-6 animate-spin" aria-hidden />}
            </span>
          )}
          {canShare && save}
        </div>
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={field} className="text-[13px] font-medium text-fg-2">
            Mensagem
          </label>
          <Textarea id={field} value={text} onChange={(e) => setText(e.target.value)} rows={9} className="field-sizing-content resize-none min-h-[210px] text-[16px]! leading-snug [overflow-wrap:anywhere]" />
        </div>
      </div>
      <p className="px-0.5 text-[13px] leading-snug text-fg-2">
        {art ? "" : "Essa imagem foi feita pelo app. Se tiver uma arte, coloque na promoção. "}
        No botão WhatsApp vai só a mensagem.
      </p>
    </Window>
  );
}
