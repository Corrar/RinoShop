"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Check, ChevronDown, CircleAlert, FileUp, Loader2, RotateCcw } from "lucide-react";
import { shrinkForUpload } from "@/lib/image-render";
import { checkPhoto, PHOTO_TEXT, type PhotoProblem } from "@/lib/photo-check";
import { uploadPlan } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";
import { FieldError } from "./signup-kit";
import { inkButton, softButton } from "./ui";

export type FileKind = "CNH" | "CNH_BACK" | "SELFIE" | "COURSE" | "BIKE_DOC" | "PHOTO";
const PDF_MAX = 3 * 1024 * 1024;

/** O que está errado no arquivo escolhido, com as palavras do cadastro; null = pode seguir */
export function fileProblem(file: { type: string; size: number }, pdf: boolean): string | null {
  if (file.type === "application/pdf") return !pdf ? "Aqui precisa ser uma foto, não um PDF." : file.size > PDF_MAX ? "PDF muito grande (máx. 3 MB)." : null;
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) return pdf ? "Envie foto (JPG ou PNG) ou PDF." : "Envie uma foto em JPG ou PNG.";
  return null;
}

type Sending = {
  file: File; url: string | null; pct: number; error: string | null; done: boolean;
  /** ainda no aparelho: conferindo se a foto ficou boa */
  looking?: boolean;
  /** ainda no aparelho: a foto parece ruim, e a pessoa decide */
  doubt?: PhotoProblem | null;
};
type Sent = { problem: string } | { problem: null; resent: boolean };

/** Manda um arquivo com o andamento. `fetch` não conta o que já subiu, e no 4G isso faz falta */
function send(kind: FileKind, blob: Blob, name: string, onPct: (n: number) => void): Promise<Sent> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/motoboy/arquivo");
    x.responseType = "json";
    x.timeout = 120_000;
    x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      const r = x.response as { ok?: boolean; message?: string; sent?: boolean } | null;
      resolve(r?.ok ? { problem: null, resent: r.sent === true } : { problem: r?.message ?? "Não deu para enviar. Tente de novo." });
    };
    x.onerror = x.ontimeout = () => resolve({ problem: "A internet falhou no meio do envio." });
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("file", blob, name);
    x.send(fd);
  });
}

/**
 * Um documento ou foto: escolher, ver o andamento e tentar de novo, cada um por si. O arquivo vai direto para o servidor
 * e nunca fica guardado no navegador. Foto que parece ruim pergunta antes de sair do aparelho. `sent`: já está lá, de antes.
 */
export function FileField({
  kind, title, hint, optional, pdf, camera, sent, error, onSent, sentText = "Recebido", look = "line", art, folded, onOpen, children,
}: {
  kind: FileKind; title: string; hint?: string; optional?: boolean;
  /** aceita PDF */
  pdf?: boolean;
  /** abre direto a câmera: a da frente ou a de trás */
  camera?: "user" | "environment";
  sent: boolean; error?: string;
  /** `resent`: era o último arquivo de uma correção, e o servidor já mandou o cadastro de novo para a conferência */
  onSent: (resent: boolean) => void;
  sentText?: string;
  /** cartão próprio, contorno (já está dentro de um cartão) ou linha de uma lista */
  look?: "card" | "line" | "row";
  /** desenho no lugar do ícone */
  art?: ReactNode;
  /** ainda não é a vez dele: só uma linha, e o toque abre. Com arquivo, envio ou erro, nunca dobra */
  folded?: boolean; onOpen?: () => void;
  /** explicação maior, no lugar da dica, até o arquivo chegar */
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [now, setNow] = useState<Sending | null>(null);
  const url = useRef<string | null>(null);
  /** a foto mais nova: a conferência de uma anterior não conta mais */
  const last = useRef<File | null>(null);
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
    const r = await send(kind, blob, file.name || "foto.jpg", (pct) => set({ pct }));
    if (r.problem !== null) return set({ error: r.problem });
    set({ pct: 100, done: true });
    onSent(r.resent);
  }

  async function pick(file: File) {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    const preview = url.current;
    last.current = file;
    if (preview && !fileProblem(file, Boolean(pdf)) && uploadPlan(file, false).kind !== "error") {
      const still = { file, url: preview, pct: 0, error: null, done: false };
      setNow({ ...still, looking: true });
      const doubt = await checkPhoto(file);
      if (last.current !== file) return;
      if (doubt) return setNow({ ...still, doubt });
    }
    void go(file, preview);
  }

  const busy = Boolean(now && !now.done && !now.error && !now.doubt);
  const ok = now ? now.done : sent;
  const problem = now?.error ?? (!busy && !now?.done ? error : undefined);
  const choose = () => input.current?.click();
  const shut = Boolean(folded && onOpen && !now && !ok && !problem);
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
          if (file) void pick(file);
        }}
      />
      <div className="flex items-center gap-3">
        <span className={cn("grid size-12 shrink-0 place-items-center overflow-hidden rounded-[12px]", ok ? "bg-mint-soft text-mint-deep" : "bg-sunken text-ink")} aria-hidden>
          {now?.url ? (
            // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
            <img data-glass-skip="" src={now.url} alt="" className="size-full object-cover" />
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
            {busy ? (now!.looking ? "Vendo se a foto ficou boa" : now!.pct < 100 ? `Enviando ${now!.pct}%` : "Conferindo o arquivo") : ok ? sentText : null}
          </p>
        </div>
        {shut && (
          <button type="button" onClick={onOpen} aria-expanded={false} aria-label={`Abrir: ${title}`} className="hit relative grid size-10 shrink-0 place-items-center rounded-full text-fg-2 transition-colors hover:bg-sunken">
            <ChevronDown className="size-5" aria-hidden />
          </button>
        )}
        {!shut && !now?.error && !now?.doubt && (
          <button type="button" onClick={choose} disabled={busy} aria-label={`${ok ? "Trocar" : camera ? "Tirar foto" : "Escolher"}: ${title}`} className={cn(softButton, "hit-y relative min-h-10! shrink-0 text-[13px]!")}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : ok ? "Trocar" : camera ? "Tirar foto" : "Escolher"}
          </button>
        )}
      </div>
      {children && !shut && !ok && !busy && !now?.doubt && <div className="mt-3">{children}</div>}
      {hint && !shut && !ok && !busy && !now?.doubt && <p className="mt-2 text-[12.5px] leading-snug text-fg-2">{hint}</p>}
      {now?.doubt && <PhotoDoubt problem={now.doubt} title={title} camera={Boolean(camera)} url={now.url} onAgain={choose} onUse={() => void go(now.file, now.url)} />}
      {busy && !now!.looking && (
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

/** A foto grande, o que o aparelho notou nela e a escolha da pessoa. Nada saiu do aparelho ainda */
export function PhotoDoubt({ problem, title, camera, url, onAgain, onUse }: { problem: PhotoProblem; title: string; camera: boolean; url: string | null; onAgain: () => void; onUse: () => void }) {
  const again = camera ? "Tirar outra" : "Escolher outra";
  const box = useRef<HTMLDivElement>(null);
  // os botões podem ter ficado atrás do rodapé
  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [problem, url]);
  return (
    <div ref={box} className="mt-3 grid scroll-mb-28 scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-2.5">
      <p role="alert" className="flex items-start gap-2 rounded-[14px] bg-amber-soft px-3 py-2.5 text-[14px] font-medium leading-snug text-amber-deep">
        <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
        <span className="min-w-0">{PHOTO_TEXT[problem]}</span>
      </p>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:)
        <img data-glass-skip="" src={url} alt="A foto que você escolheu" className="max-h-52 w-full rounded-[14px] bg-sunken object-contain" />
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onAgain} aria-label={`${again}: ${title}`} className={cn(inkButton, "min-w-max! flex-1")}>
          {again}
        </button>
        <button type="button" onClick={onUse} aria-label={`Usar esta: ${title}`} className={cn(softButton, "min-w-max! flex-1")}>
          Usar esta
        </button>
      </div>
    </div>
  );
}
