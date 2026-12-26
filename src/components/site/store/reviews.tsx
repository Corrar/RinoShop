import { ChevronDown, Star, Store as StoreIcon } from "lucide-react";
import { cameFromCounterQr } from "@/lib/open-review";
import { relative } from "@/lib/format";
import { cn, initials } from "@/lib/utils";
import { ratingText } from "@/components/site/bits";
import { ReviewForm, type ReviewFormTarget } from "@/components/site/review-form";
import { UploadedImage } from "@/components/ui/uploaded-image";
import Link from "next/link";
import { ReportButton } from "@/components/site/report-button";
import { REVIEW_TONES } from "./review-tones";

type Review = {
  id: string;
  userId: string;
  rating: number;
  comment: string;
  reply: string | null;
  createdAt: Date;
  photoUrl: string | null;
  photoStatus: string | null;
  /** feita sem pedido no app: pelo QR code do balcão ou direto na página (loja de serviço) */
  visitKey: string | null;
  user: { name: string };
};

const VISIBLE = 6;

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function Stars({ value, className, size = "size-4" }: { value: number; className?: string; size?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-label={`${value} de 5 estrelas`} role="img">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn(size, n <= Math.round(value) ? "fill-amber text-amber" : "fill-line-2 text-line-2")} />
      ))}
    </span>
  );
}

/** Avaliações: resumo (nota + distribuição), formulário e lista */
export function StoreReviews({
  storeId,
  ratingAvg,
  ratingCount,
  dist,
  reviews,
  userId,
  isOwner,
  target,
  editing = false,
  stampOffer = false,
  loginHref,
  initialRating = 0,
  counterQr,
  open = false,
  canOrder = true,
}: {
  initialRating?: number;
  storeId: string;
  ratingAvg: number;
  ratingCount: number;
  dist: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: Review[];
  userId: string | null;
  isOwner: boolean;
  /** pedido a avaliar ou avaliação a mudar (só quem comprou avalia); null = nada */
  target: ReviewFormTarget | null;
  /** tocou em "Mudar"; sem isso, quem já avaliou não vê o formulário aberto */
  editing?: boolean;
  /** avaliar agora vale 1 selo no cartão fidelidade */
  stampOffer?: boolean;
  loginHref: string;
  /** a loja tem o QR code de avaliação do balcão */
  counterQr?: boolean;
  /** loja de serviço: avalia sem ter pedido pelo app */
  open?: boolean;
  /** a loja recebe pedido pelo app; sem isso ninguém vira "quem comprou aqui" */
  canOrder?: boolean;
}) {
  // sem pedido pelo app, só sobra o que a pessoa já pode avaliar e o QR code do balcão
  const nothing = !canOrder && !open && !isOwner && !target;
  const total = Math.max(1, Object.values(dist).reduce((a, b) => a + b, 0));
  const first = reviews.slice(0, VISIBLE);
  const rest = reviews.slice(VISIBLE);
  const positive = Math.round(((dist[5] + dist[4]) / total) * 100);

  return (
    <section id="avaliacoes" aria-labelledby="avaliacoes-titulo" className="mt-8 scroll-mt-[calc(var(--rs-header,0px)+16px)] sm:mt-10">
      <h2 id="avaliacoes-titulo" className="mb-2.5 text-[16px] sm:mb-3 sm:text-[20px] font-semibold text-ink">
        Avaliações
      </h2>

      {ratingCount === 0 ? (
        // sem avaliações: nada de "— / 5" e barras zeradas
        <div className="flex items-center gap-3 rounded-[20px] bg-card p-3.5 sm:gap-3.5 sm:rounded-[22px] sm:p-5 shadow-float">
          <span className="grid size-9 shrink-0 sm:size-11 place-items-center rounded-full bg-amber/15">
            <Star className="size-[18px] fill-amber text-amber sm:size-5" />
          </span>
          <span className="min-w-0">
            <b className="block text-[14px] font-semibold text-ink sm:text-[15px]">Ainda sem avaliações</b>
            {(open || canOrder) && (
              <span className="block text-[12.5px] text-fg-2 sm:text-[13px]">{open ? "Já foi cliente? Dê a primeira nota." : "Quem comprar aqui pode dar a primeira nota."}</span>
            )}
          </span>
        </div>
      ) : (
        <div className="grid gap-3 rounded-[20px] bg-card p-3.5 shadow-float sm:grid-cols-[200px_1fr] sm:gap-4 sm:rounded-[22px] sm:p-5">
          <div className="flex flex-col items-center justify-center text-center">
            <div className="flex items-end gap-1.5">
              <span className="text-[34px] font-bold sm:text-[48px] leading-none tracking-[-0.04em] text-ink">
                {ratingCount ? ratingText(ratingAvg) : "—"}
              </span>
              <span className="pb-0.5 text-[13px] text-fg-2 sm:pb-1 sm:text-[14px]">/ 5</span>
            </div>
            <span className="mt-1.5 inline-flex gap-0.5 sm:mt-2" role="img" aria-label={`${ratingText(ratingAvg)} de 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={cn("size-4 sm:size-[18px]", n <= Math.round(ratingAvg) ? "fill-amber text-amber" : "fill-line-2 text-line-2")} />
              ))}
            </span>
            <div className="mt-1 text-[12.5px] text-fg-2 sm:text-[13px]">
              {ratingCount} {ratingCount === 1 ? "avaliação" : "avaliações"}
            </div>
          </div>
  
          <div className="grid content-center gap-1.5 sm:gap-2">
            {([5, 4, 3, 2, 1] as const).map((n) => {
              const pct = Math.round((dist[n] / total) * 100);
              return (
                <div key={n} className="flex items-center gap-3 text-[12.5px] sm:text-[13px]">
                  <span className="inline-flex w-7 items-center gap-0.5 text-fg-2">
                    {n}
                    <Star className="size-3 fill-amber text-amber" />
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                    <div
                      className="h-full rounded-full bg-amber transition-[width] duration-700 ease-soft"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-11 whitespace-nowrap text-right tabular-nums text-fg-2">{pct}%</span>
                </div>
              );
            })}
            {ratingCount > 0 && (
              <p className="mt-1 text-[12.5px] text-fg-2 sm:mt-1.5 sm:text-[13px]">
                <b className="font-semibold text-mint">{positive}%</b> dos clientes deram 4 ou 5 estrelas
              </p>
            )}
          </div>
        </div>
      )}

      {nothing ? (
        counterQr && (
          <p className="mt-3 rounded-[14px] bg-sunken p-3.5 text-[13px] text-fg-2 sm:mt-4 sm:p-4 sm:text-[14px]">
            Comprou aqui? Aponte a câmera para o QR code de avaliação da loja.
          </p>
        )
      ) : (target?.kind !== "edit" || editing) && (
        <div className="mt-3 sm:mt-4">
          <ReviewForm
            key={target ? (target.kind === "new" ? target.orderId : JSON.stringify(target)) : "none"}
            storeId={storeId}
            target={target}
            stampOffer={stampOffer}
            loggedIn={Boolean(userId)}
            isOwner={isOwner}
            loginHref={loginHref}
            initialRating={initialRating}
            counterQr={counterQr}
            open={open}
          />
        </div>
      )}

      {reviews.length > 0 && (
        <>
          <ul className="mt-3 grid sm:mt-4 gap-x-8 md:grid-cols-2">
            {first.map((r) => (
              <ReviewItem key={r.id} r={r} mine={r.userId === userId} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="group mt-2.5">
              <summary className="hit relative mx-auto flex h-9 w-fit cursor-pointer list-none items-center gap-1.5 rounded-full bg-card px-4 text-[13px] sm:h-10 sm:px-5 sm:text-[14px] font-medium text-ink shadow-float transition-shadow hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)] group-open:hidden [&::-webkit-details-marker]:hidden">
                Ver mais {rest.length} {rest.length === 1 ? "avaliação" : "avaliações"} <ChevronDown className="size-4" />
              </summary>
              <ul className="grid gap-x-8 md:grid-cols-2">
                {rest.map((r) => (
                  <ReviewItem key={r.id} r={r} mine={r.userId === userId} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function ReviewItem({ r, mine }: { r: Review; mine: boolean }) {
  const first = r.user.name.split(" ")[0] || "Cliente";
  const tone = REVIEW_TONES[hash(r.user.name) % REVIEW_TONES.length];
  return (
    <li className="flex gap-2.5 py-2 sm:gap-3 sm:py-2.5">
      <span
        className="theme-light mt-5 grid size-8 shrink-0 place-items-center rounded-full text-[13px] sm:size-9 sm:text-[14px] font-semibold text-ink"
        style={{ background: tone.avatar }}
        aria-hidden
      >
        {initials(r.user.name.trim() || first)[0]}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-x-2 pl-1 text-[12px] leading-tight sm:text-[12.5px]">
          <b className={cn("font-semibold", tone.name)}>
            {first}
            {mine && <span className="ml-1 font-normal text-fg-2">(você)</span>}
          </b>
          <Stars value={r.rating} size="size-3" />
          <span className="text-fg-3">
            {relative(r.createdAt)}
            {cameFromCounterQr(r.visitKey) && " · Avaliou na loja"}
          </span>
          {mine && (
            <Link href={`?mudar=${r.id}#avaliacoes`} className="hit relative ml-auto min-h-6 text-[12px] font-medium text-fg-2 underline underline-offset-2">
              Mudar
            </Link>
          )}
          {!mine && <ReportButton target="REVIEW" id={r.id} className="hit relative ml-auto min-h-6 text-[12px]" />}
        </div>
        {/* comentário num balão cinza, como as mensagens do chat */}
        <p
          className={cn(
            "w-fit max-w-full whitespace-pre-line rounded-[18px] bg-sunken px-3.5 py-2 leading-relaxed sm:rounded-[20px] sm:px-4 sm:py-2.5",
            r.comment ? "text-[13px] text-fg sm:text-[14.5px]" : "text-[12.5px] text-fg-2 sm:text-[13.5px]",
          )}
        >
          {r.comment || "Avaliou sem comentar."}
        </p>
        {r.photoUrl && (r.photoStatus === "OK" || mine) && (
          <div className="mt-2 flex items-end gap-2 pl-1">
            <a
              href={r.photoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir a foto de ${first}`}
              className="relative block size-24 shrink-0 overflow-hidden rounded-[18px] sm:size-28 bg-sunken"
            >
              <UploadedImage src={r.photoUrl} alt={`Foto enviada por ${first}`} sizes="112px" className="object-cover" />
            </a>
            {r.photoStatus !== "OK" && <span className="text-[12px] leading-snug text-fg-3">Foto em conferência: por enquanto só você vê.</span>}
          </div>
        )}
        {r.reply && (
          <div className="mt-2 pl-4">
            <div className="mb-1 flex items-center gap-1.5 pl-1 text-[12px] font-semibold text-coral sm:text-[12.5px]">
              <StoreIcon className="size-3.5" /> Resposta da loja
            </div>
            <p className="w-fit max-w-full whitespace-pre-line rounded-[18px] bg-card px-3.5 py-2 text-[13px] leading-relaxed text-fg sm:rounded-[20px] sm:px-4 sm:py-2.5 sm:text-[14px] shadow-float">{r.reply}</p>
          </div>
        )}
      </div>
    </li>
  );
}
