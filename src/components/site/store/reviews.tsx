import { ChevronDown, MessageSquareText, Star, Store as StoreIcon } from "lucide-react";
import { relative } from "@/lib/format";
import { VIVID } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { ratingText } from "@/components/site/bits";
import { ReviewForm } from "@/components/site/review-form";

type Review = {
  id: string;
  userId: string;
  rating: number;
  comment: string;
  reply: string | null;
  createdAt: Date;
  user: { name: string };
};

const AVATAR = [VIVID.amber, VIVID.lavender, VIVID.sky, "#9BE3C5", "#FFB3C7", VIVID.bone];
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
        <Star key={n} className={cn(size, n <= Math.round(value) ? "fill-amber text-amber" : "text-fg-3/35")} />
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
  loginHref,
}: {
  storeId: string;
  ratingAvg: number;
  ratingCount: number;
  dist: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: Review[];
  userId: string | null;
  isOwner: boolean;
  loginHref: string;
}) {
  const total = Math.max(1, Object.values(dist).reduce((a, b) => a + b, 0));
  const myReview = userId ? reviews.find((r) => r.userId === userId) : undefined;
  const first = reviews.slice(0, VISIBLE);
  const rest = reviews.slice(VISIBLE);
  const positive = Math.round(((dist[5] + dist[4]) / total) * 100);

  return (
    <section id="avaliacoes" aria-labelledby="avaliacoes-titulo" className="mt-14 scroll-mt-[calc(var(--rs-header,64px)+16px)]">
      <h2 id="avaliacoes-titulo" className="mb-4 flex items-center gap-2 font-display text-[26px] font-bold tracking-[-0.045em] sm:text-[30px]">
        <MessageSquareText className="size-5 text-lavender" /> Avaliações
      </h2>

      <div className="grid gap-3 rounded-[28px] border-[.5px] border-line-2 bg-card p-3 shadow-mat sm:grid-cols-[220px_1fr] sm:p-3.5">
        <div className="relative overflow-hidden rounded-[22px] bg-amber p-5 text-ink shadow-vivid">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[.14em] opacity-70">Nota da loja</div>
          <div className="mt-3 flex items-end gap-2">
            <span className="font-display text-[58px] font-bold leading-[.85] tracking-[-0.06em]">
              {ratingCount ? ratingText(ratingAvg) : "—"}
            </span>
            <span className="pb-1 text-[13px] font-semibold opacity-60">/ 5</span>
          </div>
          <span className="mt-3 inline-flex gap-0.5" role="img" aria-label={`${ratingText(ratingAvg)} de 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className={cn("size-[18px]", n <= Math.round(ratingAvg) ? "fill-ink text-ink" : "text-ink/25")} />
            ))}
          </span>
          <div className="mt-1.5 text-[12.5px] font-medium opacity-70">
            {ratingCount} {ratingCount === 1 ? "avaliação" : "avaliações"}
          </div>
          <Star aria-hidden className="absolute -bottom-6 -right-6 size-28 rotate-12 fill-ink/[.06] text-transparent" />
        </div>

        <div className="grid content-center gap-2 px-2 py-2 sm:px-4">
          {([5, 4, 3, 2, 1] as const).map((n) => {
            const pct = Math.round((dist[n] / total) * 100);
            return (
              <div key={n} className="flex items-center gap-3 text-[12.5px]">
                <span className="inline-flex w-7 items-center gap-0.5 font-mono text-fg-2">
                  {n}
                  <Star className="size-3 fill-fg-3 text-fg-3" />
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                  <div
                    className="h-full rounded-full bg-amber transition-[width] duration-700 ease-soft"
                    style={{ width: `${pct}%`, opacity: 0.45 + n * 0.11 }}
                  />
                </div>
                <span className="w-9 text-right font-mono tabular-nums text-fg-3">{pct}%</span>
              </div>
            );
          })}
          {ratingCount > 0 && (
            <p className="mt-1.5 text-[12.5px] text-fg-3">
              <b className="font-semibold text-mint">{positive}%</b> dos clientes deram 4 ou 5 estrelas
            </p>
          )}
        </div>
      </div>

      <div className="mt-4">
        <ReviewForm
          key={myReview ? `${myReview.rating}-${myReview.comment}` : "new"}
          storeId={storeId}
          existing={myReview ? { rating: myReview.rating, comment: myReview.comment } : null}
          loggedIn={Boolean(userId)}
          isOwner={isOwner}
          loginHref={loginHref}
        />
      </div>

      {reviews.length > 0 && (
        <>
          <ul className="mt-4 grid gap-2.5 md:grid-cols-2">
            {first.map((r) => (
              <ReviewItem key={r.id} r={r} mine={r.userId === userId} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="group mt-2.5">
              <summary className="mx-auto flex h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-full border-[.5px] border-line-2 px-5 text-[13.5px] font-semibold text-fg-2 transition-colors hover:bg-hover hover:text-fg group-open:hidden [&::-webkit-details-marker]:hidden">
                Ver mais {rest.length} {rest.length === 1 ? "avaliação" : "avaliações"} <ChevronDown className="size-4" />
              </summary>
              <ul className="grid gap-2.5 md:grid-cols-2">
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
  return (
    <li className="flex flex-col rounded-[22px] border-[.5px] border-line bg-card p-4">
      <div className="flex items-center gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-full font-display text-[15px] font-bold text-ink shadow-[inset_0_1px_0_rgb(255_255_255/.45)]"
          style={{ background: AVATAR[hash(r.user.name) % AVATAR.length] }}
          aria-hidden
        >
          {first.slice(0, 1).toUpperCase()}
        </span>
        <div className="grid min-w-0 flex-1 leading-tight">
          <b className="truncate text-[14px] font-semibold">
            {first}
            {mine && <span className="ml-1.5 text-[11.5px] font-medium text-fg-3">(você)</span>}
          </b>
          <span className="text-[12px] text-fg-3">{relative(r.createdAt)}</span>
        </div>
        <Stars value={r.rating} size="size-3.5" />
      </div>
      {r.comment ? (
        <p className="mt-3 text-[14px] leading-relaxed text-fg-2">{r.comment}</p>
      ) : (
        <p className="mt-3 text-[13px] italic text-fg-3">Avaliou sem comentar.</p>
      )}
      {r.reply && (
        <div className="mt-3 rounded-2xl border-l-2 border-coral/60 bg-sunken p-3 text-[13px]">
          <div className="eyebrow mb-1 flex items-center gap-1.5 !text-[10px]">
            <StoreIcon className="size-3" /> Resposta da loja
          </div>
          <p className="text-fg-2">{r.reply}</p>
        </div>
      )}
    </li>
  );
}
