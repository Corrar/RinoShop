import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { reviewTarget } from "@/lib/ratings";

/**
 * Estrela do "Como foi?" na tela do pedido. Sem login, manda entrar e volta para cá; com login,
 * liga o pedido feito sem conta (pelo código do acompanhamento) e abre a avaliação da loja com a
 * nota marcada. Sem permissão ou pedido não concluído, volta para a tela do pedido.
 * É página (e não rota de API) porque o login volta para cá pela navegação do app, que só segue
 * redirecionamento de página.
 */
export default async function RateOrderPage({ params, searchParams }: PageProps<"/pedido/[id]/avaliar">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (typeof id !== "string" || id.length > 40) redirect("/");
  const token = typeof sp.t === "string" ? sp.t : null;
  const n = Number(typeof sp.nota === "string" ? sp.nota : NaN);
  const nota = Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;

  const user = await getCurrentUser();
  if (!user) {
    const self = `/pedido/${id}/avaliar?${new URLSearchParams({ ...(token ? { t: token } : {}), ...(nota ? { nota: String(nota) } : {}) })}`;
    redirect(`/entrar?next=${encodeURIComponent(self)}`);
  }
  const target = await reviewTarget(id, token, user.id);
  if (!target.ok) redirect(`/pedido/${id}${token ? `?t=${encodeURIComponent(token)}` : ""}`);
  redirect(`/loja/${target.slug}${nota ? `?nota=${nota}` : ""}#avaliacoes`);
}
