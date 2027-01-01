"use client";

import { useState } from "react";
import Link from "next/link";
import { Camera, ChevronLeft, ClipboardList, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import type { StoreKind } from "@/lib/verticals";
import { line } from "../addons/window";
import { LinkBox, type LinkDraft } from "./link-box";
import { linkExample, linkTitle } from "./texts";

/** letras do texto colado: umas 15 telas de cardápio */
const MAX_TEXT = 40_000;
export type LinkTrouble = { text: string; /** a página só tem fotos */ photos?: boolean };

/** Começo de "Trazer pelo link"; se a página não serviu, os outros dois caminhos aparecem ali mesmo */
export function LinkStart({ draft, onDraft, trouble, text, onText, onLink, onPaste, kind, children }: { draft: LinkDraft; onDraft: (d: LinkDraft) => void; trouble: LinkTrouble | null; text: string; onText: (t: string) => void; onLink: (url: string) => void; /** ler o texto colado */ onPaste: () => void; kind: StoreKind; children?: React.ReactNode }) {
  const [pasting, setPasting] = useState(Boolean(text) && trouble != null);
  return (
    <div className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-4">
      {children}
      {trouble && (
        <section role="alert" className="grid grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[24px] bg-card p-5 shadow-float">
          <p className="text-[16px] font-semibold leading-snug text-ink">{trouble.text}</p>
          {!pasting && (
            <div className="grid gap-2.5 min-[380px]:grid-cols-2">
              {trouble.photos && kind === "service" && (
                <Link href="/painel/trabalhos/link" className={`${line} min-[380px]:col-span-2`}>
                  <Images /> Usar nos meus trabalhos
                </Link>
              )}
              <Link href="/painel/produtos/foto" className={`${line} px-3!`}>
                <Camera /> Mandar prints
              </Link>
              <button type="button" onClick={() => setPasting(true)} className={`${line} px-3!`}>
                <ClipboardList /> Colar o texto
              </button>
            </div>
          )}
        </section>
      )}
      <Card>
        <CardBody>
          {pasting ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <label className="grid gap-2">
                <span className="text-[17px] font-semibold tracking-[-0.01em] text-ink">Texto do {kind === "food" ? "cardápio" : "site"}</span>
                <Textarea autoFocus value={text} maxLength={MAX_TEXT} rows={9} placeholder={"X-salada 22,00\nX-bacon 26,00"} onChange={(e) => onText(e.target.value)} className="rounded-[18px]! text-[16px]! leading-snug!" />
              </label>
              <Button type="button" size="lg" disabled={text.trim().length < 3} onClick={onPaste}>
                Ler o texto
              </Button>
              <button type="button" onClick={() => setPasting(false)} className="-mb-1 inline-flex min-h-11 items-center gap-1 justify-self-start pr-3 text-[14px] font-semibold text-fg-2 hover:text-ink">
                <ChevronLeft className="size-4" /> Voltar ao link
              </button>
            </div>
          ) : (
            <LinkBox title={linkTitle(kind)} example={linkExample(kind)} confirm="Este conteúdo é meu" action={trouble ? "Tentar de novo" : "Trazer"} draft={draft} onDraft={onDraft} onGo={onLink} />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
