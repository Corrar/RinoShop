/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart3, Bike, CalendarDays, ChevronRight, CircleHelp, Lock, LogOut, MapPin, Pencil, Smartphone, Store, UserRound, UsersRound } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { Mascot } from "@/components/brand/mascot";
import { StoreLogo } from "@/components/brand/store-visuals";
import { LogoutForm } from "@/components/pwa/forget-saved-pages";
import { expiresLabel } from "@/components/site/coupon-stub";
import { CardOffers } from "@/components/site/loyalty/card-offers";
import { CardWallet } from "@/components/site/loyalty/card-wallet";
import { ScrollToHash } from "@/components/site/scroll-to-hash";
import { Avatar } from "@/components/site/user-menu";
import type { CurrentUser } from "@/lib/auth";
import { couponHeadline } from "@/lib/cart";
import { date } from "@/lib/format";
import { cityCardsText, STAMP_RULE, toWalletCard, walletCaption, type CardOffer } from "@/lib/loyalty-wallet";
import { walletOpenTo } from "@/lib/google-wallet";
import type { getUserLoyaltyCards } from "@/lib/loyalty-server";
import { PROFILE_ART, profileProgress, profileShortcuts, shownPhone, type ProfileStep } from "@/lib/profile-hub";
import type { myCoupons } from "@/lib/referral";
import type { membershipsOf } from "@/lib/staff";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { GlassLight } from "./glass-light";
import { KeepScroll } from "./keep-scroll";
import { Card, RowLink, TagPill } from "./parts";

/* Entrada do Perfil: quem é a pessoa, atalhos com figura 3D, painéis de quem trabalha no Vitraa,
   cartões fidelidade e a lista de ajustes. Formulários ficam cada um na sua aba. */

const ROLE: Record<string, string | undefined> = { MERCHANT: "Lojista", ADMIN: "Admin" };

export type Counts = { favorites: number; reviewCount: number; orderCount: number };
type LoyaltyCards = Awaited<ReturnType<typeof getUserLoyaltyCards>>;
type Offers = { list: CardOffer[]; city: string };

export function YouTab({
  user,
  counts,
  completed,
  cards,
  offers,
  addresses,
  teams,
  gifts,
  storeLink,
  courier,
  agenda,
}: {
  user: CurrentUser;
  counts: Counts;
  /** pedidos concluídos, os que pedem nota */
  completed: number;
  cards: LoyaltyCards;
  offers: Offers;
  /** quantos endereços salvos */
  addresses: number;
  teams: Awaited<ReturnType<typeof membershipsOf>>;
  gifts: Awaited<ReturnType<typeof myCoupons>>;
  storeLink: boolean;
  /** já tem cadastro na rede de motoboys */
  courier: boolean;
  /** o próximo horário marcado, escrito (null = nenhum) */
  agenda: string | null;
}) {
  const progress = profileProgress({ name: user.name, phone: user.phone, favorites: counts.favorites, reviews: counts.reviewCount, completed });
  const shortcuts = profileShortcuts({ orders: counts.orderCount, favorites: counts.favorites, reviews: counts.reviewCount });
  const panels = [
    storeLink && { href: "/painel", art: PROFILE_ART.loja, title: "Minha loja", hint: "Pedidos e cardápio" },
    user.role === "ADMIN" && { href: "/admin", art: PROFILE_ART.admin, title: "Admin", hint: "Lojas, caixa e planos" },
    teams.length > 0 && { href: "/equipe", icon: <UsersRound />, title: "Meu trabalho", hint: teams.map((t) => t.store.name).join(", ") },
    courier && { href: "/motoboys/meu", icon: <Bike />, title: "Motoboy", hint: "Vagas e combinados" },
  ].filter((p) => p !== false);

  return (
    <>
      <KeepScroll />
      <GlassLight />
      <section className="glass rounded-[26px] p-4 sm:rounded-[30px] sm:p-6 md:mt-16">
        {/* atrás do vidro: é ele que mostra que o cartão é transparente */}
        <Mascot className="pointer-events-none absolute! -top-[42px] right-[58px] z-[-2] w-[104px] sm:-top-[58px] sm:right-[84px] sm:w-[140px]" />
        <div className="flex items-center gap-3.5 sm:gap-5">
          <ProgressAvatar name={user.name} ratio={progress.done / progress.total} />
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-[19px] font-bold leading-[1.15] tracking-[-0.03em] text-ink [overflow-wrap:anywhere] sm:text-[28px]">{user.name}</h2>
            <p className="mt-0.5 truncate text-[13px] text-fg-2 sm:text-[14px]">{user.email}</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3 sm:text-[12.5px]">
              {ROLE[user.role] && <TagPill size="sm">{ROLE[user.role]}</TagPill>}
              <span>desde {date(user.createdAt, { month: "short", year: "numeric" })}</span>
            </p>
          </div>
          <Link
            href="/perfil?aba=dados"
            aria-label="Editar meus dados"
            className="glass glass-still glass-in glass-touch grid size-10 shrink-0 place-items-center self-start rounded-full text-ink"
          >
            <Pencil className="size-[17px]" aria-hidden />
          </Link>
        </div>
        {progress.next && <NextStep step={progress.next} done={progress.done} total={progress.total} />}
      </section>

      <nav aria-label="Atalhos" className="grid grid-cols-4 gap-2 sm:gap-3">
        {shortcuts.map((s) => (
          <Link key={s.label} href={s.href} aria-label={s.count ? `${s.label}, ${s.count}` : undefined} className="glass glass-still glass-touch group grid min-w-0 justify-items-center gap-1 rounded-[22px] px-1 pb-2.5 pt-2.5 sm:gap-1.5 sm:rounded-[24px] sm:pb-4 sm:pt-4">
            <Art src={s.art} className="size-[48px] group-hover:scale-105 sm:size-[64px]" />
            <span className="max-w-full truncate text-[12px] font-medium text-ink max-[359px]:text-[11px] sm:text-[13.5px]">{s.label}</span>
            {s.count && (
              <span aria-hidden className="absolute right-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[11px] font-bold leading-none tabular-nums text-on-ink">
                {s.count}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {agenda && (
        <Link href="/agenda" data-wide className="glass glass-still glass-touch flex min-w-0 items-center gap-3 rounded-[22px] p-3 sm:gap-3.5 sm:rounded-[24px] sm:p-4">
          <span aria-hidden className="grid size-[44px] shrink-0 place-items-center rounded-[14px] bg-coral/[.13] text-coral-deep">
            <CalendarDays className="size-[21px]" />
          </span>
          <span className="grid min-w-0 flex-1 leading-tight">
            <b className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink sm:text-[16px]">Minha agenda</b>
            <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">{agenda}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
        </Link>
      )}

      {panels.length > 0 && (
        <nav aria-label="Seus painéis" className={cn("grid gap-2 sm:gap-3", panels.length > 1 && "grid-cols-2")}>
          {panels.map((p) => (
            <Link key={p.href} href={p.href} data-wide className="glass glass-still glass-touch group flex min-w-0 items-center gap-2.5 rounded-[22px] p-3 sm:gap-3.5 sm:rounded-[24px] sm:p-4">
              {p.art ? (
                <Art src={p.art} className="size-[44px] group-hover:scale-105 sm:size-[54px]" />
              ) : (
                <span aria-hidden className="grid size-[44px] shrink-0 place-items-center rounded-[14px] bg-ink/[.07] text-ink sm:size-[54px] [&_svg]:size-[21px]">
                  {p.icon}
                </span>
              )}
              <span className="grid min-w-0 flex-1 leading-tight">
                <b className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink sm:text-[16px]">{p.title}</b>
                <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-fg-2 sm:text-[13px]">{p.hint}</span>
              </span>
              {panels.length === 1 && <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />}
            </Link>
          ))}
        </nav>
      )}

      {gifts.length > 0 && (
        <Card className="rise" title="Seus cupons" caption="Ganhos por indicação. Só a sua conta usa.">
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">
            {gifts.map((c) => (
              <li key={c.id}>
                <Link href={`/loja/${c.store.slug}`} className="-mx-2 flex items-center gap-3 rounded-[16px] px-2 py-2 transition-colors hover:bg-sunken/60">
                  <StoreLogo name={c.store.name} logoUrl={c.store.logoUrl} color={c.store.brandColor} size={40} />
                  <span className="grid min-w-0 flex-1 leading-tight">
                    <b className="truncate text-[14px] font-semibold text-ink sm:text-[15px]">{c.store.name}</b>
                    <span className="text-[12.5px] leading-snug text-fg-2 sm:text-[13px]">
                      {c.title} · <span className="whitespace-nowrap">{expiresLabel(c.endsAt, undefined, storeZone(c.store.state)).toLowerCase()}</span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-mint-soft px-3 py-1.5 text-[12.5px] font-bold text-mint sm:text-[13.5px]">{couponHeadline(c)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(cards.length > 0 || offers.list.length > 0) && (
        <div>
          <ScrollToHash id="selos" />
          {cards.length > 0 ? (
            <LoyaltyCardsCard cards={cards} offers={offers} userId={user.id} wallet={walletOpenTo(user.role)} />
          ) : (
            <Card id="selos" className="rise" title="Cartões fidelidade" caption={`${cityCardsText(offers.list.length, offers.city)} ${STAMP_RULE}`}>
              <CardOffers offers={offers.list} city={offers.city} />
            </Card>
          )}
        </div>
      )}

      {/* celular: as outras abas viram uma lista; no computador elas estão no menu ao lado */}
      <div className="relative isolate grid gap-3 md:hidden">
        <span aria-hidden className="pf-stage-2" />
        <Group title="Conta">
          <RowLink href="/perfil?aba=dados" icon={<UserRound />} title="Dados da conta" hint={shownPhone(user.phone) || "Nome e WhatsApp"} />
          {!agenda && <RowLink href="/agenda" icon={<CalendarDays />} title="Minha agenda" hint="Seus horários marcados" />}
          <RowLink href="/perfil?aba=enderecos" icon={<MapPin />} title="Endereços" hint={addresses === 0 ? "Nenhum salvo ainda" : addresses === 1 ? "1 salvo" : `${addresses} salvos`} />
          <RowLink href="/perfil?aba=seguranca" icon={<Lock />} title="Segurança" hint="Senha, aparelhos e exclusão" />
          <RowLink href="/perfil?aba=atividade" icon={<BarChart3 />} title="Atividade" hint="Suas compras e avaliações" />
        </Group>
        <Group title="Vitraa">
          <RowLink href="/perfil?aba=app" icon={<Smartphone />} title="App e tema" hint="Instalar, modo escuro e termos" />
          <RowLink href="/ajuda" icon={<CircleHelp />} title="Ajuda" hint="Dúvidas e atendimento" />
          {user.role === "CUSTOMER" && <RowLink href="/cadastro/empresa" icon={<Store />} title="Tem uma loja ou empresa?" hint="Cadastre e apareça na Região" />}
        </Group>
      </div>
    </>
  );
}

/** Cartões fidelidade da pessoa, empilhados: prêmios prontos na frente. O toque abre a carteira com todos */
function LoyaltyCardsCard({ cards, offers, userId, wallet }: { cards: LoyaltyCards; offers: Offers; userId: string; wallet: boolean }) {
  const list = cards.map((c) => toWalletCard(c, userId, wallet));
  return (
    <Card id="selos" className="rise" title={list.length > 1 ? `Cartões fidelidade (${list.length})` : "Cartão fidelidade"} caption={walletCaption(list)}>
      <CardWallet cards={list} google={wallet} offers={offers} />
    </Card>
  );
}

/** Figura 3D própria (scripts/arte) */
export function Art({ src, className }: { src: string; className?: string }) {
  return (
    <img
      src={src}
      alt=""
      width={264}
      height={264}
      draggable={false}
      decoding="async"
      className={cn("shrink-0 select-none object-contain drop-shadow-[0_4px_5px_rgb(0_0_0/.16)] transition-transform duration-500 ease-spring", className)}
    />
  );
}

/** Inicial da pessoa com o anel de quanto do perfil está pronto (some quando completa) */
function ProgressAvatar({ name, ratio }: { name: string; ratio: number }) {
  const r = 47;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-[68px] shrink-0 place-items-center sm:size-[88px]">
      {ratio < 1 && (
        <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--glass-pill)" strokeWidth="5" />
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--color-coral)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${ratio * c} ${c}`} />
        </svg>
      )}
      <Avatar name={name} className={cn("bg-coral! font-bold text-white!", ratio < 1 ? "size-[56px]! text-[24px]! sm:size-[72px]! sm:text-[30px]!" : "size-full! text-[28px]! sm:text-[34px]!")} />
    </span>
  );
}

/** Um passo por vez para completar o perfil */
function NextStep({ step, done, total }: { step: ProfileStep; done: number; total: number }) {
  return (
    <Link href={step.href} data-wide className="glass glass-still glass-in glass-touch mt-4 flex items-center gap-3 rounded-[18px] py-2.5 pl-3.5 pr-2.5 sm:mt-5">
      <span className="grid min-w-0 flex-1 leading-tight">
        <b className="text-[14px] font-semibold tracking-[-0.01em] text-ink sm:text-[15px]">{step.title}</b>
        <span className="mt-0.5 text-[12px] leading-snug text-fg-2 sm:text-[13px]">
          {step.hint}
          <span className="sr-only">. Perfil: {done} de {total} prontos</span>
        </span>
      </span>
      <span aria-hidden className="shrink-0 rounded-full bg-coral px-3.5 py-2 text-[12.5px] font-semibold leading-none text-white sm:text-[13px]">
        {step.go}
      </span>
    </Link>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 mt-2 px-1 text-[15px] font-bold tracking-[-0.02em] text-ink">{title}</h2>
      <div className="glass glass-still divide-y divide-ink/[.07] overflow-hidden rounded-[22px]">{children}</div>
    </section>
  );
}

export function LogoutButton({ className }: { className?: string }) {
  return (
    <LogoutForm action={logout} className={className}>
      <button type="submit" data-wide className="glass glass-still glass-touch inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-[14px] font-semibold text-ink">
        <LogOut className="size-4" aria-hidden /> Sair da conta
      </button>
    </LogoutForm>
  );
}
