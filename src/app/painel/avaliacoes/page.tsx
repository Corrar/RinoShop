import type { Metadata } from "next";
import Link from "next/link";
import { cameFromCounterQr } from "@/lib/open-review";
import { CheckCheck, ChevronRight, MessageSquareText, QrCode, Star } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { percent, relative } from "@/lib/format";
import { cn, initials } from "@/lib/utils";
import { replyProgress, waitsReply } from "@/lib/review-replies";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { TagPill } from "@/app/(site)/perfil/parts";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ReplyForm } from "@/components/painel/reply-form";
import { ReportButton } from "@/components/site/report-button";
import { replyReview } from "./actions";

export const metadata: Metadata = { title: "Avaliações" };

type Review = Awaited<ReturnType<typeof loadReviews>>[number];

function loadReviews(storeId: string) {
  return db.review.findMany({
    // oculta pela moderação já saiu do ar
    where: { storeId, hiddenAt: null },
    include: { user: { select: { name: true } }, order: { select: { number: true } } },
    orderBy: { createdAt: "desc" },
  });
}

const FILTERS = [
  { key: "todas", label: "Todas", test: () => true },
  { key: "sem-resposta", label: "Sem resposta", test: waitsReply },
  { key: "criticas", label: "Notas baixas", test: (r: Review) => r.rating <= 3 },
  { key: "comentarios", label: "Com comentário", test: (r: Review) => r.comment.trim().length > 0 },
] as const;

function Stars({ value, size = "sm" }: { value: number; size?: "sm" | "lg" }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value.toFixed(1).replace(".", ",")} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(size === "lg" ? "size-5" : "size-4", i <= Math.round(value) ? "fill-amber text-amber" : "fill-sunken text-line-2")}
        />
      ))}
    </span>
  );
}

export default async function AvaliacoesPage({ searchParams }: PageProps<"/painel/avaliacoes">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const reviews = await loadReviews(store.id);

  const total = reviews.length;
  const avg = total ? reviews.reduce((s, r) => s + r.rating, 0) / total : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }));
  const maxCount = Math.max(1, ...dist.map((d) => d.count));
  // mesma conta do menu, do início e do filtro "Sem resposta"
  const { answered, waiting: unanswered, toAnswer } = replyProgress(reviews);

  const filterKey = FILTERS.some((f) => f.key === sp.filtro) ? String(sp.filtro) : "todas";
  const filter = FILTERS.find((f) => f.key === filterKey)!;
  const shown = reviews.filter(filter.test);
  const href = (key: string) => (key === "todas" ? "/painel/avaliacoes" : `/painel/avaliacoes?filtro=${key}`);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Reputação"
        title="Avaliações"
        description="O que os clientes dizem da sua loja. Responder mostra cuidado e ajuda quem ainda está em dúvida."
      />

      {total === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
          <span className="grid size-14 place-items-center rounded-full border-[1.5px] border-ink text-ink">
            <Star className="size-6" />
          </span>
          <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-ink">Nenhuma avaliação ainda</p>
          <p className="max-w-sm text-[14.5px] leading-relaxed text-fg-2">
            Imprima o QR code de avaliação e deixe no balcão: quem comprou na loja aponta a câmera e já dá a nota. Quem pede pelo app avalia
            quando o pedido é concluído.
          </p>
          <Link
            href="/painel/divulgar#avaliacao"
            className="mt-4 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98]"
          >
            <QrCode className="size-[18px]" />
            Pegar meu QR code
          </Link>
        </section>
      ) : (
        <>
          {/* nota + distribuição */}
          <section className={cn(SURFACE, "grid gap-6 p-5 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-center sm:gap-8 sm:p-7")}>
            <div className="grid gap-2">
              <p className="text-[13px] font-medium text-fg-2">Nota média</p>
              <p className="text-[56px] font-bold leading-none tracking-[-0.04em] text-ink tabular-nums">
                {avg.toFixed(1).replace(".", ",")}
              </p>
              <Stars value={avg} size="lg" />
              <p className="text-[13px] text-fg-3">
                {total} {total === 1 ? "avaliação" : "avaliações"}
              </p>
            </div>
            <ul className="grid gap-2.5" aria-label="Distribuição das notas">
              {dist.map(({ n, count }) => (
                <li key={n} className="grid grid-cols-[32px_minmax(0,1fr)_32px] items-center gap-3 text-[13px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-ink tabular-nums">
                    {n} <Star className="size-3.5 fill-amber text-amber" />
                  </span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-sunken">
                    <span
                      className={cn("block h-full rounded-full", n >= 4 ? "bg-ink" : n === 3 ? "bg-ink/50" : "bg-coral")}
                      style={{ width: `${(count / maxCount) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-medium text-fg-2 tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* respostas */}
          <section className={cn(SURFACE, "flex items-center gap-4 p-4 sm:p-5")}>
            <span
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px]",
                unanswered ? "border-ink text-ink" : "border-line-2 text-fg-2",
              )}
            >
              {unanswered ? <MessageSquareText className="size-[18px]" /> : <CheckCheck className="size-[18px]" />}
            </span>
            <div className="grid min-w-0 flex-1 gap-2">
              <p className="text-[15px] font-semibold leading-snug text-ink">
                {unanswered
                  ? `${unanswered} ${unanswered === 1 ? "avaliação espera" : "avaliações esperam"} sua resposta`
                  : toAnswer
                    ? "Você respondeu todos os comentários"
                    : "Nenhum comentário para responder ainda"}
              </p>
              {toAnswer > 0 && (
                <div className="flex items-center gap-3">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${(answered / toAnswer) * 100}%` }} />
                  </span>
                  <span className="shrink-0 text-[12.5px] font-medium text-fg-2 tabular-nums">{percent(answered / toAnswer)} respondidas</span>
                </div>
              )}
            </div>
            {unanswered > 0 && filterKey !== "sem-resposta" && (
              <Link
                href={href("sem-resposta")}
                className="hidden h-10 shrink-0 items-center rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-opacity hover:opacity-90 sm:inline-flex"
              >
                Responder agora
              </Link>
            )}
          </section>

          <Link
            href="/painel/divulgar#avaliacao"
            className={cn(SURFACE, "flex items-center gap-4 p-4 transition-shadow hover:shadow-pop sm:p-5")}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
              <QrCode className="size-[18px]" />
            </span>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="text-[15px] font-semibold leading-snug text-ink">QR code de avaliação para o balcão</span>
              <span className="text-[13.5px] leading-snug text-fg-2">Quem compra na loja aponta a câmera e já dá a nota. Imprima o seu.</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
          </Link>

          {/* filtros */}
          <nav aria-label="Filtrar avaliações" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:px-0">
            {FILTERS.map((f) => {
              const count = reviews.filter(f.test).length;
              const active = f.key === filterKey;
              return (
                <Link
                  key={f.key}
                  href={href(f.key)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition-colors",
                    active ? "bg-ink text-on-ink" : "bg-card text-fg-2 shadow-float hover:text-ink",
                  )}
                >
                  {f.label}
                  <span className={cn("text-[12.5px] tabular-nums", active ? "text-on-ink/60" : "text-fg-3")}>{count}</span>
                </Link>
              );
            })}
          </nav>

          {shown.length === 0 ? (
            <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
              <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
                <CheckCheck className="size-5" />
              </span>
              <p className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">
                {filterKey === "sem-resposta" ? "Tudo respondido" : "Nada por aqui"}
              </p>
              <p className="max-w-sm text-[14px] text-fg-2">
                {filterKey === "sem-resposta"
                  ? "Nenhum comentário espera sua resposta. Seus clientes notam esse cuidado."
                  : "Nenhuma avaliação neste filtro."}
              </p>
              <Link
                href="/painel/avaliacoes"
                className="mt-3 inline-flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[14.5px] font-semibold text-ink hover:bg-sunken/60"
              >
                Ver todas
              </Link>
            </section>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {shown.map((r) => (
                <ReviewCard key={r.id} review={r} storeName={store.name} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function ReviewCard({ review: r, storeName }: { review: Review; storeName: string }) {
  const first = r.user.name.split(" ")[0];
  return (
    <li className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-6")}>
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-[15px] font-bold text-ink">
          {initials(r.user.name)[0]}
        </span>
        <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{first}</p>
            {waitsReply(r) && <TagPill size="sm">Sem resposta</TagPill>}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Stars value={r.rating} />
            <span className="text-[13px] text-fg-3">
              {relative(r.createdAt)}
              {r.order?.number && ` · pedido #${r.order.number}`}
              {r.visitKey && (cameFromCounterQr(r.visitKey) ? " · pelo QR code da loja" : " · sem pedido no app")}
              {r.editedAt && " · editada"}
            </span>
          </div>
        </div>
        {/* ofensa, dados pessoais, avaliação falsa: o admin analisa e pode tirar do ar */}
        <ReportButton target="REVIEW" id={r.id} className="shrink-0" />
      </div>
      {r.comment.trim() ? (
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-fg">{r.comment}</p>
      ) : (
        <p className="text-[13.5px] text-fg-3">Avaliou sem deixar comentário.</p>
      )}
      {/* foto só aparece depois de conferida (igual à página da loja) */}
      {r.photoUrl && r.photoStatus === "OK" && (
        <a
          href={r.photoUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir a foto de ${first}`}
          className="relative block size-28 overflow-hidden rounded-[18px] bg-sunken"
        >
          <UploadedImage src={r.photoUrl} alt={`Foto enviada por ${first}`} sizes="112px" className="object-cover" />
        </a>
      )}
      <ReplyForm reply={r.reply} storeName={storeName} action={replyReview.bind(null, r.id)} />
    </li>
  );
}
