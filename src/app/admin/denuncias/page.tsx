import type { Metadata } from "next";
import Link from "next/link";
import { Flag, Star } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { listReports, type ReportRow } from "@/lib/reports";
import { reportReasonLabel } from "@/lib/report-reasons";
import { relative } from "@/lib/format";
import { cleanPhotos } from "@/lib/piece-photos";
import { cn } from "@/lib/utils";
import { ActionButton } from "@/components/admin/action-form";
import { resolutionLabel, SHOP_STATUS, storeAppHref } from "@/components/admin/texts";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { listPendingPhotos } from "@/lib/review-photo/server";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { dismissReport, hideReportedReview, publishReviewPhoto, removeReviewPhoto, restoreReportedReview, suspendReportedStore } from "./actions";

export const metadata: Metadata = { title: "Denúncias" };

function who(r: ReportRow) {
  if (!r.reporter) return "Visitante sem conta";
  const role = r.reporter.role === "MERCHANT" ? " (lojista)" : r.reporter.role === "ADMIN" ? " (admin)" : "";
  return `${r.reporter.name}${role} · ${r.reporter.email}`;
}

export default async function ReportsPage() {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const [{ open, resolved }, photos] = await Promise.all([listReports(), listPendingPhotos()]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <PageHeader
        eyebrow="Moderação"
        emoji="🚩"
        title="Denúncias"
        description="Avaliações, itens e lojas que clientes, visitantes e lojistas denunciaram pelo app. Oculte a avaliação ou suspenda a loja quando quebrar as regras; para tirar só um item, fale com a loja. Se não houver problema, marque como resolvida."
      />

      {photos.length > 0 && (
        <section className="grid gap-3" aria-labelledby="fotos">
          <h2 id="fotos" className="flex items-center gap-2 text-[17px] font-semibold text-ink">
            Fotos para conferir <Badge tone="coral">{photos.length}</Badge>
          </h2>
          <ul className="grid gap-3">
            {photos.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-4 rounded-[22px] bg-card p-5 shadow-float">
                <ReviewPhoto url={r.photoUrl!} />
                <div className="grid min-w-0 flex-1 basis-56 gap-2">
                  <p className="text-[13px] text-fg-2">
                    <b className="font-semibold text-ink">{r.user.name}</b> em{" "}
                    <Link href={`/admin/lojas/${r.store.id}`} className="font-medium text-ink underline underline-offset-2">
                      {r.store.name}
                    </Link>{" "}
                    · {r.rating} de 5 · {relative(r.createdAt)}
                  </p>
                  <p className="whitespace-pre-line text-[14px] leading-relaxed text-fg">{r.comment || "Avaliou sem comentar."}</p>
                  <div className="flex flex-wrap gap-2">
                    <ActionButton action={publishReviewPhoto} fields={{ id: r.id, photoUrl: r.photoUrl }} variant="ink" className="rounded-full">
                      Publicar foto
                    </ActionButton>
                    <ActionButton action={removeReviewPhoto} fields={{ id: r.id, photoUrl: r.photoUrl }} variant="outline" confirm="Apagar esta foto?" confirmLabel="Apagar" className="rounded-full">
                      Apagar foto
                    </ActionButton>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-3" aria-labelledby="abertas">
        <h2 id="abertas" className="flex items-center gap-2 text-[17px] font-semibold text-ink">
          Abertas <Badge tone={open.length ? "coral" : "neutral"}>{open.length}</Badge>
        </h2>
        {open.length === 0 ? (
          <EmptyState icon={<Flag />} title="Nenhuma denúncia aberta" description="Quando alguém denunciar uma avaliação, um item ou uma loja, a denúncia aparece aqui." />
        ) : (
          <ul className="grid gap-3">
            {open.map((r) => (
              <ReportCard key={r.id} r={r} />
            ))}
          </ul>
        )}
      </section>

      {resolved.length > 0 && (
        <section className="grid gap-3" aria-labelledby="resolvidas">
          <h2 id="resolvidas" className="text-[17px] font-semibold text-ink">
            Resolvidas há pouco
          </h2>
          <ul className="grid gap-3">
            {resolved.map((r) => (
              <ReportCard key={r.id} r={r} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const TARGET = {
  REVIEW: { label: "Avaliação", tone: "amber" },
  PRODUCT: { label: "Item", tone: "sky" },
  STORE: { label: "Loja", tone: "lavender" },
} as const;

function ReviewPhoto({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Abrir a foto" className="relative block size-32 shrink-0 overflow-hidden rounded-2xl bg-sunken">
      <UploadedImage src={url} alt="Foto enviada na avaliação" sizes="128px" className="object-cover" />
    </a>
  );
}

function ReportCard({ r }: { r: ReportRow }) {
  const isOpen = r.status === "OPEN";
  const review = r.review;
  const appHref = storeAppHref(r.store);
  const target = TARGET[r.target as keyof typeof TARGET] ?? TARGET.STORE;
  // peça ou serviço com várias fotos: a denúncia pode ser de qualquer uma
  const shots = cleanPhotos(r.product?.photos, r.product?.imageUrl);
  return (
    <li className={cn("grid gap-3 rounded-[22px] bg-card p-5 shadow-float", !isOpen && "opacity-80")}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <Badge tone={target.tone}>{target.label}</Badge>
        <b className="font-semibold text-ink">{reportReasonLabel(r.reason)}</b>
        <span className="text-fg-3">· {relative(r.createdAt)}</span>
        {!isOpen && r.resolution && <Badge tone="mint">{resolutionLabel(r)}</Badge>}
      </div>
      {r.details && <p className="rounded-2xl bg-sunken px-4 py-2.5 text-[14px] leading-relaxed text-ink">“{r.details}”</p>}
      <p className="text-[12.5px] text-fg-2">Denunciado por {who(r)}</p>

      {review ? (
        <div className="rounded-2xl border border-line p-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <b className="font-semibold text-ink">{review.user.name}</b>
            <span className="inline-flex items-center gap-0.5 text-ink" aria-label={`${review.rating} de 5 estrelas`}>
              {review.rating} <Star className="size-3.5 fill-amber text-amber" aria-hidden />
            </span>
            <span className="text-fg-3">em</span>
            <Link href={`/admin/lojas/${r.store.id}`} className="font-medium text-ink underline underline-offset-2">
              {r.store.name}
            </Link>
            {review.hiddenAt && <Badge tone="danger">Oculta</Badge>}
          </div>
          <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-fg">{review.comment || "Avaliou sem comentar."}</p>
          {review.photoUrl && (
            <div className="mt-2.5">
              <ReviewPhoto url={review.photoUrl} />
            </div>
          )}
        </div>
      ) : r.target === "PRODUCT" ? (
        <div className="flex items-start gap-3.5 rounded-2xl border border-line p-4">
          {r.product?.imageUrl && (
            <span className="relative block size-16 shrink-0 overflow-hidden rounded-2xl bg-sunken">
              <UploadedImage src={r.product.imageUrl} alt="" sizes="64px" className="object-cover" />
            </span>
          )}
          <div className="min-w-0 flex-1 text-[14px]">
            <p className="break-words">
              <b className="font-semibold text-ink">{r.product?.name ?? "Item apagado pela loja"}</b> <span className="text-fg-3">em</span>{" "}
              <Link href={`/admin/lojas/${r.store.id}`} className="font-medium text-ink underline underline-offset-2">
                {r.store.name}
              </Link>
            </p>
            {r.product?.description && <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-[13px] leading-relaxed text-fg-2">{r.product.description}</p>}
            {shots.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {shots.map((s, i) => (
                  <span key={s.url} className="relative block size-16 overflow-hidden rounded-2xl bg-sunken">
                    <UploadedImage src={s.url} alt={`Outra foto ${i + 1}`} sizes="64px" className="object-cover" />
                  </span>
                ))}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-2 empty:hidden">
              {r.product && appHref && (
                <Link href={`${appHref}?produto=${r.product.id}`} target="_blank" className="text-[13px] text-fg-2 underline underline-offset-2">
                  ver o item no app
                </Link>
              )}
              {r.store.status !== "ACTIVE" && <Badge tone="danger">{SHOP_STATUS[r.store.status]}</Badge>}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-4 text-[14px]">
          <Link href={`/admin/lojas/${r.store.id}`} className="font-semibold text-ink underline underline-offset-2">
            {r.store.name}
          </Link>
          {appHref && (
            <Link href={appHref} target="_blank" className="text-[13px] text-fg-2 underline underline-offset-2">
              ver no app
            </Link>
          )}
          {r.store.status !== "ACTIVE" && <Badge tone="danger">{SHOP_STATUS[r.store.status]}</Badge>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {review && !review.hiddenAt && (
          <ActionButton
            action={hideReportedReview}
            fields={{ id: r.id }}
            variant="ink"
            confirm="Tirar esta avaliação do ar?"
            confirmLabel="Ocultar"
            className="rounded-full"
          >
            Ocultar avaliação
          </ActionButton>
        )}
        {review?.hiddenAt && (
          <ActionButton action={restoreReportedReview} fields={{ id: r.id }} variant="outline" className="rounded-full">
            Mostrar de novo
          </ActionButton>
        )}
        {r.target !== "REVIEW" && r.store.status !== "SUSPENDED" && r.store.status !== "DELETED" && (
          <ActionButton
            action={suspendReportedStore}
            fields={{ id: r.id }}
            variant="danger"
            confirm={`Suspender ${r.store.name}? Ela sai do app.`}
            confirmLabel="Suspender"
            className="rounded-full"
          >
            Suspender loja
          </ActionButton>
        )}
        {isOpen && (
          <ActionButton action={dismissReport} fields={{ id: r.id }} variant="secondary" className="rounded-full">
            Resolver sem ação
          </ActionButton>
        )}
      </div>
    </li>
  );
}
