import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, X } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { findInvite } from "@/lib/staff";
import { STAFF_ROLE_LABEL } from "@/lib/staff-roles";
import { untilText } from "@/lib/staff-until";
import { isStaffOf } from "@/lib/store-team";
import { storeZone } from "@/lib/store-zone";
import { StoreLogo } from "@/components/brand/store-visuals";
import { JoinButton } from "@/components/equipe/join-button";

export const metadata: Metadata = { title: "Convite" };

const CAN = {
  ATTENDANT: ["Receber e aceitar os pedidos", "Avisar quando o pedido fica pronto", "Responder pedidos de orçamento", "Marcar um produto como esgotado"],
  COURIER: ["Ver as entregas passadas para você", "Abrir o endereço no mapa e falar com o cliente", "Marcar como entregue"],
};
const button = "inline-flex h-12 w-full items-center justify-center rounded-full px-5 text-[15px] font-semibold transition-opacity hover:opacity-90";

/** Convite da equipe: mostra a loja e o papel; entrar é sempre num toque, nunca ao abrir o link */
export default async function InvitePage({ params }: PageProps<"/equipe/entrar/[token]">) {
  const { token } = await params;
  const [inv, user] = await Promise.all([findInvite(token), getCurrentUser()]);
  if (!inv)
    return (
      <div className="mx-auto grid max-w-[460px] justify-items-center gap-3 rounded-[28px] bg-card px-6 py-12 text-center shadow-float">
        <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
          <X className="size-5" />
        </span>
        <h1 className="text-[22px] font-bold tracking-[-0.02em] text-ink">Este convite não vale mais</h1>
        <p className="text-[14.5px] leading-snug text-fg-2">Ele venceu ou já foi usado. Peça um link novo para a loja. Se você já entrou, abra a página da equipe.</p>
        <Link href="/equipe" className={`${button} mt-2 bg-ink text-on-ink`}>
          Abrir a página da equipe
        </Link>
      </div>
    );
  // já é da equipe: não precisa do convite. Quem já acabou o prazo e só conclui uma entrega precisa dele para voltar
  if (user && (await isStaffOf(user.id, inv.store.id))) redirect(`/equipe/${inv.store.slug}`);
  const next = encodeURIComponent(`/equipe/entrar/${token}`);
  return (
    <div className="mx-auto max-w-[460px] rounded-[28px] bg-card p-6 shadow-float sm:p-8">
      <div className="flex items-center gap-3">
        <StoreLogo name={inv.store.name} logoUrl={inv.store.logoUrl} color={inv.store.brandColor} size={52} />
        <p className="min-w-0 truncate text-[16px] font-semibold text-ink">{inv.store.name}</p>
      </div>
      <h1 className="mt-5 text-[28px] font-bold leading-[1.08] tracking-[-0.03em] text-ink">
        {inv.name.split(" ")[0]}, entre na equipe como {STAFF_ROLE_LABEL[inv.role].toLowerCase()}
      </h1>
      <ul className="mt-5 grid gap-2.5">
        {CAN[inv.role].map((t) => (
          <li key={t} className="flex items-start gap-2.5 text-[15px] leading-snug text-fg">
            <Check className="mt-0.5 size-[18px] shrink-0 text-mint" /> {t}
          </li>
        ))}
      </ul>
      {inv.endsAt && <p className="mt-5 text-[14px] leading-snug text-fg-2">Seu acesso vale até {untilText(inv.endsAt, new Date(), storeZone(inv.store.state))} e acaba sozinho.</p>}
      <div className="mt-7 grid gap-2.5">
        {user ? (
          <>
            <JoinButton token={token} />
            <p className="text-center text-[13px] text-fg-2">Você vai entrar com a conta de {user.name}.</p>
          </>
        ) : (
          <>
            <Link href={`/cadastro?next=${next}`} className={`${button} bg-ink text-on-ink`}>
              Criar conta e entrar
            </Link>
            <Link href={`/entrar?next=${next}`} className={`${button} border-[1.5px] border-ink text-ink`}>
              Já tenho conta
            </Link>
          </>
        )}
      </div>
      <p className="mt-5 text-[12.5px] leading-snug text-fg-3">Use os dados dos clientes só para atender e entregar os pedidos.</p>
    </div>
  );
}
