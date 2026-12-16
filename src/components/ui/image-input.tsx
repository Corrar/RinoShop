"use client";

import { failureMessage } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImageCropDialog } from "./image-crop-dialog";

/** limite do envio (igual ao do servidor) e da foto original quando ela ainda vai ser recortada */
const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_CROP_SOURCE = 25 * 1024 * 1024;

/**
 * Campo de imagem para formulários com server actions.
 * Faz upload para /api/upload e grava a URL num <input type="hidden" name={name}>.
 * Com `crop`, a foto passa antes pela janela de recorte no formato de `aspect` (logo, capa, banner).
 */
export function ImageInput({
  name,
  defaultValue,
  aspect = "square",
  label = "Enviar imagem",
  crop = false,
  className,
}: {
  name: string;
  defaultValue?: string | null;
  aspect?: "square" | "wide" | "banner";
  label?: string;
  /** abre o recorte antes de enviar (a foto original pode ser maior: só o recorte sobe) */
  crop?: boolean;
  className?: string;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  /** foto escolhida, esperando o recorte */
  const [cropping, setCropping] = useState<{ src: string; type: string } | null>(null);

  // saiu da tela com o recorte aberto (ex.: formulário recarregado): solta a foto da memória
  const croppingSrc = useRef<string | null>(null);
  useEffect(() => {
    croppingSrc.current = cropping?.src ?? null;
  }, [cropping]);
  useEffect(() => () => {
    if (croppingSrc.current) URL.revokeObjectURL(croppingSrc.current);
  }, []);

  const hiddenRef = useRef<HTMLInputElement>(null);
  /** avisa o formulário em volta (que escuta "input") que a imagem mudou de fato */
  function announceChange() {
    queueMicrotask(() => hiddenRef.current?.dispatchEvent(new Event("input", { bubbles: true })));
  }

  function closeCrop() {
    if (cropping) URL.revokeObjectURL(cropping.src);
    setCropping(null);
  }

  function fail(msg: string) {
    setError(msg);
    toast.error(msg);
  }

  function onFile(file: File | undefined) {
    if (ref.current) ref.current.value = "";
    if (!file || busy) return;
    setError(null);
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) return fail("Formato não aceito. Envie JPG, PNG, WEBP ou GIF.");
    // GIF não é recortado (perderia a animação): segue direto, como sempre
    const willCrop = crop && file.type !== "image/gif";
    if (file.size > (willCrop ? MAX_CROP_SOURCE : MAX_UPLOAD))
      return fail(willCrop ? "Imagem grande demais — o limite é 25 MB." : "Imagem grande demais — o limite é 5 MB.");
    if (willCrop) setCropping({ src: URL.createObjectURL(file), type: file.type });
    else void upload(file);
  }

  async function upload(file: Blob, filename?: string) {
    setBusy(true);
    setError(null);
    try {
      if (file.size > MAX_UPLOAD) throw new Error("Imagem grande demais — o limite é 5 MB.");
      const body = new FormData();
      if (filename) body.append("file", file, filename);
      else body.append("file", file);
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
      announceChange();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
    }
  }

  // banner: a foto aparece na parte direita do banner, num espaço quase quadrado (moldura 4:3)
  const ratio = aspect === "square" ? "aspect-square w-28" : aspect === "wide" ? "aspect-[16/7] w-full" : "aspect-[4/3] w-full max-w-[240px]";

  return (
    <div className={cn("grid gap-2", className)}>
      {/* data-touch: o formulário conta como alteração só a foto enviada (ou removida), não a escolha cancelada */}
      <input ref={hiddenRef} type="hidden" name={name} value={url} data-touch="1" />
      {cropping && (
        <ImageCropDialog
          src={cropping.src}
          sourceType={cropping.type}
          kind={aspect}
          onCancel={closeCrop}
          onDone={(image) => {
            closeCrop();
            void upload(image, `recorte.${image.type.split("/")[1] ?? "webp"}`);
          }}
        />
      )}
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
        onInput={(e) => e.stopPropagation()}
      />
      <div className="flex items-center gap-3 text-xs">
        <button type="button" className="inline-flex min-h-8 items-center text-fg-2 hover:text-fg" onClick={() => ref.current?.click()}>
          {url ? "Trocar" : "Escolher arquivo"}
        </button>
        {url && (
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1 text-danger"
            onClick={() => {
              setUrl("");
              announceChange();
            }}
          >
            <Trash2 className="size-3" /> Remover
          </button>
        )}
        {error && <span className="text-danger">{error}</span>}
      </div>
    </div>
  );
}
