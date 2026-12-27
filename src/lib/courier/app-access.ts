import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { RIDER_APP } from "@/components/motoboy-app/shell/app";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { workingStaff } from "@/lib/store-team";

/**
 * O que a conta é no app do motoboy. `jobs`: lojas em que ela entrega agora (ou ainda falta concluir um pedido
 * depois do fim). `worked`: já entregou para alguma loja. A loja que retira a pessoa solta a conta da linha,
 * então quem tem anotação de dinheiro também conta: o que ela anotou continua dela.
 */
export async function riderOf(userId: string, now = new Date()) {
  const [profile, rows, worked, notes] = await Promise.all([
    db.courierProfile.findUnique({ where: { userId } }),
    db.storeStaff.findMany({
      where: { userId, role: "COURIER", ...workingStaff(now), store: { deletedAt: null } },
      orderBy: { joinedAt: "asc" },
      select: { id: true, store: { select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true, city: true, state: true, whatsapp: true, phone: true } } },
    }),
    db.storeStaff.count({ where: { userId, role: "COURIER" } }),
    db.courierEntry.count({ where: { userId } }),
  ]);
  return { profile, jobs: rows.map((r) => ({ staffId: r.id, store: r.store })), worked: worked + notes > 0 };
}

export type Rider = Awaited<ReturnType<typeof riderOf>>;

// o layout e a página perguntam no mesmo pedido
const riderNow = cache((userId: string) => riderOf(userId));

/** Toda página do app começa aqui. Sem conta: quem só abriu o app vê as boas-vindas; outra tela, entra e volta para `next`. Sem entrega nem cadastro: /motoboy/comecar */
export async function requireRider(next: string) {
  if (next === RIDER_APP.start && !(await getCurrentUser())) redirect("/motoboy/comecar");
  const user = await requireUser(undefined, next);
  const rider = await riderNow(user.id);
  if (!rider.profile && !rider.jobs.length && !rider.worked) redirect("/motoboy/comecar");
  return { user, ...rider };
}
