"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Check, FileUp, Loader2, RotateCcw } from "lucide-react";
import { shrinkForUpload } from "@/lib/image-render";
import { uploadPlan } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";
import { FieldError } from "./signup-kit";
import { softButton } from "./ui";

export type FileKind = "CNH" | "CNH_BACK" | "SELFIE" | "COURSE" | "BIKE_DOC" | "PHOTO";
const PDF_MAX = 3 * 1024 * 1024;

/** O que está errado no arquivo escolhido, com as palavras do cadastro; null = pode seguir */
export function fileProblem(file: { type: string; size: number }, pdf: boolean): string | null {
  if (file.type === "application/pdf") return !pdf ? "Aqui precisa ser uma foto, não um PDF." : file.size > PDF_MAX ? "PDF muito grande (máx. 3 MB)." : null;
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return pdf ? "Envie foto (JPG ou PNG) ou PDF." : "Envie uma foto em JPG ou PNG.";
  return null;
}

type Sending = { file: File; url: string | null; pct: number; error: string | null; done: boolean };

/** Manda um arquivo com o andamento. `fetch` não conta o que já subiu, e no 4G isso faz falta */
function send(kind: FileKind, blob: Blob, name: string, onPct: (n: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/motoboy/arquivo");
    x.responseType = "json";
    x.timeout = 120_000;
    x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      const r = x.response as { ok?: boolean; message?: string } | null;
      resolve(r?.ok ? null : (r?.message ?? "Não deu para enviar. Tente de novo."));
    };
    x.onerror = x.ontimeout = () => resolve("A internet falhou no meio do envio.");
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", blob, name);
    x.send(fd);
  });
}

/**
 * Um documento ou foto: escolher, ver o andamento e tentar de novo, cada um por si. O arquivo vai direto para o servidor
 * e nunca fica guardado no navegador. `sent`: já está lá, de antes.
 */
export function FileField({
  kind, title, hint, optional, pdf, camera, sent, error, onSent, sentText = "Recebido", look = "line", art, children,
}: {
  kind: FileKind; title: string; hint?: string; optional?: boolean;
  /** aceita PDF */
  pdf?: boolean;
  /** abre direto a câmera: a da frente ou a de trás */
  camera?: "user" | "environment";
  sent: boolean; error?: string; onSent: () => void; sentText?: string;
  /** cartão próprio, contorno (já está dentro de um cartão) ou linha de uma lista */
  look?: "card" | "line" | "row";
  /** desenho no lugar do ícone */
  art?: ReactNode;
  /** explicação maior, no lugar da dica, até o arquivo chegar */
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState<Sending | null>(null);
  const url = useRef<string | null>(null);
  useEffect(() => () => void (url.current && URL.revokeObjectURL(url.current)), []);

  async function go(file: File, preview: string | null) {
    const set = (part: Partial<Sending>) => setNow((s) => (s && s.file === file ? { ...s, ...part } : s));
    setNow({ file, url: preview, pct: 0, error: null, done: false });
    let blob: Blob = file;
    const wrong = fileProblem(file, Boolean(pdf));
    if (wrong) return set({ error: wrong });
    if (file.type !== "application/pdf") {
      const plan = uploadPlan(file, false);
      if (plan.kind === "error") return set({ error: plan.message });
      if (plan.kind === "shrink")
        try {
          blob = await shrinkForUpload(file);
        } catch {
          return set({ error: "Não conseguimos abrir esta foto. Tente outra." });
        }
    }
    const problem = await send(kind, blob, file.name || "foto.jpg", (pct) => set({ pct }));
    if (problem) return set({ error: problem });
    set({ pct: 100, done: true });
    onSent();
  }

  function pick(file: File) {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    void go(file, url.current);
  }

  const busy = Boolean(now && !now.done && !now.error);
  const ok = now ? now.done : sent;
  const problem = now?.error ?? (!busy && !now?.done ? error : undefined);
  const choose = () => input.current?.click();
  return (
    <div role="group" aria-label={title} data-kind={kind} className={cn(
        "min-w-0 transition-colors",
        look === "row" ? "py-3" : "border-[1.5px] p-3",
        look === "card" ? "rounded-[22px] bg-card shadow-float" : look === "line" && "rounded-[18px]",
        look !== "row" && (problem ? "border-danger" : ok ? "border-mint-deep/40" : look === "card" ? "border-transparent" : "border-line"),
      )}>
      <input
        ref={input}
        type="file"
        accept={pdf ? "image/jpeg,image/png,image/webp,application/pdf" : "image/jpeg,image/png,image/webp"}
        capture={camera}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) pick(file);
        }}
      />
      <div className="flex items-center gap-3">
        <span className={cn("grid size-12 shrink-0 place-items-center overflow-hidden rounded-[12px]", ok ? "bg-mint-soft text-mint-deep" : "bg-sunken text-ink")} aria-hidden>
          {now?.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
            <img src={now.url} alt="" className="size-full object-cover" />
          ) : ok ? (
            <Check className="size-5" strokeWidth={2.6} />
          ) : art ? (
            art
          ) : pdf ? (
            <FileUp className="size-5" />
          ) : (
            <Camera className="size-5" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[14.5px] font-semibold leading-tight text-ink">
            {title}
            {optional && !ok && <span className="rounded-full border border-line-2 px-2 text-[11px] font-medium text-fg-2">opcional</span>}
          </p>
          <p role="status" className={cn("text-[12.5px] leading-snug", (busy || ok) && "mt-0.5", ok ? "font-semibold text-mint-deep" : "text-fg-2")}>
            {busy ? (now!.pct < 100 ? `Enviando ${now!.pct}%` : "Conferindo o arquivo") : ok ? sentText : null}
          </p>
        </div>
        {!now?.error && (
          <button type="button" onClick={choose} disabled={busy} aria-label={`${ok ? "Trocar" : camera ? "Tirar foto" : "Escolher"}: ${title}`} className={cn(softButton, "hit-y relative min-h-10! shrink-0 text-[13px]!")}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : ok ? "Trocar" : camera ? "Tirar foto" : "Escolher"}
          </button>
        )}
      </div>
      {children && !ok && !busy && <div className="mt-3">{children}</div>}
      {hint && !ok && !busy && <p className="mt-2 text-[12.5px] leading-snug text-fg-2">{hint}</p>}
      {busy && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label={`Envio: ${title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={now!.pct}>
          <span className="block h-full rounded-full bg-ink transition-[width]" style={{ width: `${Math.max(4, now!.pct)}%` }} />
        </div>
      )}
      {problem && (
        <div className="mt-2.5 grid gap-2">
          <FieldError>{problem}</FieldError>
          {now?.error && (
            <div className="flex gap-2">
              <button type="button" onClick={() => void go(now.file, now.url)} aria-label={`Tentar de novo: ${title}`} className={cn(softButton, "hit-y relative min-h-10! flex-1 whitespace-nowrap px-2! text-[13px]!")}>
                <RotateCcw className="size-3.5" aria-hidden /> Tentar de novo
              </button>
              <button type="button" onClick={choose} aria-label={`Escolher outro: ${title}`} className={cn(softButton, "hit-y relative min-h-10! flex-1 whitespace-nowrap px-2! text-[13px]!")}>
                Escolher outro
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
