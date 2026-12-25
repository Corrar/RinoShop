import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { db } from "@/lib/db";
import { validWeeklyEmailToken } from "@/lib/weekly-email";
import { setWeeklyEmail } from "./actions";

export const metadata: Metadata = {
  title: "E-mail da semana",
  robots: { index: false, follow: false },
  // o código do link fica no endereço: não vai para outros sites
  referrer: "same-origin",
};

type Props = { searchParams: Promise<{ loja?: string | string[]; t?: string | string[] }> };

/**
 * "Não quero mais receber este e-mail", no rodapé do lembrete semanal. Funciona sem entrar na conta.
 * Abrir a página não muda nada (antivírus de e-mail abre os links sozinho): só o botão.
 */
export default async function WeeklyEmailPage({ searchParams }: Props) {
  const { loja, t } = await searchParams;
  const store = validWeeklyEmailToken(loja, t)
    ? await db.store.findFirst({ where: { id: loja, deletedAt: null }, select: { id: true, name: true, weeklyEmail: true } })
    : null;

  return (
    <main className="grid min-h-dvh place-items-center bg-bg px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
      <div className="w-full max-w-[440px]">
        <Link href="/" className="inline-flex h-11 items-center px-1" aria-label="Vitraa, ir para o início">
          <Wordmark />
        </Link>
        <section className="mt-3 rounded-[28px] bg-card p-6 shadow-float sm:p-8">
          {store ? (
            <>
              <div aria-live="polite">
                <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">
                  {store.weeklyEmail ? "Parar de receber o e-mail da semana?" : "Pronto, você não recebe mais este e-mail"}
                </h1>
                <p className="mt-2.5 break-words text-[15px] leading-relaxed text-fg-2">
                  {store.weeklyEmail
                    ? `Ele leva os números da semana e os próximos passos da loja ${store.name}. Os avisos de pedido não mudam.`
                    : `O resumo da semana da loja ${store.name} está desligado. Os avisos de pedido não mudam.`}
                </p>
              </div>
              <form action={setWeeklyEmail} className="mt-6">
                <input type="hidden" name="loja" value={store.id} />
                <input type="hidden" name="t" value={String(t)} />
                <input type="hidden" name="ligar" value={store.weeklyEmail ? "0" : "1"} />
                <SubmitButton variant={store.weeklyEmail ? "ink" : "secondary"} size="lg" className="w-full" pendingText="Salvando…">
                  {store.weeklyEmail ? "Não quero mais receber" : "Voltar a receber"}
                </SubmitButton>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink">Este link não vale mais</h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-fg-2">
                Abra de novo o link no rodapé do último e-mail da semana. Se não der certo, fale com a gente que desligamos para você.
              </p>
              <Link href="/ajuda" className={buttonClass("secondary", "lg", "mt-6 w-full")}>
                Falar com o Vitraa
              </Link>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
