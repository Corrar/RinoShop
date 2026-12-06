import type { Metadata } from "next";
import { MessageCircle, Star } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { relative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { ReplyForm } from "@/components/painel/reply-form";
import { replyReview } from "./actions";

export const metadata: Metadata = { title: "Avaliações" };

function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} aria-label={`${value} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn("size-3.5", i <= Math.round(value) ? "fill-amber text-amber" : "text-fg-3")} />
      ))}
    </span>
  );
}

export default async function AvaliacoesPage({ searchParams }: PageProps<"/painel/avaliacoes">) {
  const sp = await searchParams;
  const filter = sp.filtro === "sem-resposta" ? "sem-resposta" : "todas";
  const { store } = await requireMerchant();
  const reviews = await db.review.findMany({
    where: { storeId: store.id },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  const total = reviews.length;
  const avg = total ? reviews.reduce((s, r) => s + r.rating, 0) / total : 0;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, count: reviews.filter((r) => r.rating === n).length }));
  const unanswered = reviews.filter((r) => !r.reply).length;
  const shown = filter === "sem-resposta" ? reviews.filter((r) => !r.reply) : reviews;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Reputação"
        title="Avaliações"
        description="O que os clientes dizem da sua loja. Responder mostra cuidado e ajuda quem ainda está em dúvida."
      />

      {total === 0 ? (
        <EmptyState
          icon={<Star />}
          title="Nenhuma avaliação ainda"
          description="Peça para seus clientes avaliarem sua loja no RinoShop — basta abrir sua página e tocar em “Avaliar”."
        />
      ) : (
        <>
          <Card>
            <CardBody className="grid gap-6 sm:grid-cols-[200px_1fr] sm:items-center">
              <div className="grid justify-items-center gap-1 text-center sm:justify-items-start sm:text-left">
                <span className="font-display text-[56px] font-bold leading-none tracking-[-0.05em]">
                  {avg.toFixed(1).replace(".", ",")}
                </span>
                <Stars value={avg} />
                <span className="text-[13px] text-fg-3">
                  {total} {total === 1 ? "avaliação" : "avaliações"}
                </span>
              </div>
              <div className="grid gap-2">
                {dist.map(({ n, count }) => (
                  <div key={n} className="grid grid-cols-[28px_1fr_40px] items-center gap-3 text-[13px]">
                    <span className="inline-flex items-center gap-1 text-fg-2">
                      {n} <Star className="size-3 fill-amber text-amber" />
                    </span>
                    <div className="h-2 overflow-hidden rounded-full bg-sunken">
                      <div className="h-full rounded-full bg-amber" style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
                    </div>
                    <span className="text-right font-mono text-xs text-fg-3">{count}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          <Segmented
            className="bg-sunken shadow-hi"
            items={[
              { label: "Todas", href: "/painel/avaliacoes", active: filter === "todas", count: total },
              {
                label: "Sem resposta",
                href: "/painel/avaliacoes?filtro=sem-resposta",
                active: filter === "sem-resposta",
                count: unanswered,
              },
            ]}
          />

          {shown.length === 0 ? (
            <EmptyState icon={<MessageCircle />} title="Tudo respondido!" description="Você respondeu todas as avaliações. 👏" />
          ) : (
            <ul className="grid gap-3">
              {shown.map((r) => (
                <li key={r.id} className="grid gap-3 rounded-3xl border-[.5px] border-line-2 bg-card p-5 shadow-mat">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-sunken font-display text-sm font-bold">
                        {r.user.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="leading-tight">
                        <p className="text-[14px] font-semibold">{r.user.name.split(" ")[0]}</p>
                        <p className="text-xs text-fg-3">{relative(r.createdAt)}</p>
                      </div>
                    </div>
                    <Stars value={r.rating} />
                  </div>
                  {r.comment ? (
                    <p className="text-[14px] leading-relaxed text-fg-2">{r.comment}</p>
                  ) : (
                    <p className="text-[13px] italic text-fg-3">Avaliou sem deixar comentário.</p>
                  )}
                  <ReplyForm reply={r.reply} storeName={store.name} action={replyReview.bind(null, r.id)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
