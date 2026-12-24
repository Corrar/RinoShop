import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getStorePage } from "@/lib/queries/public";
import { reviewStampOffer } from "@/lib/loyalty-server";
import { reviewCodeOk, visitReviewTarget } from "@/lib/visit-review";
import { ReviewForm } from "@/components/site/review-form";
import { StoreAvatar } from "@/components/site/store-card";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Avaliar a loja", robots: { index: false, follow: false } };

const BLOCKED = {
  code: { title: "Este QR code não vale mais", text: "A loja trocou o código de avaliação. Peça o novo no balcão. Se você fez o pedido pelo app, avalie em Meus pedidos." },
  staff: { title: "É assim que o cliente avalia", text: "Você trabalha nesta loja, então não pode dar nota aqui. O QR code está funcionando." },
  removed: { title: "Avaliação removida", text: "Sua avaliação desta loja foi tirada do ar por não seguir as regras do Vitraa." },
} as const;

/**
 * Destino do QR code de avaliação do balcão. Sem conta, mostra as estrelas e manda entrar com a nota
 * já escolhida; com conta, abre o formulário direto. Depois de publicar, a mesma página agradece.
 */
export default async function StoreVisitReviewPage(props: PageProps<"/loja/[slug]/avaliar">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const store = await getStorePage(slug);
  if (!store) notFound();
  const code = typeof sp.c === "string" && sp.c.length <= 40 ? sp.c : "";
  const nota = typeof sp.nota === "string" && /^[1-5]$/.test(sp.nota) ? Number(sp.nota) : 0;
  const user = await getCurrentUser();
  const storeHref = `/loja/${store.slug}`;
  const here = (extra: Record<string, string>) => `${storeHref}/avaliar?${new URLSearchParams({ c: code, ...extra })}`;
  const login = (n?: number) => `/entrar?next=${encodeURIComponent(here(n ? { nota: String(n) } : {}))}`;

  const target = user ? await visitReviewTarget(user.id, store.id, code) : (await reviewCodeOk(store.id, code)) ? null : ({ kind: "blocked", why: "code" } as const);
  const blocked = target?.kind === "blocked" ? BLOCKED[target.why] : null;
  // já tinha avaliado e tocou em outra nota antes de entrar: abre para mudar, com a nota nova escolhida
  const changing = target?.kind === "edit" && nota > 0 && nota !== target.rating;
  const done = target?.kind === "edit" && sp.mudar !== "1" && !changing ? target : null;
  const stamp = Boolean(user && target?.kind === "new" && (await reviewStampOffer(target.orderId, user.id)));

  return (
    <div className="mx-auto max-w-[460px] px-4 pb-12 pt-6 md:pt-12">
      <div className="flex items-center gap-3">
        <StoreAvatar store={store} size={56} />
        <div className="min-w-0">
          <p className="text-[13.5px] text-fg-2">Avaliar a loja</p>
          <h1 className="text-[24px] font-bold leading-tight tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">{store.name}</h1>
        </div>
      </div>

      <div className="mt-6">
        {blocked ? (
          <Notice title={blocked.title} text={blocked.text} />
        ) : done ? (
          <div className="grid justify-items-center gap-2 rounded-[22px] bg-card p-6 text-center shadow-float">
            <span className="inline-flex gap-1" role="img" aria-label={`Sua nota: ${done.rating} de 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={cn("size-8", n <= done.rating ? "fill-amber text-amber" : "fill-line-2 text-line-2")} />
              ))}
            </span>
            <p className="mt-2 text-[20px] font-semibold text-ink">Obrigado pela avaliação!</p>
            <p className="text-[14.5px] leading-snug text-fg-2">Ela já está na página da loja e ajuda quem é da cidade a escolher.</p>
            <Link href={here({ mudar: "1" })} className="mt-1 inline-flex min-h-11 items-center text-[14px] font-medium text-ink underline underline-offset-2">
              Mudar minha avaliação
            </Link>
          </div>
        ) : target ? (
          <ReviewForm
            key={target.kind === "new" ? target.orderId : JSON.stringify(target)}
            storeId={store.id}
            target={(changing ? { ...target, rating: nota } : target) as Exclude<typeof target, { kind: "blocked" }>}
            stampOffer={stamp}
            loggedIn
            isOwner={false}
            loginHref={login()}
            initialRating={nota}
            doneHref={here({})}
          />
        ) : (
          <div className="grid justify-items-center gap-2 rounded-[22px] bg-card p-6 text-center shadow-float">
            <p className="text-[20px] font-semibold text-ink">Como foi na loja?</p>
            <p className="text-[14.5px] text-fg-2">Toque nas estrelas para dar sua nota.</p>
            <div className="mt-2 flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Link
                  key={n}
                  href={login(n)}
                  aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
                  className="press grid size-13 place-items-center rounded-[12px]"
                >
                  <Star className="size-9 fill-line-2 text-line-2" />
                </Link>
              ))}
            </div>
            <p className="mt-2 text-[13px] leading-snug text-fg-2">Depois é só entrar ou criar sua conta grátis. A nota escolhida fica guardada.</p>
          </div>
        )}
      </div>

      <Link href={storeHref} className={buttonClass(done || blocked ? "ink" : "ghost", "lg", "mt-4 w-full")}>
        Ver a loja
      </Link>
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-[22px] bg-card p-6 shadow-float">
      <p className="text-[18px] font-semibold text-ink">{title}</p>
      <p className="mt-1 text-[14.5px] leading-relaxed text-fg-2">{text}</p>
    </div>
  );
}
