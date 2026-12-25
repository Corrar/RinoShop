import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { claimCheck, guestStampOffer } from "@/lib/claim-order";
import { SubmitButton } from "@/components/ui/submit-button";
import { buttonClass } from "@/components/ui/button";
import { saveOrderToAccount } from "./actions";
import { loginToSaveHref, orderHref, savedHref } from "./links";

export const metadata: Metadata = { title: "Guardar pedido na conta", robots: { index: false, follow: false } };

/**
 * Convite do selo na tela do pedido feito sem conta. Sem login, manda entrar (ou criar conta) e volta
 * para cá. Abrir o link nunca liga nada sozinho (ele pode ter vindo de outra pessoa): só o botão.
 */
export default async function SaveOrderPage({ params, searchParams }: PageProps<"/pedido/[id]/guardar">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (typeof id !== "string" || id.length > 40) redirect("/");
  const token = typeof sp.t === "string" && sp.t.length <= 64 ? sp.t : null;

  const user = await getCurrentUser();
  if (!user) redirect(loginToSaveHref(id, token));
  const check = await claimCheck(id, token, user.id);
  if (check.kind !== "claimable") redirect(savedHref(id, token, check.kind === "owned"));
  const offer = await guestStampOffer(id, user.id);

  return (
    <div className="mx-auto max-w-[440px] px-5 pb-12 pt-10 md:pt-16">
      <h1 className="font-display text-[18px] sm:text-[22px] font-semibold leading-tight text-ink">
        {offer ? `Seu selo em ${check.storeName}` : "Guardar pedido na conta"}
      </h1>
      <p className="mt-3 text-[14px] sm:text-[14.5px] leading-relaxed text-fg-2">
        Este pedido fica guardado em <b className="font-semibold text-ink">{user.email}</b> e aparece em Meus pedidos.
        {offer && (
          <>
            {" "}
            Ele conta para o cartão fidelidade: com {offer.goal} selos você ganha <b className="font-semibold text-ink">{offer.label}</b>.
          </>
        )}
      </p>
      <p className="mt-2 text-[12.5px] sm:text-[13px] leading-relaxed text-fg-3">Se o pedido não foi seu, não confirme.</p>
      <form action={saveOrderToAccount} className="mt-5 sm:mt-6 flex flex-col gap-2.5 sm:flex-row-reverse sm:justify-start">
        <input type="hidden" name="id" value={id} />
        {token && <input type="hidden" name="t" value={token} />}
        <SubmitButton variant="ink" size="lg" pendingText="Guardando…">
          Guardar na minha conta
        </SubmitButton>
        <Link href={orderHref(id, token)} className={buttonClass("ghost", "lg")}>
          Agora não
        </Link>
      </form>
    </div>
  );
}
