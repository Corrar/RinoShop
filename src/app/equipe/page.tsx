import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, UsersRound } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { STAFF_ROLE_LABEL } from "@/lib/staff-roles";
import { membershipsOf } from "@/lib/staff";
import { StoreLogo } from "@/components/brand/store-visuals";

/** Lojas em que a pessoa trabalha; com uma só, vai direto para ela */
export default async function EquipePage() {
  const user = await requireUser(undefined, "/equipe");
  const list = await membershipsOf(user.id);
  if (list.length === 1) redirect(`/equipe/${list[0].store.slug}`);
  return (
    <div className="mx-auto max-w-[520px] pt-8">
      <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink">Onde você trabalha</h1>
      {list.length === 0 ? (
        <div className="mt-6 grid justify-items-center gap-3 rounded-[28px] bg-card px-6 py-10 text-center shadow-float">
          <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
            <UsersRound className="size-5" />
          </span>
          <p className="text-[16px] font-semibold text-ink">Você não está na equipe de nenhuma loja</p>
          <p className="text-[14px] leading-snug text-fg-2">Peça à loja o link de convite e abra com esta conta.</p>
          <Link href="/" className="mt-1 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink">
            Ir para o Vitraa
          </Link>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[28px] bg-card shadow-float">
          {list.map((m) => (
            <li key={m.id}>
              <Link href={`/equipe/${m.store.slug}`} className="flex items-center gap-3 p-4 transition-colors hover:bg-hover">
                <StoreLogo name={m.store.name} logoUrl={m.store.logoUrl} color={m.store.brandColor} size={44} />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-[15.5px] font-semibold text-ink">{m.store.name}</b>
                  <span className="text-[13px] text-fg-2">{STAFF_ROLE_LABEL[m.role]}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-fg-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
