"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, X } from "lucide-react";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { failureMessage } from "@/lib/safe-action";
import { shrinkForUpload } from "@/lib/image-render";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG, uploadPlan } from "@/lib/upload-limits";
import { cn } from "@/lib/utils";

/** sobe uma foto (já reduzida, se preciso) e devolve a URL guardada */
async function uploadOne(file: File): Promise<string> {
  const plan = uploadPlan(file, false);
  if (plan.kind === "error") throw new Error(plan.message);
  let blob: Blob = file;
  if (plan.kind === "shrink") {
    try {
      blob = await shrinkForUpload(file);
    } catch {
      throw new Error("Não foi possível preparar uma das fotos. Tente outra (JPG ou PNG).");
    }
  }
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error(UPLOAD_TOO_BIG);
  const body = new FormData();
  body.append("file", blob, blob === file ? file.name : `foto.${blob.type.split("/")[1] ?? "webp"}`);
  let res: Response;
  try {
    res = await fetch("/api/upload", { method: "POST", body });
  } catch (e) {
    throw new Error(failureMessage(e));
  }
  const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !json?.url)
    throw new Error(
      json?.error ??
        (res.status === 401 || res.status === 403 ? "Sua sessão expirou. Entre de novo para enviar fotos." : "Não foi possível enviar a foto. Tente de novo."),
    );
  return json.url;
}

/**
 * Várias fotos de um trabalho ou veículo: escolhe de uma vez, sobem uma por uma com progresso.
 * Num erro (limite de envios por hora, foto inválida), para e mantém as que já subiram.
 * Grava a lista (JSON) num campo escondido `name`. A lista mora no formulário, que a guarda no rascunho.
 */
export function PhotoListInput({
  name,
  value: urls,
  onChange: setUrls,
  max,
  noun = "trabalho",
  onBusy,
}: {
  name: string;
  value: string[];
  onChange: Dispatch<SetStateAction<string[]>>;
  max: number;
  /** de que são as fotos, nos textos: "trabalho", "veículo" */
  noun?: string;
  /** avisa enquanto as fotos sobem (salvar no meio deixaria foto de fora) */
  onBusy?: (busy: boolean) => void;
}) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const room = max - urls.length;
  const busy = progress != null;
  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = Array.from(files);
    const take = list.slice(0, Math.max(0, room));
    if (list.length > take.length) setError(`Cada ${noun} tem até ${max} fotos: ${list.length - take.length} ficaram de fora.`);
    setProgress({ done: 0, total: take.length });
    for (const [i, file] of take.entries()) {
      try {
        const url = await uploadOne(file);
        setUrls((u) => [...u, url]);
        setProgress({ done: i + 1, total: take.length });
      } catch (e) {
        const left = take.length - i;
        setError(`${e instanceof Error ? e.message : "Não foi possível enviar a foto."}${left > 1 ? ` ${left} fotos não foram enviadas.` : ""}`);
        break;
      }
    }
    setProgress(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function move(i: number, d: -1 | 1) {
    setUrls((u) => {
      const j = i + d;
      if (j < 0 || j >= u.length) return u;
      const next = [...u];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  function remove(i: number) {
    setUrls((u) => u.filter((_, k) => k !== i));
  }

  return (
    <div className="grid gap-3">
      <input type="hidden" name={name} value={JSON.stringify(urls)} />
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label={`Fotos do ${noun}`}>
        {urls.map((u, i) => (
          <li key={u} className="group relative aspect-square overflow-hidden rounded-[14px] bg-sunken">
            <UploadedImage src={u} alt={`Foto ${i + 1}`} className="size-full object-cover" sizes="160px" />
            {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-black/80 px-2 py-0.5 text-[11px] font-medium text-white">Capa</span>}
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={`Remover a foto ${i + 1}`}
              className="hit absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-white/90 text-red-700 shadow"
            >
              <X className="size-4" />
            </button>
            {urls.length > 1 && (
              <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between">
                <button
                  type="button"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label={`Mover a foto ${i + 1} para a esquerda`}
                  className="hit relative grid size-8 place-items-center rounded-full bg-white/90 theme-light text-ink shadow disabled:opacity-40"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === urls.length - 1}
                  aria-label={`Mover a foto ${i + 1} para a direita`}
                  className="hit relative grid size-8 place-items-center rounded-full bg-white/90 theme-light text-ink shadow disabled:opacity-40"
                >
                  <ArrowRight className="size-4" />
                </button>
              </div>
            )}
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className={cn(
                "grid aspect-square w-full place-items-center content-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-line-2 bg-card p-2 text-center text-[13px] font-medium text-fg-2 transition-colors hover:border-ink hover:text-ink",
                busy && "cursor-wait",
              )}
            >
              {busy ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
              {busy ? `Enviando ${Math.min(progress.done + 1, progress.total)} de ${progress.total}` : urls.length ? "Mais fotos" : "Escolher fotos"}
            </button>
          </li>
        )}
      </ul>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files)} />
      <p className="text-[12.5px] text-fg-3">
        {urls.length} de {max} fotos. A primeira é a capa; use as setas para mudar a ordem.
      </p>
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
