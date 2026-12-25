"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Camera, Loader2, ShoppingBag, Stamp, Star, X } from "lucide-react";
import { submitReview, type ReviewState } from "@/app/(site)/loja/[slug]/actions";
import { Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { shrinkForUpload } from "@/lib/image-render";
import { uploadPlan } from "@/lib/upload-limits";
import { safeAction } from "@/lib/safe-action";
import { toast } from "@/components/ui/toast";

const safeSubmitReview = safeAction(async (prev: ReviewState, fd: FormData) => {
  const r = await submitReview(prev, fd);
  // publicada, o formulário já troca de assunto: a mensagem sai no aviso
  if (r?.ok && r.message) toast.success(r.message);
  return r;
});

export type ReviewFormTarget =
  | { kind: "new"; orderId: string; number: number | null; doneAt: Date; tz?: StoreZone }
  /** pelo QR code do balcão, sem pedido no app */
  | { kind: "visit"; code: string }
  /** loja de serviço: sem pedido e sem QR code */
  | { kind: "open" }
  | { kind: "edit"; reviewId: string; number: number | null; rating: number; comment: string; photoUrl: string | null; photoStatus: string | null };

const LABELS = ["", "Ruim", "Poderia melhorar", "Bom", "Muito bom", "Excelente!"];

export function ReviewForm({
  storeId,
  target,
  stampOffer = false,
  loggedIn,
  isOwner,
  loginHref,
  initialRating = 0,
  doneHref,
  counterQr = false,
  open = false,
}: {
  storeId: string;
  /** pedido a avaliar ou avaliação a mudar; null = ainda não comprou aqui */
  target: ReviewFormTarget | null;
  /** avaliar este pedido vale 1 selo no cartão fidelidade */
  stampOffer?: boolean;
  loggedIn: boolean;
  isOwner: boolean;
  loginHref: string;
  /** nota já escolhida em "Meus pedidos" (?nota=) */
  initialRating?: number;
  /** para onde ir depois de publicar ou mudar (padrão: fica na mesma página) */
  doneHref?: string;
  /** a loja tem o QR code de avaliação do balcão */
  counterQr?: boolean;
  /** loja de serviço: qualquer cliente com conta avalia, sem pedido */
  open?: boolean;
}) {
  const router = useRouter();
  const existing = target?.kind === "edit" ? target : null;
  const [state, action] = useActionState<ReviewState, FormData>(async (prev, fd) => {
    const r = await safeSubmitReview(prev, fd);
    if (r?.ok && doneHref) router.replace(doneHref, { scroll: false });
    return r;
  }, null);
  const [comment, setComment] = useState(existing?.comment ?? "");
  const photo = usePhoto(existing?.photoUrl ?? null);
  const [rating, setRating] = useState(existing?.rating ?? initialRating);
  const [hover, setHover] = useState(0);
  const shown = hover || rating;

  if (!loggedIn) {
    return (
      <div className="flex flex-col items-start gap-2.5 rounded-[18px] bg-card p-3.5 sm:gap-3 sm:p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[15px] font-semibold text-ink sm:text-[16px]">{open ? "Já foi cliente aqui?" : "Já comprou aqui?"}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-fg-2 sm:mt-0 sm:text-[14px] sm:leading-normal">
            {open ? "Entre na sua conta e conte como foi. Não precisa ter pedido pelo app." : "Entre na conta em que você fez o pedido para deixar sua avaliação."}
          </p>
        </div>
        <Link
          href={loginHref}
          className="hit relative inline-flex h-9 items-center rounded-full bg-coral px-4 text-[13px] sm:h-11 sm:px-5 sm:text-[14px] font-semibold text-white transition-colors hover:brightness-95"
        >
          Entrar para avaliar
        </Link>
      </div>
    );
  }
  if (isOwner) {
    return (
      <p className="rounded-[14px] bg-sunken p-3.5 text-[13px] text-fg-2 sm:p-4 sm:text-[14px]">
        Esta é a sua loja — as avaliações são feitas pelos clientes. Responda pelo painel do lojista.
      </p>
    );
  }

  if (!target && open) {
    return (
      <p className="rounded-[14px] bg-sunken p-3.5 text-[13px] text-fg-2 sm:p-4 sm:text-[14px]">
        Esta conta não pode avaliar esta loja: ou faz parte da equipe, ou teve uma avaliação tirada do ar.
      </p>
    );
  }

  if (!target) {
    return (
      <div className="flex items-center gap-3 rounded-[18px] bg-card p-3.5 shadow-float sm:p-4">
        <span className="grid size-9 shrink-0 sm:size-11 place-items-center rounded-full bg-sunken" aria-hidden>
          <ShoppingBag className="size-[18px] text-fg-2 sm:size-5" strokeWidth={2.2} />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-tight text-ink sm:text-[16px]">Avalie depois do seu pedido</p>
          <p className="mt-0.5 text-[13px] leading-snug sm:text-[14px] text-fg-2">
            {counterQr
              ? "Só quem comprou aqui avalia. Comprou no balcão? Aponte a câmera para o QR code de avaliação da loja."
              : "Só quem comprou aqui pelo Vitraa avalia. Assim a nota é de cliente de verdade."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <form
      action={(fd) => {
        photo.fill(fd);
        action(fd);
      }}
      data-flash={!existing && initialRating > 0 ? "true" : undefined}
      className="grid gap-2.5 rounded-[18px] bg-card p-3.5 shadow-float sm:gap-3 sm:p-4"
    >
      <input type="hidden" name="storeId" value={storeId} />
      {target.kind === "new" ? (
        <input type="hidden" name="orderId" value={target.orderId} />
      ) : target.kind === "visit" ? (
        <input type="hidden" name="visit" value={target.code} />
      ) : target.kind === "open" ? (
        <input type="hidden" name="open" value="1" />
      ) : (
        <input type="hidden" name="reviewId" value={target.reviewId} />
      )}
      <input type="hidden" name="rating" value={rating || ""} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-semibold text-ink sm:text-[16px]">
          {existing ? "Mude sua avaliação" : target.kind === "visit" ? "Como foi na loja?" : target.kind === "open" ? "Como foi o atendimento?" : "Como foi seu pedido?"}
          {target.kind !== "visit" && target.kind !== "open" && (target.number || target.kind === "new") && (
            <span className="block text-[12.5px] font-normal sm:text-[13px] text-fg-2">
              {target.number ? `Pedido #${target.number}` : "Pedido"}
              {target.kind === "new" && ` · ${date(target.doneAt, { day: "numeric", month: "long", timeZone: target.tz ?? DEFAULT_ZONE })}`}
            </span>
          )}
        </p>
        <span className="text-[13px] font-medium text-[#865C00]">{LABELS[shown]}</span>
      </div>
      {stampOffer && (
        <p className="flex items-center gap-2 rounded-[14px] bg-coral-soft px-3 py-2 text-[12.5px] sm:text-[13.5px] font-medium leading-snug text-coral">
          <Stamp className="size-4 shrink-0" aria-hidden /> Avalie e ganhe 1 selo no cartão fidelidade. Vale qualquer nota.
        </p>
      )}
      <div className="flex gap-1" role="radiogroup" aria-label="Nota" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onClick={() => setRating(n)}
            className="grid size-10 place-items-center rounded-[8px] transition-transform duration-200 ease-spring hover:scale-110 active:scale-90"
          >
            <Star className={cn("size-6 transition-colors sm:size-7", n <= shown ? "fill-amber text-amber" : "fill-line-2 text-line-2")} />
          </button>
        ))}
      </div>
      {state?.errors?.rating && <p className="text-xs text-danger">{state.errors.rating[0]}</p>}
      <Textarea
        name="comment"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={600}
        placeholder={target.kind === "open" || open ? "Conte como foi o atendimento, o resultado, o lugar… (opcional)" : target.kind === "visit" ? "Conte como foi o atendimento, o produto, o lugar… (opcional)" : "Conte como foi o atendimento, o produto, a entrega… (opcional)"}
        className="min-h-20"
      />
      <PhotoField photo={photo} pending={existing?.photoStatus === "PENDING"} />
      <FormMessage state={state?.ok ? null : state} />
      <SubmitButton className="hit relative justify-self-start" pendingText="Enviando…" disabled={!rating || photo.busy}>
        {existing ? "Atualizar avaliação" : "Publicar avaliação"}
      </SubmitButton>
    </form>
  );
}

type Photo = ReturnType<typeof usePhoto>;

/** Foto da avaliação: reduzida no aparelho antes de subir (o servidor também tira a localização) */
function usePhoto(saved: string | null) {
  const [file, setFile] = useState<{ blob: Blob; url: string } | null>(null);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = file?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  return {
    busy,
    error,
    preview: file?.url ?? (removed ? null : saved),
    /** foto já publicada antes (sem troca) */
    isSaved: !file && !removed && Boolean(saved),
    async pick(f: File) {
      setError(null);
      const plan = uploadPlan(f, false);
      if (plan.kind === "error") return setError(plan.message);
      setBusy(true);
      try {
        // GIF sobe como está; o resto fica leve para a internet do celular
        const blob = f.type === "image/gif" ? f : await shrinkForUpload(f);
        setFile({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setError("Não conseguimos abrir esta imagem. Tente outra foto.");
      } finally {
        setBusy(false);
      }
    },
    clear() {
      setFile(null);
      setRemoved(true);
      setError(null);
    },
    fill(fd: FormData) {
      if (file) fd.set("photo", file.blob, "foto");
      else if (removed && saved) fd.set("removePhoto", "1");
    },
  };
}

function PhotoField({ photo, pending }: { photo: Photo; pending: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-1.5">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void photo.pick(f);
        }}
      />
      {photo.preview ? (
        <div className="flex items-end gap-3">
          <span className="relative block size-20 sm:size-24 overflow-hidden rounded-[16px] bg-sunken">
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
            <img src={photo.preview} alt="Sua foto" className="size-full object-cover" />
            <button
              type="button"
              onClick={photo.clear}
              aria-label="Tirar a foto"
              className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-black/60 text-white"
            >
              <X className="size-4" />
            </button>
          </span>
          <button type="button" onClick={() => input.current?.click()} className="min-h-11 text-[13px] sm:min-h-10 sm:text-[13.5px] font-medium text-ink underline underline-offset-2">
            Trocar foto
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={photo.busy}
          className="hit press relative inline-flex h-9 w-fit items-center gap-2 rounded-full bg-sunken px-3.5 text-[13px] sm:h-11 sm:px-4 sm:text-[14px] font-semibold text-ink hover:bg-raised disabled:opacity-60"
        >
          {photo.busy ? <Loader2 className="size-4 animate-spin sm:size-[18px]" /> : <Camera className="size-4 sm:size-[18px]" />}
          {photo.busy ? "Abrindo a foto…" : "Pôr uma foto"}
        </button>
      )}
      {photo.error && <p className="text-xs text-danger">{photo.error}</p>}
      {photo.preview && (
        <p className="text-[12px] leading-snug text-fg-3">
          {photo.isSaved && !pending ? "Sua foto aparece na página da loja." : "A foto passa por uma conferência rápida antes de aparecer para todos."}
        </p>
      )}
    </div>
  );
}
