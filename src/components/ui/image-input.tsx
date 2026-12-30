"use client";

import { failureMessage } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Camera, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImageCropDialog } from "./image-crop-dialog";
import { ImageSmartPreview } from "./image-smart-preview";
import { fitAll, frameFromHint, withEdges, type CropState, type Fill } from "@/lib/image-crop";
import { renderFramed, shrinkForUpload } from "@/lib/image-render";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG, uploadPlan } from "@/lib/upload-limits";
import { analyzeImage } from "@/lib/image-frame/client";


/**
 * Campo de imagem para formulários com server actions.
 * Faz upload para /api/upload e grava a URL num <input type="hidden" name={name}>.
 * Com `crop`, a foto é ajustada sozinha ao formato de `aspect` (logo, capa, banner): a IA sugere o
 * enquadramento, o lojista vê a prévia e usa assim ou ajusta na janela de recorte.
 */
type Smart = {
  /** foto original (endereço local) e o tipo do arquivo */
  src: string;
  type: string;
  phase: "analyzing" | "preview" | "adjust";
  framing?: { state: CropState; fill: Fill };
  /** enquadrada pela IA ou à mão (false = imagem inteira, plano B) */
  suggested?: boolean;
  /** imagem final pronta para subir em "Usar assim" */
  result?: { url: string; blob: Blob };
};

function revokeSmart(s: Smart) {
  URL.revokeObjectURL(s.src);
  if (s.result) URL.revokeObjectURL(s.result.url);
}

/** Para quem recebe a imagem por outro caminho da tela (a arte que a loja mandou ler) não pedir de novo */
export type ImageInputHandle = {
  /** abre a escolha do arquivo */
  open: () => void;
  /** envia este arquivo, como se a pessoa tivesse escolhido aqui; passa na frente do envio em andamento */
  send: (file: File) => void;
  /** volta para esta imagem (vazio = sem imagem) e larga o envio em andamento */
  set: (url: string) => void;
};

const fileName = (b: Blob) => `recorte.${b.type.split("/")[1] ?? "webp"}`;

export function ImageInput({
  name,
  defaultValue,
  aspect = "square",
  label = "Enviar imagem",
  crop = false,
  className,
  art,
  menu = false,
  whole = false,
  handle,
}: {
  name: string;
  defaultValue?: string | null;
  aspect?: "square" | "wide" | "banner" | "product";
  label?: string;
  /** ajusta a imagem ao lugar antes de enviar (a original pode ser maior: só o resultado sobe) */
  crop?: boolean;
  className?: string;
  /** miniatura com o selo de câmera, para ficar ao lado do nome; sem foto mostra esta ilustração */
  art?: ReactNode;
  /** com foto, tocar na miniatura pergunta: trocar ou remover (sem o "Remover" sempre à vista) */
  menu?: boolean;
  /** arte com texto: a prévia mostra a imagem inteira, no formato dela, sem cortar */
  whole?: boolean;
  handle?: Ref<ImageInputHandle>;
}) {
  const [url, setUrl] = useState(defaultValue ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const artRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    const out = (e: PointerEvent) => !artRef.current?.contains(e.target as Node) && setAsking(false);
    const esc = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setAsking(false);
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [asking]);
  /** foto escolhida: sendo ajustada, na prévia ou na janela de ajuste */
  const [smart, setSmart] = useState<Smart | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** muda quando outra imagem passa na frente: o envio antigo termina sem mexer na tela */
  const turn = useRef(0);

  // saiu da tela com a prévia aberta (ex.: formulário recarregado): solta as imagens da memória
  const smartRef = useRef<Smart | null>(null);
  useEffect(() => {
    smartRef.current = smart;
  }, [smart]);
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (smartRef.current) revokeSmart(smartRef.current);
    },
    [],
  );

  const hiddenRef = useRef<HTMLInputElement>(null);

  // enquanto a foto sobe (ou espera "Usar assim"), o formulário não pode ser enviado: salvaria
  // o produto/a loja sem a foto e sem aviso. O ouvinte fica no próprio <form>, antes do React
  // (que escuta na raiz), então segura tanto onSubmit quanto as actions de formulário.
  const waiting = busy || smart !== null;
  useEffect(() => {
    const form = hiddenRef.current?.form;
    if (!waiting || !form) return;
    const hold = (e: Event) => {
      // campo desligado (o outro tipo de trabalho): esta foto não vai no envio
      if (hiddenRef.current?.matches(":disabled")) return;
      e.preventDefault();
      e.stopPropagation();
      toast.error(busy ? "Espere a foto terminar de enviar e toque de novo." : "Toque em \u201cUsar assim\u201d (ou cancele) para terminar a foto.");
    };
    form.addEventListener("submit", hold, true);
    form.setAttribute("data-uploading", "1");
    return () => {
      form.removeEventListener("submit", hold, true);
      form.removeAttribute("data-uploading");
    };
  }, [waiting, busy]);

  /** avisa o formulário em volta (que escuta "input") que a imagem mudou de fato */
  function announceChange() {
    queueMicrotask(() => hiddenRef.current?.dispatchEvent(new Event("input", { bubbles: true })));
  }

  function closeSmart() {
    abortRef.current?.abort();
    if (smartRef.current) revokeSmart(smartRef.current);
    setSmart(null);
  }

  /** a prévia fica aberta (com o botão girando) até a imagem subir; se falhar, dá para tentar de novo */
  async function sendSmart(blob: Blob) {
    if (await upload(blob, fileName(blob))) closeSmart();
  }

  /** pede a sugestão e monta a imagem final; sem sugestão, a imagem inteira (nunca corta nada) */
  async function prepare(src: string, type: string) {
    const ctl = new AbortController();
    abortRef.current = ctl;
    try {
      const a = await analyzeImage(src, type, aspect, ctl.signal);
      // fundo transparente vence a cor que a IA disse (ela pode ter visto o vazio como preto)
      const hint = withEdges(a.hint, a.clear);
      const framing = hint ? frameFromHint(a.img, aspect, hint) : fitAll(a.img, aspect, a.edge);
      const blob = await renderFramed(a.el, a.img, aspect, framing.state, framing.fill, type);
      if (ctl.signal.aborted) return;
      setSmart({ src, type, phase: "preview", framing, suggested: Boolean(a.hint), result: { url: URL.createObjectURL(blob), blob } });
    } catch {
      if (ctl.signal.aborted) return;
      URL.revokeObjectURL(src);
      setSmart(null);
      fail("Não foi possível abrir esta imagem. Tente outra foto (JPG ou PNG).");
    }
  }

  function remove() {
    setAsking(false);
    setUrl("");
    announceChange();
  }

  function fail(msg: string) {
    setError(msg);
    toast.error(msg);
  }

  function onFile(file: File | undefined) {
    if (ref.current) ref.current.value = "";
    if (file && !busy) take(file);
  }

  function take(file: File) {
    setError(null);
    // GIF não é recortado nem reduzido (perderia a animação); foto grande sem recorte é reduzida aqui
    const plan = uploadPlan(file, crop);
    if (plan.kind === "error") return fail(plan.message);
    if (plan.kind === "crop") {
      const src = URL.createObjectURL(file);
      setSmart({ src, type: file.type, phase: "analyzing" });
      void prepare(src, file.type);
    } else if (plan.kind === "shrink") void shrinkThenUpload(file);
    else void upload(file);
  }

  const skip = () => {
    turn.current++;
    setBusy(false);
    setError(null);
  };
  useImperativeHandle(handle, () => ({
    open: () => ref.current?.click(),
    send: (file) => {
      skip();
      take(file);
    },
    set: (to) => {
      skip();
      setUrl(to);
      announceChange();
    },
  }));

  /** foto de celular acima do limite: reduz no navegador (o servidor guardaria do mesmo tamanho) */
  async function shrinkThenUpload(file: File) {
    const mine = turn.current;
    setBusy(true);
    let blob: Blob;
    try {
      blob = await shrinkForUpload(file);
    } catch {
      if (mine !== turn.current) return;
      setBusy(false);
      return fail("Não foi possível preparar esta foto. Tente outra (JPG ou PNG).");
    }
    if (mine === turn.current) await upload(blob, fileName(blob));
  }

  /** envia a imagem; true quando deu certo */
  async function upload(file: Blob, filename?: string): Promise<boolean> {
    const mine = turn.current;
    setBusy(true);
    setError(null);
    try {
      if (file.size > MAX_UPLOAD_BYTES) throw new Error(UPLOAD_TOO_BIG);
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
              ? UPLOAD_TOO_BIG
              : res.status === 401 || res.status === 403
                ? "Sua sessão expirou. Entre de novo para enviar imagens."
                : "Não foi possível enviar a imagem. Tente de novo."),
        );
      }
      if (mine !== turn.current) return false;
      setUrl(json.url);
      announceChange();
      return true;
    } catch (e) {
      if (mine === turn.current) fail(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
      return false;
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  }

  // banner: a foto aparece na parte direita do banner, num espaço quase quadrado (moldura 4:3)
  const ratio =
    aspect === "square"
      ? "aspect-square w-28"
      : aspect === "wide"
        ? "aspect-[16/7] w-full"
        : aspect === "product"
          ? "aspect-square w-full max-w-[220px]"
          : "aspect-[4/3] w-full max-w-[240px]";

  return (
    <div className={cn("grid gap-2", className)}>
      {/* data-touch: o formulário conta como alteração só a foto enviada (ou removida), não a escolha cancelada */}
      <input ref={hiddenRef} type="hidden" name={name} value={url} data-touch="1" />
      {/* continua montada por baixo do ajuste: o Voltar do ajuste cai nela, e o seguinte fecha a prévia sem sair do formulário */}
      {smart && (
        <ImageSmartPreview
          kind={aspect}
          result={smart.result?.url ?? null}
          suggested={Boolean(smart.suggested)}
          busy={busy}
          onCancel={closeSmart}
          onAdjust={() => setSmart({ ...smart, phase: "adjust" })}
          onUse={() => {
            if (smart.result) void sendSmart(smart.result.blob);
          }}
        />
      )}
      {smart?.phase === "adjust" && (
        <ImageCropDialog
          src={smart.src}
          sourceType={smart.type}
          kind={aspect}
          initial={smart.framing?.state}
          fill={smart.framing?.fill}
          // fechar o ajuste volta para a prévia sugerida
          onCancel={() => setSmart({ ...smart, phase: "preview" })}
          // a foto enquadrada à mão volta para a prévia e já sobe
          onDone={(image) => {
            if (smart.result) URL.revokeObjectURL(smart.result.url);
            setSmart({ ...smart, phase: "preview", suggested: true, result: { url: URL.createObjectURL(image), blob: image } });
            void sendSmart(image);
          }}
        />
      )}
      {art !== undefined ? (
        <div ref={artRef} className="relative w-fit">
          <button
            type="button"
            aria-label={url ? (menu ? "Mudar a foto" : "Trocar foto") : label}
            aria-expanded={menu && url ? asking : undefined}
            onClick={() => (menu && url ? setAsking((v) => !v) : ref.current?.click())}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFile(e.dataTransfer.files?.[0]);
            }}
            className="relative block size-[76px] rounded-[18px]"
          >
            {url ? <img src={url} alt="" className="size-full rounded-[18px] bg-sunken object-cover" /> : art}
            {busy && (
              <span className="absolute inset-0 grid place-items-center rounded-[18px] bg-black/55 text-white" role="status" aria-label="Enviando foto…">
                <Loader2 className="size-5 animate-spin" />
              </span>
            )}
            <span className="absolute -bottom-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-ink text-on-ink ring-2 ring-card">
              <Camera className="size-3.5" />
            </span>
          </button>
          {asking && url && (
            <div className="absolute left-0 top-[calc(100%+10px)] z-30 grid w-44 rounded-[18px] border border-line bg-card p-1.5 shadow-pop [&_button]:flex [&_button]:h-11 [&_button]:items-center [&_button]:gap-2.5 [&_button]:rounded-[12px] [&_button]:px-3 [&_button]:text-[14.5px] [&_button]:font-medium [&_svg]:size-[17px]">
              <button
                type="button"
                className="text-ink hover:bg-hover"
                onClick={() => {
                  setAsking(false);
                  ref.current?.click();
                }}
              >
                <Camera /> Trocar foto
              </button>
              <button type="button" className="text-danger hover:bg-hover" onClick={remove}>
                <Trash2 /> Remover
              </button>
            </div>
          )}
        </div>
      ) : (
      <div
        className={cn(
          "group relative grid cursor-pointer place-items-center overflow-hidden rounded-2xl border-[.5px] border-dashed border-line-2 bg-sunken text-fg-3 transition-colors hover:border-fg-3 hover:text-fg-2",
          whole ? (url ? "w-fit max-w-full border-0!" : "h-32 w-full outline-none focus-visible:border-ink focus-visible:ring-4 focus-visible:ring-ink/10") : ratio,
        )}
        // sem o botão de texto embaixo, o próprio espaço vazio recebe o teclado
        {...(whole && !url
          ? {
              role: "button",
              tabIndex: 0,
              "aria-label": label,
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                ref.current?.click();
              },
            }
          : {})}
        onClick={() => ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files?.[0]);
        }}
      >
        {url ? (
          <img src={url} alt="" className={whole ? "block max-h-[280px] w-auto max-w-full" : "absolute inset-0 size-full object-cover"} />
        ) : (
          <span className={cn("grid justify-items-center gap-1 p-2 text-center", whole ? "text-[14px] font-medium" : "text-xs")}>
            <ImagePlus className="size-5" />
            {label}
          </span>
        )}
        {busy && (
          <span className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 bg-black/55 text-[12.5px] font-semibold text-white" role="status">
            <Loader2 className="size-5 animate-spin" />
            Enviando foto…
          </span>
        )}
      </div>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
        onInput={(e) => e.stopPropagation()}
      />
      {((art === undefined && !whole) || (url && !menu) || error) && <div className={cn("flex items-center gap-3 text-xs", whole && "text-[14px]! font-medium [&_button]:min-h-11", art !== undefined && "max-w-[92px] flex-wrap gap-y-0! pt-0.5")}>
        {art === undefined && (!whole || url) && (
          <button type="button" className="inline-flex min-h-8 items-center text-fg-2 hover:text-fg" onClick={() => ref.current?.click()}>
            {url ? "Trocar foto" : "Escolher foto"}
          </button>
        )}
        {url && !menu && (
          <button type="button" className="inline-flex min-h-8 items-center gap-1 text-danger" onClick={remove}>
            <Trash2 className="size-3" /> Remover
          </button>
        )}
        {error && <span className="text-danger">{error}</span>}
      </div>}
    </div>
  );
}
