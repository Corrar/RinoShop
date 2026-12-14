"use client";

import { failureMessage } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Campo de imagem para formulários com server actions.
 * Faz upload para /api/upload e grava a URL num <input type="hidden" name={name}>.
 */
export function ImageInput({
  name,
  defaultValue,
  aspect = "square",
  label = "Enviar imagem",
  className,
}: {
  name: string;
  defaultValue?: string | null;
  aspect?: "square" | "wide" | "banner";
  label?: string;
  className?: string;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Imagem grande demais — o limite é 5 MB.");
      if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) throw new Error("Formato não aceito. Envie JPG, PNG, WEBP ou GIF.");
      const body = new FormData();
      body.append("file", file);
      let res: Response;
      try {
        res = await fetch("/api/upload", { method: "POST", body });
      } catch (e) {
        throw new Error(failureMessage(e));
      }
      const json = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok || !json?.url) {
        throw new Error(
          json?.error ??
            (res.status === 413
              ? "Imagem grande demais — o limite é 5 MB."
              : res.status === 401 || res.status === 403
                ? "Sua sessão expirou. Entre de novo para enviar imagens."
                : "Não foi possível enviar a imagem. Tente de novo."),
        );
      }
      setUrl(json.url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Não foi possível enviar a imagem.";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  const ratio = aspect === "square" ? "aspect-square w-28" : aspect === "wide" ? "aspect-[16/7] w-full" : "aspect-[21/8] w-full";

  return (
    <div className={cn("grid gap-2", className)}>
      <input type="hidden" name={name} value={url} />
      <div
        className={cn(
          "group relative grid cursor-pointer place-items-center overflow-hidden rounded-2xl border-[.5px] border-dashed border-line-2 bg-sunken text-fg-3 transition-colors hover:border-fg-3 hover:text-fg-2",
          ratio,
        )}
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files?.[0]);
        }}
      >
        {url ? (
          <img src={url} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="grid justify-items-center gap-1 p-2 text-center text-xs">
            <ImagePlus className="size-5" />
            {label}
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-black/50">
            <Loader2 className="size-5 animate-spin text-white" />
          </span>
        )}
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <div className="flex items-center gap-3 text-xs">
        <button type="button" className="inline-flex min-h-8 items-center text-fg-2 hover:text-fg" onClick={() => ref.current?.click()}>
          {url ? "Trocar" : "Escolher arquivo"}
        </button>
        {url && (
          <button type="button" className="inline-flex min-h-8 items-center gap-1 text-danger" onClick={() => setUrl("")}>
            <Trash2 className="size-3" /> Remover
          </button>
        )}
        {error && <span className="text-danger">{error}</span>}
      </div>
    </div>
  );
}
