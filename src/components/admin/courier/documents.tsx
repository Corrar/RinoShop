"use client";

/* eslint-disable @next/next/no-img-element */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CourierFileKind } from "@prisma/client";
import { Download, Expand, FileText, ImageOff, Loader2, LockKeyhole } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PhotoZoom } from "./photo-zoom";
import { FILE_LABEL } from "./texts";

export type DocFile = { kind: CourierFileKind; pdf: boolean; readable: boolean };
type State = { url?: string; loading?: boolean; failed?: boolean; downloaded?: boolean };
type Docs = {
  files: DocFile[];
  state: Partial<Record<CourierFileKind, State>>;
  look: (kind: CourierFileKind) => void;
  downloaded: (kind: CourierFileKind) => void;
  src: (kind: CourierFileKind) => string;
};
const Context = createContext<Docs | null>(null);

/**
 * Os arquivos da conferência. Cada um é buscado uma vez só, quando o dono toca (abrir documento fica registrado), e a
 * mesma cópia serve ao quadro e à tela cheia. Sai da memória ao sair da página.
 */
export function Documents({ profileId, files, children }: { profileId: string; files: DocFile[]; children: ReactNode }) {
  const [state, setState] = useState<Docs["state"]>({});
  const [open, setOpen] = useState<CourierFileKind | null>(null);
  const urls = useRef(new Map<CourierFileKind, string>());
  const busy = useRef(new Set<CourierFileKind>());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const put = useCallback((kind: CourierFileKind, s: State) => setState((all) => ({ ...all, [kind]: { ...all[kind], ...s } })), []);
  const src = useCallback((kind: CourierFileKind) => `/api/motoboy/${profileId}/arquivo/${kind}`, [profileId]);
  const look = useCallback(
    async (kind: CourierFileKind) => {
      setOpen(kind);
      if (urls.current.has(kind) || busy.current.has(kind)) return;
      busy.current.add(kind);
      put(kind, { loading: true, failed: false });
      try {
        const r = await fetch(src(kind), { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const url = URL.createObjectURL(await r.blob());
        urls.current.set(kind, url);
        put(kind, { url, loading: false });
      } catch {
        // passou do prazo, foi apagado ou ficou sem internet: o quadro diz e deixa tentar de novo
        put(kind, { loading: false, failed: true });
        setOpen(null);
      }
      busy.current.delete(kind);
    },
    [put, src],
  );
  const value = useMemo<Docs>(() => ({ files, state, look: (k) => void look(k), downloaded: (k) => put(k, { downloaded: true }), src }), [files, state, look, put, src]);
  const pictures = files.filter((f) => !f.pdf && f.readable);
  return (
    <Context value={value}>
      {children}
      {open && (
        <PhotoZoom
          src={state[open]?.url ?? null}
          label={FILE_LABEL[open]}
          onClose={() => setOpen(null)}
          strip={
            pictures.length > 1 && (
              <nav aria-label="Outros arquivos" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                {pictures.map((f) => (
                  <button
                    key={f.kind}
                    type="button"
                    aria-current={f.kind === open ? "true" : undefined}
                    onClick={() => void look(f.kind)}
                    className={cn("press h-11 shrink-0 rounded-full px-4 text-[13px] font-semibold", f.kind === open ? "bg-white text-black" : "bg-white/15 text-white")}
                  >
                    {FILE_LABEL[f.kind]}
                  </button>
                ))}
              </nav>
            )
          }
        />
      )}
    </Context>
  );
}
/** rosto preenche o quadro; documento aparece inteiro */
const FACES: CourierFileKind[] = ["SELFIE", "PHOTO", "PHOTO_NEW"];

/** fechado ocupa pouco: a ficha inteira do passo cabe na tela. Ao lado de uma foto aberta, fica da altura dela */
const CLOSED = "!aspect-auto min-h-[104px] self-stretch";

/** Um arquivo: fechado até o primeiro toque, depois a imagem grande. PDF só dá para baixar */
export function DocTile({ kind, className }: { kind: CourierFileKind; className?: string }) {
  const docs = useContext(Context)!;
  const file = docs.files.find((f) => f.kind === kind);
  const s = docs.state[kind] ?? {};
  const label = FILE_LABEL[kind];
  const frame = cn("relative grid w-full place-items-center overflow-hidden rounded-[16px] bg-sunken text-center", className);
  if (!file || !file.readable)
    return (
      <div className={cn(frame, CLOSED, "px-3 text-[12.5px] text-fg-2")}>
        <span className="grid justify-items-center gap-1.5">
          <ImageOff className="size-5" aria-hidden />
          <span>
            <b className="block font-semibold text-ink">{label}</b>
            {file ? "Passou do prazo. Peça de novo." : "Não mandou"}
          </span>
        </span>
      </div>
    );
  if (file.pdf)
    return (
      <div className="grid gap-2 rounded-[16px] bg-sunken p-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-fg-2">
            <FileText className="size-[18px]" aria-hidden />
          </span>
          <span className="grid min-w-0 flex-1 leading-tight">
            <b className="truncate text-[14px] font-semibold text-ink">{label}</b>
            <small className="text-[12px] text-fg-2">PDF</small>
          </span>
          <a href={docs.src(kind)} download onClick={() => docs.downloaded(kind)} className={buttonClass("ink", "md", "!h-11")}>
            <Download className="size-4" aria-hidden /> Baixar
          </a>
        </div>
        {s.downloaded && <p role="status" className="text-[12.5px] font-medium text-amber-deep">Apague do seu celular o arquivo baixado.</p>}
      </div>
    );
  // a foto do perfil não é documento: aparece direto
  const url = s.url ?? (kind === "PHOTO" ? docs.src(kind) : undefined);
  return (
    <button type="button" onClick={() => docs.look(kind)} aria-label={url ? `Ampliar: ${label}` : `Abrir: ${label}`} className={cn(frame, "press", !url && CLOSED)}>
      {url ? (
        <>
          <img src={url} alt={label} className={cn("absolute inset-0 size-full", FACES.includes(kind) ? "object-cover" : "object-contain")} />
          <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-6 text-left text-[12px] font-semibold text-white">
            <span className="truncate">{label}</span>
            <Expand className="size-4 shrink-0" aria-hidden />
          </span>
        </>
      ) : (
        <span className="grid justify-items-center gap-1.5 px-2 text-[12.5px] text-fg-2">
          {s.loading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <LockKeyhole className="size-5" aria-hidden />}
          <span>
            <b className="block font-semibold text-ink">{label}</b>
            {s.loading ? "Abrindo…" : s.failed ? "Não abriu. Tente de novo." : "Tocar para abrir"}
          </span>
        </span>
      )}
    </button>
  );
}
