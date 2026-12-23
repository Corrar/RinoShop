import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { reviewCheck } from "@/lib/ratings";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { claimAndReview } from "./actions";
import { loginHref, parseNota, storeReviewHref, unavailableHref } from "./links";

export const metadata: Metadata = { title: "Avaliar a loja", robots: { index: false, follow: false } };

/**
 * Estrela do "Como foi?" na tela do pedido. Sem login, manda entrar e volta para cá. Pedido que já
 * é da conta abre a avaliação da loja com a nota marcada. Pedido feito sem conta pede confirmação
 * antes de ser guardado na conta: abrir um link (que pode ter vindo de outra pessoa) nunca liga
 * nada sozinho. Sem permissão, volta para a tela do pedido com um aviso.
 * É página (e não rota de API) porque o login volta para cá pela navegação do app, que só segue
 * redirecionamento de página.
 */
export default async function RateOrderPage({ params, searchParams }: PageProps<"/pedido/[id]/avaliar">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (typeof id !== "string" || id.length > 40) redirect("/");
  const token = typeof sp.t === "string" && sp.t.length <= 64 ? sp.t : null;
  const nota = parseNota(sp.nota);

  const user = await getCurrentUser();
  if (!user) redirect(loginHref(id, token, nota));
  const check = await reviewCheck(id, token, user.id);
  if (check.kind === "no") redirect(unavailableHref(id, token));
  if (check.kind === "owned") redirect(storeReviewHref(check.slug, id, nota));

  return (
    <div className="mx-auto max-w-[440px] px-5 pb-12 pt-10 md:pt-16">
      <h1 className="font-display text-[22px] font-semibold leading-tight text-ink">Avaliar {check.storeName}</h1>
      <p className="mt-3 text-[14.5px] leading-relaxed text-fg-2">
        Este pedido foi feito sem entrar na conta. Para avaliar, ele fica guardado em <b className="font-semibold text-ink">{user.email}</b> e
        aparece em Meus pedidos.
      </p>
      <p className="mt-2 text-[13px] leading-relaxed text-fg-3">Se o pedido não foi seu, não confirme.</p>
      <form action={claimAndReview} className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse sm:justify-start">
        <input type="hidden" name="id" value={id} />
        {token && <input type="hidden" name="t" value={token} />}
        {nota && <input type="hidden" name="nota" value={nota} />}
        <SubmitButton variant="ink" size="lg" pendingText="Guardando…">
          Guardar na minha conta e avaliar
        </SubmitButton>
        <Link href={`/pedido/${id}${token ? `?t=${encodeURIComponent(token)}` : ""}`} className={buttonClass("ghost", "lg")}>
          Agora não
        </Link>
      </form>
    </div>
  );
}
