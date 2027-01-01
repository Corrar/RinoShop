"use client";

import { useRef } from "react";
import Link from "next/link";
import { Camera, FileText, ImagePlus, Link2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { isPdfFile } from "@/lib/product-photo/client";
import { MAX_PDF_PAGES, MAX_PHOTOS } from "@/lib/product-photo/limits";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { line } from "../addons/window";

export type PickedFile = { url: string; name: string };

/** Escolher as fotos ou o PDF, antes de ler */
export function Pick({ files, preparing, onFiles, onRemove, onRead, kind, children }: { files: PickedFile[]; preparing: boolean; onFiles: (list: FileList | null) => Promise<void>; onRemove: (i: number) => void; onRead: () => void; kind: StoreKind; children: React.ReactNode }) {
  const photo = useRef<HTMLInputElement>(null);
  const pdf = useRef<HTMLInputElement>(null);
  const picked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    await onFiles(el.files);
    // escolher o mesmo arquivo de novo também conta
    el.value = "";
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">
      <Card>
        <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {children}
          {/* separados: juntos, o Android abre os arquivos em vez da câmera */}
          <input ref={photo} data-pick="foto" type="file" accept="image/*" multiple className="hidden" onChange={picked} />
          <input ref={pdf} data-pick="pdf" type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={picked} />
          {files.length === 0 ? (
            <button
              type="button"
              onClick={() => photo.current?.click()}
              disabled={preparing}
              className="grid justify-items-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-line-2 px-4 py-10 text-center transition-colors hover:border-ink hover:bg-sunken/40 lg:py-16"
            >
              <span className="grid size-14 place-items-center rounded-full border-[1.5px] border-ink text-ink">{preparing ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />}</span>
              <span className="mt-1 text-[17px] font-semibold text-ink">Tirar ou escolher fotos</span>
              <span className="max-w-xs text-[13.5px] leading-snug text-fg-2">Até {MAX_PHOTOS} fotos. Uma por página.</span>
            </button>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {files.map((f, i) => (
                <div key={i} className="relative aspect-[3/4] overflow-hidden rounded-[14px] border border-line bg-sunken">
                  {isPdfFile(f.url) ? (
                    <span className="grid size-full content-center justify-items-center gap-1.5 p-2 text-center text-ink">
                      <FileText className="size-8" strokeWidth={1.6} />
                      <span className="line-clamp-3 text-[12px] leading-tight text-fg-2 [overflow-wrap:anywhere]">{f.name}</span>
                    </span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- prévia local (data URL)
                    <img src={f.url} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                  )}
                  <button type="button" aria-label={`Tirar ${isPdfFile(f.url) ? f.name : `foto ${i + 1}`}`} onClick={() => onRemove(i)} className="absolute right-0 top-0 grid size-11 place-items-center">
                    <span className="grid size-7 place-items-center rounded-full bg-black/80 text-white">
                      <X className="size-4" />
                    </span>
                  </button>
                </div>
              ))}
              {files.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => photo.current?.click()}
                  disabled={preparing}
                  aria-label="Adicionar foto"
                  className="grid aspect-[3/4] place-items-center rounded-[14px] border-[1.5px] border-dashed border-line-2 text-fg-2 transition-colors hover:border-ink hover:text-ink"
                >
                  {preparing ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                </button>
              )}
            </div>
          )}
          {files.length < MAX_PHOTOS && (
            <button type="button" onClick={() => pdf.current?.click()} disabled={preparing} className={line}>
              <FileText /> Enviar PDF
            </button>
          )}
          {files.length === 0 && (
            <Link href="/painel/produtos/link" className={line}>
              <Link2 /> Trazer pelo link
            </Link>
          )}
          {files.length > 0 && (
            <Button type="button" size="lg" onClick={onRead} disabled={preparing}>
              {files.length > 1 ? `Ler ${files.length} arquivos` : isPdfFile(files[0].url) ? "Ler o PDF" : "Ler a foto"}
            </Button>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardBody className="grid gap-3">
          <h2 className="text-[16px] font-semibold text-ink">Como funciona</h2>
          <ol className="grid gap-3 text-[13.5px] leading-relaxed text-fg-2">
            {[
              ["Envie", `Foto ou PDF (até ${MAX_PDF_PAGES} páginas) ${kind === "food" ? "do cardápio" : "da tabela de preços"}. Também vale print do WhatsApp.`],
              ["Responda", "A gente separa itens, preços e adicionais, e só pergunta o que ficar em dúvida."],
              ["Preencha", `Com um toque, tudo entra no ${catalogWord(kind)}. A foto de cada item você coloca depois.`],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-semibold text-on-ink">{i + 1}</span>
                <span>
                  <b className="font-semibold text-ink">{t}.</b> {d}
                </span>
              </li>
            ))}
          </ol>
          <p className="rounded-[14px] bg-sunken p-3 text-[13px] leading-relaxed text-fg-2">
            <b className="font-semibold text-ink">Dica:</b> foto de frente, com boa luz e os preços legíveis.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
