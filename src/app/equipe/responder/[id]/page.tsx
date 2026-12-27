import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { quotePanelUrl } from "@/lib/quote";
import { activeStaff } from "@/lib/store-team";

/**
 * Link "Responder pelo Vitraa" da mensagem do cliente (quoteDeskUrl). A mesma mensagem é aberta pelo
 * dono e pelo atendente, então a tela certa sai daqui, pela loja do orçamento. Quem não tem acesso cai
 * em /equipe, igual a quando o orçamento não existe.
 */
export default async function AnswerQuoteLinkPage({ params }: PageProps<"/equipe/responder/[id]">) {
  const { id } = await params;
  const valid = /^[\w-]{1,40}$/.test(id);
  const user = await requireUser(undefined, valid ? `/equipe/responder/${id}` : "/equipe");
  const q = valid
    ? await db.quote.findFirst({
        where: { id, store: { deletedAt: null } },
        select: { store: { select: { slug: true, ownerId: true, staff: { where: { userId: user.id, role: "ATTENDANT", ...activeStaff() }, select: { id: true } } } } },
      })
    : null;
  if (!q) redirect("/equipe");
  const { slug, ownerId, staff } = q.store;
  const panel = quotePanelUrl(id);
  if (ownerId === user.id) redirect(panel);
  if (staff.length) redirect(panel.replace("/painel/pedidos", `/equipe/${slug}`));
  redirect(user.role === "ADMIN" ? panel : "/equipe");
}
