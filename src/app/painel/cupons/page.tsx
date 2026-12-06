import type { Metadata } from "next";
import Link from "next/link";
import { Copy, Pause, Pencil, Play, Plus, TicketPercent } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { date, money, number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/painel/confirm-button";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { COUPON_STATUS, couponBenefit, couponStatus } from "@/components/painel/coupon-utils";
import { getCouponCopies } from "@/lib/queries/merchant";
import { toggleCouponActive } from "./actions";

export const metadata: Metadata = { title: "Cupons" };

const SAVED: Record<string, string> = {
  novo: "Cupom criado! Ele já aparece na aba Cupons do app.",
  editado: "Cupom atualizado.",
  removido: "Cupom excluído.",
};

const ORDER = { ATIVO: 0, AGENDADO: 1, PAUSADO: 2, ESGOTADO: 3, EXPIRADO: 4 } as const;

export default async function CuponsPage({ searchParams }: PageProps<"/painel/cupons">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [coupons, copies, limits] = await Promise.all([
    db.coupon.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }),
    getCouponCopies(store.id),
    getStoreLimits(store.id),
  ]);
  const now = new Date();
  const rows = coupons
    .map((c) => ({ ...c, status: couponStatus(c, now), copies: copies.get(c.id) ?? 0 }))
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const live = coupons.filter((c) => c.active && (!c.endsAt || c.endsAt >= now)).length;
  const reached = limits.maxCoupons != null && live >= limits.maxCoupons;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Promoções" emoji="🎟️"
        title="Cupons"
        description="Cupons aparecem na sua página e na aba Cupons do app — ótimo para atrair quem procura promoção."
        actions={
          <ButtonLink href="/painel/cupons/novo" size="lg">
            <Plus className="size-4" /> Novo cupom
          </ButtonLink>
        }
      />
      <SavedToast message={SAVED[String(sp.salvo)]} />
      {limits.maxCoupons != null && <LimitMeter used={live} max={limits.maxCoupons} noun="cupons ativos" />}
      {reached && (
        <p className="text-[13px] text-fg-3">
          Você ainda pode criar cupons, mas eles ficam pausados até liberar uma vaga.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<TicketPercent />}
          title="Nenhum cupom ainda"
          description="Que tal um cupom de boas-vindas? Ex.: BEMVINDO10 com 10% na primeira compra."
          action={
            <ButtonLink href="/painel/cupons/novo" size="lg">
              <Plus className="size-4" /> Criar meu primeiro cupom
            </ButtonLink>
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((c) => {
            const st = COUPON_STATUS[c.status];
            const dim = c.status === "EXPIRADO" || c.status === "PAUSADO" || c.status === "ESGOTADO";
            return (
              <li key={c.id} className="overflow-hidden rounded-2xl border border-line bg-white transition-shadow hover:shadow-mat">
                <Link href={`/painel/cupons/${c.id}`} className="relative flex items-stretch">
                  <div
                    className={cn(
                      "grid w-28 shrink-0 place-items-center border-r-2 border-dashed p-3 text-center",
                      dim ? "border-line-2 bg-sunken text-fg-2" : "border-mint/40 bg-mint-soft text-[#2e7d4f]",
                    )}
                  >
                    <span className="grid justify-items-center gap-1">
                      <TicketPercent className="size-4 opacity-80" />
                      <span className="text-[18px] font-extrabold leading-none tracking-[-0.02em]">{couponBenefit(c)}</span>
                    </span>
                  </div>
                  <span className="absolute -top-2 left-[104px] size-4 rounded-full border border-line bg-sunken" aria-hidden />
                  <span className="absolute -bottom-2 left-[104px] size-4 rounded-full border border-line bg-sunken" aria-hidden />
                  <div className="min-w-0 flex-1 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-bold tracking-wide text-ink">{c.code}</span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[13.5px] text-fg">{c.title}</p>
                    <p className="mt-1.5 text-xs text-fg-3">
                      {c.status === "AGENDADO"
                        ? `Começa em ${date(c.startsAt)}`
                        : c.endsAt
                          ? `${c.status === "EXPIRADO" ? "Terminou" : "Até"} ${date(c.endsAt)}`
                          : "Sem data para acabar"}
                      {c.minOrder ? ` · mín. ${money(c.minOrder)}` : ""}
                      {c.maxUses ? ` · ${c.uses}/${c.maxUses} usados` : ""}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-fg-2">
                    <Copy className="size-3.5 text-coral" />
                    <b className="font-semibold text-ink">{number(c.copies)}</b> {c.copies === 1 ? "cópia" : "cópias"} no app
                  </span>
                  <div className="flex items-center">
                    {c.status !== "EXPIRADO" && (
                      <ActionButton
                        action={toggleCouponActive.bind(null, c.id)}
                        variant="ghost"
                        size="sm"
                        title={c.active ? "Pausar cupom" : "Ligar cupom"}
                      >
                        {c.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                        {c.active ? "Pausar" : "Ligar"}
                      </ActionButton>
                    )}
                    <ButtonLink href={`/painel/cupons/${c.id}`} variant="ghost" size="sm">
                      <Pencil className="size-3.5" /> Editar
                    </ButtonLink>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
