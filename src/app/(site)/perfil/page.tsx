import { LogoutForm } from "@/components/pwa/forget-saved-pages";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { BarChart3, Bike, ChevronLeft, FileText, IdCard, Lock, MapPin, Shield, ShieldCheck, Smartphone, Star, Store, UserRound, UsersRound } from "lucide-react";
import { getCurrentUser, type CurrentUser } from "@/lib/auth";
import { showsStoreLink } from "@/lib/account-links";
import { ownsActiveStore } from "@/lib/stores";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { enrollRows } from "@/lib/enroll-rows";
import { listMyEnrollments } from "@/lib/enrollments";
import { relative } from "@/lib/format";
import { zonedClock } from "@/lib/hours";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { logoutEverywhere } from "@/app/(auth)/actions";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Mascot } from "@/components/brand/mascot";
import { DeviceEnrollments, EnrollSection } from "@/components/site/enrollment/enroll-list";
import { InstallCard } from "@/components/pwa/install-card";
import { getUserLoyaltyCards } from "@/lib/loyalty-server";
import { currentCity } from "@/lib/city";
import { getCardOffers } from "@/lib/queries/card-offers";
import { AccountForm, CreatePasswordForm, DeleteAccountForm, PasswordForm } from "./profile-forms";
import { Card, Insight, Peek, RowLink, Stage, UsageRow } from "./parts";
import { Art, LogoutButton, YouTab, type Counts } from "./hub";
import { ActivityFilters } from "./activity-filters";
import { ProfileNav } from "./profile-nav";
import { ScrollToHash } from "@/components/site/scroll-to-hash";
import { SavedAddressesList } from "./saved-addresses-card";
import { BackLink } from "@/components/ui/back-link";
import { PROFILE_ART, profileTab, type ProfileTab } from "@/lib/profile-hub";
import { membershipsOf } from "@/lib/staff";
import { network } from "@/lib/courier/gate";
import { storePending } from "@/lib/courier/queries-store";
import { ClientsLeaving } from "@/components/painel/clients-leaving";
import { leavingLines } from "@/components/painel/courier/leaving";
import { savingsInsight } from "@/lib/order-history";
import { isOver, nextHint } from "@/lib/my-agenda";
import { myAgenda } from "@/lib/my-agenda-server";
import { myCoupons } from "@/lib/referral";
import { listSavedAddresses, MAX_SAVED_ADDRESSES } from "@/lib/saved-addresses";
import { ThemePicker } from "@/components/theme/theme-picker";
import { ERASED_BUYER_TEXT, ERASED_STORE_TEXT } from "@/lib/legal";

export const metadata: Metadata = { title: "Perfil" };

type Tab = ProfileTab;
type Por = "pedidos" | "avaliacoes";
type Periodo = "7d" | "30d" | "tudo";

const TABS: { key: Tab; label: string; icon: ReactNode; caption: string }[] = [
  { key: "voce", label: "Você", icon: <UserRound />, caption: "" },
  { key: "dados", label: "Dados da conta", icon: <IdCard />, caption: "Nome e WhatsApp que a loja vê quando você faz um pedido." },
  { key: "enderecos", label: "Endereços", icon: <MapPin />, caption: "Para pedir com um toque, sem digitar de novo." },
  { key: "atividade", label: "Atividade", icon: <BarChart3 />, caption: "Onde você mais compra e o que a gente notou." },
  { key: "seguranca", label: "Segurança", icon: <Lock />, caption: "Senha, acesso e exclusão da conta." },
  { key: "app", label: "App", icon: <Smartphone />, caption: "Instale o Vitraa, escolha o tema e ache os atalhos do seu negócio." },
];

const REVIEWS_SHOWN = 6;

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : null;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function href(params: { aba?: Tab; por?: Por; periodo?: Periodo }) {
  const q = new URLSearchParams();
  if (params.aba && params.aba !== "voce") q.set("aba", params.aba);
  if (params.por) q.set("por", params.por);
  if (params.periodo && params.periodo !== "tudo") q.set("periodo", params.periodo);
  const s = q.toString();
  return s ? `/perfil?${s}` : "/perfil";
}

/* ---------------------------------- página --------------------------------- */

export default async function ProfilePage(props: PageProps<"/perfil">) {
  const user = await getCurrentUser();
  if (!user) return <GuestProfile />;

  const sp = await props.searchParams;
  const tab = profileTab(sp);

  const [visible, city] = await Promise.all([visibleStoreWhere(), currentCity()]);
  const [favorites, reviewCount, orderCount, cards, offers, addresses, teams, gifts, completed, agenda] = await Promise.all([
    // só as que /favoritos mostra: loja que saiu do app não conta
    db.favorite.count({ where: { userId: user.id, store: visible } }),
    db.review.count({ where: { userId: user.id } }),
    db.order.count({ where: { userId: user.id, hiddenAt: null } }),
    tab === "voce" ? getUserLoyaltyCards(user.id) : Promise.resolve([]),
    tab === "voce" ? getCardOffers(user.id, city) : Promise.resolve([]),
    tab === "voce" || tab === "enderecos" ? listSavedAddresses(user.id) : Promise.resolve([]),
    tab === "voce" || tab === "app" ? membershipsOf(user.id) : Promise.resolve([]),
    tab === "voce" ? myCoupons(user.id) : Promise.resolve([]),
    // só estes pedem nota em /pedidos
    tab === "voce" ? db.order.count({ where: { userId: user.id, hiddenAt: null, channel: "APP", status: "COMPLETED" } }) : Promise.resolve(0),
    tab === "voce" ? myAgenda(user.id) : Promise.resolve([]),
  ]);
  // admin dono de loja (ex.: a loja de teste) também ganha o atalho para o painel do lojista
  const storeLink = showsStoreLink(user.role, user.role === "ADMIN" && (tab === "voce" || tab === "app") ? await ownsActiveStore(user.id) : user.role === "MERCHANT");
  // rede de motoboys: a entrada some com a rede desligada, menos para quem já tem cadastro
  const [courier, net] = await Promise.all([
    tab === "voce" || tab === "app" || tab === "seguranca" ? db.courierProfile.findUnique({ where: { userId: user.id }, select: { id: true } }) : null,
    tab === "app" ? network() : null,
  ]);
  const leaving = tab === "seguranca" && courier ? await courierPending(courier.id, new Date()) : null;
  const shopLeaving = tab === "seguranca" && user.role === "MERCHANT" ? leavingLines(await storePending(user.id, new Date())) : [];
  const clients = tab === "seguranca" && user.role === "MERCHANT" ? await db.storeClient.count({ where: { light: false, store: { ownerId: user.id, deletedAt: null } } }) : 0;
  const counts = { favorites, reviewCount, orderCount };
  const now = new Date();
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="mx-auto max-w-[1040px] px-4 md:pb-12 sm:px-6">
      <div className="md:grid md:grid-cols-[210px_minmax(0,1fr)] md:gap-10 lg:gap-14">
        {/* menu lateral (desktop), como "Configurações" do app de referência */}
        <aside className="hidden md:block">
          <div className="sticky top-24 pt-10">
            <h1 className="px-3 text-[22px] font-bold tracking-[-0.02em] text-ink">Perfil</h1>
            <ProfileNav value={tab} items={TABS.map((t) => ({ key: t.key, href: href({ aba: t.key }), icon: t.icon, label: t.label, count: t.key === "atividade" ? orderCount + reviewCount : 0 }))} />
          </div>
        </aside>

        <div className="pf relative isolate min-w-0">
          <Stage low={tab !== "voce"} />
          {/* celular: o Perfil é uma lista; cada item abre a sua tela, com a volta no topo */}
          {tab === "voce" ? (
            <h1 className="pt-3 text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px] md:hidden">Perfil</h1>
          ) : (
            <header className="pt-3 md:pt-10">
              <h1 className="sr-only md:hidden">Perfil</h1>
              <div className="flex items-center gap-2.5">
                <BackLink exact href="/perfil" aria-label="Voltar para o Perfil" className="glass glass-still glass-touch -ml-1 grid size-10 shrink-0 place-items-center rounded-full text-ink md:hidden">
                  <ChevronLeft className="size-5" aria-hidden />
                </BackLink>
                <h2 className="text-[20px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[24px] md:text-[30px]">{current.label}</h2>
              </div>
              <p className="mt-2 text-[13px] leading-snug text-fg-2 sm:text-[14px] md:mt-1">{current.caption}</p>
            </header>
          )}

          <div key={tab} className="mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-5 sm:gap-4 md:mt-6">
            {tab === "voce" && <YouTab user={user} counts={counts} completed={completed} cards={cards} offers={{ list: offers, city: city.name }} addresses={addresses.length} teams={teams} gifts={gifts} storeLink={storeLink} courier={Boolean(courier)} agenda={agenda.some((i) => !isOver(i, now)) ? nextHint(agenda, now) : null} />}
            {tab === "dados" && (
              <Card className="rise">
                <AccountForm name={user.name} email={user.email} phone={user.phone} />
              </Card>
            )}
            {tab === "enderecos" && (
              <Card className="rise">
                <SavedAddressesList addresses={addresses} max={MAX_SAVED_ADDRESSES} />
              </Card>
            )}
            {tab === "atividade" && <ActivityTab user={user} counts={counts} sp={sp} />}
            {tab === "seguranca" && <SecurityTab user={user} courier={leaving} shop={shopLeaving} clients={clients} />}
            {tab === "app" && <AppTab user={user} storeLink={storeLink} teamLink={teams.length > 0} courierLink={courier ? "MINE" : net?.mode !== "OFF" ? "JOIN" : null} />}
          </div>

          {tab === "voce" && <LogoutButton className="mt-5 md:mt-6 md:w-fit" />}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- atividade -------------------------------- */

function partOfDay(h: number) {
  if (h >= 5 && h < 11) return "de manhã";
  if (h >= 11 && h < 14) return "na hora do almoço";
  if (h >= 14 && h < 18) return "à tarde";
  if (h >= 18 && h < 24) return "à noite";
  return "de madrugada";
}
/** início do período (fora do componente: depende da hora atual) */
function periodStart(p: Periodo) {
  return p === "tudo" ? undefined : new Date(Date.now() - (p === "7d" ? 7 : 30) * 86_400_000);
}
function topOf(counts: Map<string, number>) {
  let best: [string, number] | null = null;
  for (const e of counts) if (!best || e[1] > best[1]) best = e;
  return best;
}

async function ActivityTab({
  user,
  counts,
  sp,
}: {
  user: CurrentUser;
  counts: Counts;
  sp: Record<string, string | string[] | undefined>;
}) {
  const por: Por = pick(sp.por, ["pedidos", "avaliacoes"] as const) ?? (counts.orderCount > 0 ? "pedidos" : "avaliacoes");
  const periodo: Periodo = pick(sp.periodo, ["7d", "30d", "tudo"] as const) ?? "tudo";
  const since = periodStart(periodo);
  const when = since ? { createdAt: { gte: since } } : {};

  const storeSel = { id: true, name: true, slug: true, logoUrl: true, brandColor: true, category: { select: { name: true } } } as const;
  const [groups, favStores, orders, reviews, avg, enrollments] = await Promise.all([
    por === "pedidos"
      ? db.order.groupBy({ by: ["storeId"], where: { userId: user.id, hiddenAt: null, status: { not: "CANCELLED" }, ...when }, _count: { _all: true } })
      : db.review.groupBy({ by: ["storeId"], where: { userId: user.id, ...when }, _count: { _all: true } }),
    db.favorite.findMany({ where: { userId: user.id }, select: { store: { select: { category: { select: { name: true } } } } } }),
    db.order.findMany({
      where: { userId: user.id, hiddenAt: null, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { createdAt: true, discount: true, store: { select: { state: true, category: { select: { name: true } } } } },
    }),
    db.review.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, rating: true, comment: true, reply: true, createdAt: true, store: { select: storeSel } },
    }),
    db.review.aggregate({ where: { userId: user.id }, _avg: { rating: true } }),
    listMyEnrollments(user.id),
  ]);

  // ranking de lojas
  const sorted = groups.map((g) => ({ storeId: g.storeId, n: g._count._all })).sort((a, b) => b.n - a.n);
  const total = sorted.reduce((s, g) => s + g.n, 0);
  const top = sorted.slice(0, 5);
  const stores = top.length
    ? await db.store.findMany({ where: { id: { in: top.map((t) => t.storeId) } }, select: storeSel })
    : [];
  const byId = new Map(stores.map((s) => [s.id, s]));
  // mesma regra da página da loja: a que saiu do app aparece sem link (daria "não encontrada")
  const shownIds = [...new Set([...stores.map((s) => s.id), ...reviews.map((r) => r.store.id)])];
  const openStores = shownIds.length
    ? new Set((await db.store.findMany({ where: { AND: [{ id: { in: shownIds } }, await visibleStoreWhere()] }, select: { id: true } })).map((s) => s.id))
    : new Set<string>();
  const unit = por === "pedidos" ? (["pedido", "pedidos"] as const) : (["avaliação", "avaliações"] as const);

  // o que a gente notou
  const insights: { tag: string; title: string; caption: string }[] = [];
  const cats = new Map<string, number>();
  const bump = (name?: string) => name && cats.set(name, (cats.get(name) ?? 0) + 1);
  favStores.forEach((f) => bump(f.store.category.name));
  orders.forEach((o) => bump(o.store.category.name));
  reviews.forEach((r) => bump(r.store.category.name));
  const cat = topOf(cats);
  if (cat && cat[1] >= 2) {
    const from = [favStores.length && "favoritas", reviews.length && "avaliações", orders.length && "pedidos"].filter(Boolean) as string[];
    insights.push({
      tag: "Categoria",
      title: `Você curte mais ${cat[0]}`,
      caption: `contado nas suas ${from.length > 1 ? `${from.slice(0, -1).join(", ")} e ${from.at(-1)}` : from[0]}`,
    });
  }
  if (orders.length >= 3) {
    const hours = new Map<string, number>();
    const parts = new Map<string, number>();
    for (const o of orders) {
      const h = Math.floor(zonedClock(o.createdAt, storeZone(o.store.state)).minutes / 60);
      hours.set(String(h), (hours.get(String(h)) ?? 0) + 1);
      const p = partOfDay(h);
      parts.set(p, (parts.get(p) ?? 0) + 1);
    }
    insights.push({
      tag: "Horário",
      title: `Você pede mais ${topOf(parts)![0]}`,
      caption: `quase sempre por volta das ${topOf(hours)![0]}h · em ${plural(orders.length, "pedido", "pedidos")}`,
    });
  }
  const savings = savingsInsight(orders);
  if (savings) insights.push(savings);
  if (counts.reviewCount >= 2 && avg._avg.rating) {
    insights.push({
      tag: "Avaliações",
      title: `Sua nota média é ${avg._avg.rating.toFixed(1).replace(".", ",")}`,
      caption: `em ${plural(counts.reviewCount, "avaliação", "avaliações")} · as lojas agradecem`,
    });
  }

  type ReviewRow = (typeof reviews)[number];
  const reviewItem = (r: ReviewRow) => {
    const open = openStores.has(r.store.id);
    const head = (
      <>
        <StoreLogo name={r.store.name} logoUrl={r.store.logoUrl} color={r.store.brandColor} size={36} />
        <span className="grid min-w-0 flex-1 leading-tight">
          <b className="truncate text-[14px] sm:text-[14.5px] font-semibold text-ink group-hover:underline">{r.store.name}</b>
          <span className="text-[12px] sm:text-[12.5px] text-fg-3">
            {relative(r.createdAt)}
            {!open && " · Loja indisponível"}
          </span>
        </span>
        <span className="flex shrink-0 gap-px" aria-label={`${r.rating} de 5 estrelas`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Star key={i} className={cn("size-4", i <= r.rating ? "fill-amber text-amber" : "fill-raised text-raised")} strokeWidth={0} />
          ))}
        </span>
      </>
    );
    return (
      <li key={r.id} className="px-1 py-3.5 first:pt-0">
        {open ? (
          <Link href={`/loja/${r.store.slug}#avaliacoes`} className="group flex items-center gap-3">
            {head}
          </Link>
        ) : (
          <div className="flex items-center gap-3">{head}</div>
        )}
        {r.comment && <p className="mt-2 whitespace-pre-line pl-12 text-[13px] sm:text-[14px] leading-relaxed text-fg">{r.comment}</p>}
        {r.reply && (
          <p className="ml-12 mt-2 whitespace-pre-line rounded-[14px] bg-sunken px-3 py-2 text-[12.5px] sm:text-[13px] text-fg-2">
            <b className="font-medium text-ink">Resposta da loja:</b> {r.reply}
          </p>
        )}
      </li>
    );
  };

  const periods: { key: Periodo; label: string }[] = [
    { key: "7d", label: "7 dias" },
    { key: "30d", label: "Mês" },
    { key: "tudo", label: "Tudo" },
  ];

  return (
    <>
      <EnrollSection title="Cursos e matrículas" rows={enrollRows(enrollments)} />
      <DeviceEnrollments exclude={enrollments.map((e) => e.id)} title="Matrículas pedidas neste aparelho sem entrar na conta" />
      <Card
        className="rise"
        title="Onde você mais compra"
        action={
          <ActivityFilters por={por} periodo={periodo} periods={periods} />
        }
      >
        {top.length ? (
          <ul className="-mx-2 grid gap-0.5 rounded-[20px] bg-card/60 p-1.5 ring-1 ring-line">
            {top.map((t, i) => {
              const s = byId.get(t.storeId);
              if (!s) return null;
              return (
                <UsageRow
                  key={t.storeId}
                  href={openStores.has(s.id) ? `/loja/${s.slug}` : undefined}
                  leading={<StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={34} />}
                  name={s.name}
                  sub={s.category.name}
                  count={plural(t.n, unit[0], unit[1])}
                  ratio={total ? t.n / total : 0}
                  bar={t.n / top[0].n}
                  d={i}
                />
              );
            })}
          </ul>
        ) : (
          <p className="rounded-[18px] bg-sunken/70 px-4 py-6 text-center text-[13px] sm:text-[14px] text-fg-2">
            {por === "pedidos" ? "Nenhum pedido" : "Nenhuma avaliação"} {periodo === "tudo" ? "ainda" : "nesse período"}.{" "}
            {periodo !== "tudo" ? (
              <Link href={href({ aba: "atividade", por })} className="font-medium text-ink underline">
                Ver tudo
              </Link>
            ) : (
              <Link href="/" className="font-medium text-ink underline">
                Explorar lojas
              </Link>
            )}
          </p>
        )}
        <p className="mt-3 text-[12px] sm:text-[12.5px] leading-snug text-fg-3">
          Contado {por === "pedidos" ? "nos seus pedidos feitos pelo app" : "nas suas avaliações"}
          {since ? (periodo === "7d" ? " dos últimos 7 dias" : " dos últimos 30 dias") : ""}. Toque numa loja para abrir.
        </p>
      </Card>

      <Card className="rise overflow-hidden" title="O que a gente notou">
        <ul className="grid max-w-[440px] gap-4 sm:gap-5 pb-16 sm:pb-6">
          {insights.length ? (
            insights.map((it, i) => <Insight key={it.tag} tag={it.tag} title={it.title} caption={it.caption} d={i} />)
          ) : (
            <Insight tag="Em breve" title="Ainda estamos te conhecendo" caption="favorite lojas, avalie e faça pedidos: a gente conta aqui o que notar" />
          )}
        </ul>
        <Peek />
      </Card>

      <div>
        <ScrollToHash id="avaliacoes" />
      <Card id="avaliacoes" title="Minhas avaliações" caption={counts.reviewCount ? plural(counts.reviewCount, "avaliação", "avaliações") : undefined}>
        {reviews.length === 0 ? (
          <p className="rounded-[18px] bg-sunken/70 px-4 py-6 text-center text-[13px] sm:text-[14px] text-fg-2">
            Depois de comprar, conte como foi na página da loja. Sua avaliação ajuda o comércio da Região.
          </p>
        ) : (
          <>
            <ul className="-mx-1 divide-y divide-line">{reviews.slice(0, REVIEWS_SHOWN).map(reviewItem)}</ul>
            {reviews.length > REVIEWS_SHOWN && (
              <details className="group -mx-1 border-t border-line">
                <summary className="flex h-11 cursor-pointer list-none items-center justify-center gap-1.5 text-[13px] sm:text-[13.5px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">Ver todas as {plural(reviews.length, "avaliação", "avaliações")}</span>
                  <span className="hidden group-open:inline">Mostrar menos</span>
                </summary>
                <ul className="divide-y divide-line border-t border-line">{reviews.slice(REVIEWS_SHOWN).map(reviewItem)}</ul>
              </details>
            )}
          </>
        )}
      </Card>
      </div>
    </>
  );
}

/* --------------------------------- segurança -------------------------------- */

/** O que o motoboy ainda tem com as lojas. Só avisa: excluir a conta nunca fica preso a isso */
async function courierPending(profileId: string, now: Date): Promise<{ booked: number; open: number }> {
  const [booked, open] = await Promise.all([
    db.courierDay.count({ where: { profileId, cancelledAt: null, noShowAt: null, endedAt: null, endsAt: { gt: now } } }),
    db.courierDay.count({ where: { profileId, noShowAt: null, receivedAt: null, OR: [{ cancelledAt: null, endedAt: { not: null } }, { lateFeeCents: { gt: 0 } }] } }),
  ]);
  return { booked, open };
}

function SecurityTab({ user, courier, shop, clients }: { user: CurrentUser; courier: { booked: number; open: number } | null; /** o que a loja dele ainda tem com motoboys */ shop: string[]; /** fichas de pacientes da loja dele */ clients: number }) {
  return (
    <>
      {user.passwordSet ? (
        <Card id="senha" className="rise" title="Senha" caption="Ao trocar, os outros aparelhos conectados saem da conta.">
          <PasswordForm />
        </Card>
      ) : (
        <Card id="senha" className="rise" title="Senha">
          <CreatePasswordForm email={user.email} />
        </Card>
      )}
      <Card className="rise" title="Sessão">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-3 text-[13px] sm:text-[14px] text-fg-2">
            <span className="grid size-9 sm:size-10 shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
              <ShieldCheck className="size-[17px] sm:size-[19px]" />
            </span>
            <span className="min-w-0">
              Conectado como <b className="block truncate font-semibold text-ink">{user.email}</b>
            </span>
          </p>
          <LogoutButton className="max-sm:w-full" />
        </div>
        <EverywhereForm />
      </Card>
      <div>
        <ScrollToHash id="excluir" />
      <Card id="excluir" className="rise" title="Excluir conta" caption="Veja o que sai e o que fica. Não dá para desfazer.">
        {user.role === "ADMIN" ? (
          <p className="text-[12.5px] sm:text-[13.5px] leading-relaxed text-fg-2">
            Conta de administrador não se exclui por aqui: peça a outro admin para desativá-la em Usuários.
          </p>
        ) : (
          <div className="grid gap-4">
            <ul className="grid gap-1.5 text-[12.5px] sm:text-[13.5px] leading-relaxed text-fg-2">
              <li>· Apagamos seu cadastro, favoritas, avaliações, pedidos de orçamento e os avisos no celular.</li>
              <li>· Os pedidos ficam no histórico das lojas, mas sem seu nome, telefone, endereço, observações e respostas.</li>
              {user.role === "MERCHANT" && (
                <li>· Sua loja sai do Vitraa junto e perde CNPJ/CPF, contatos e endereço. Os pedidos dela ficam no caixa.</li>
              )}
              <li>
                · {ERASED_BUYER_TEXT}{" "}
                <Link href="/privacidade#codigo" className="font-medium text-ink underline underline-offset-2">
                  Saiba mais
                </Link>
              </li>
              {user.role === "MERCHANT" && <li>· {ERASED_STORE_TEXT}</li>}
              <li>· Pedidos em andamento{user.role === "MERCHANT" ? ", seus ou da loja," : ""} precisam terminar antes.</li>
              <ClientsLeaving count={clients} />
              {shop.map((line) => (
                <li key={line} className="font-medium text-ink">· {line}</li>
              ))}
              {courier && (
                <li>
                  · Seu cadastro de motoboy sai junto. Contratos fechados ficam guardados, cifrados, até o prazo deles.{" "}
                  <Link href="/excluir-conta#motoboys" className="font-medium text-ink underline underline-offset-2">
                    Veja o que sai e o que fica
                  </Link>
                </li>
              )}
              {courier && courier.booked > 0 && (
                <li className="font-medium text-ink">
                  · Você tem {plural(courier.booked, "dia marcado", "dias marcados")} como motoboy. {courier.booked === 1 ? "Ele será desmarcado" : "Eles serão desmarcados"}, e a loja recebe um aviso.
                </li>
              )}
              {courier && courier.open > 0 && (
                <li className="font-medium text-ink">
                  · Falta confirmar o pagamento de {plural(courier.open, "dia", "dias")} de trabalho. Depois de excluir, você não vê mais esses acertos aqui.
                </li>
              )}
            </ul>
            <DeleteAccountForm hasPassword={user.passwordSet} withStore={user.role === "MERCHANT"} />
            <p className="text-[12px] sm:text-[12.5px] text-fg-3">
              Prefere pedir por e-mail? Veja{" "}
              <Link href="/excluir-conta" className="font-medium text-ink underline underline-offset-2">
                como excluir sua conta
              </Link>
              .
            </p>
          </div>
        )}
      </Card>
      </div>
    </>
  );
}

/* ------------------------------------ app ----------------------------------- */

function AppTab({ user, storeLink, teamLink, courierLink }: { user: CurrentUser; storeLink: boolean; teamLink: boolean; courierLink: "MINE" | "JOIN" | null }) {
  return (
    <>
      <InstallCard dismissible={false} />
      <div className="rise overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float">
        <div className="divide-y divide-line">
          <ThemePicker />
          <RowLink href="/baixar" icon={<Smartphone />} title="Baixe o app" hint="Instale no celular ou no computador" />
          {storeLink && <RowLink href="/painel" icon={<Store />} title="Minha loja" hint="Vitrine, cupons, destaques e resultados" />}
          {teamLink && <RowLink href="/equipe" icon={<UsersRound />} title="Meu trabalho" hint="Pedidos e entregas da loja em que você trabalha" />}
          {courierLink === "MINE" && <RowLink href="/motoboys/meu" icon={<Bike />} title="Meus trabalhos de motoboy" hint="Vagas, combinados e perfil" />}
          {courierLink === "JOIN" && <RowLink href="/motoboys" icon={<Bike />} title="Motoboys" hint="Entregue para lojas da Região" />}
          {user.role === "ADMIN" && <RowLink href="/admin" icon={<Shield />} title="Painel admin" hint="Caixa, lojas, planos e destaques" />}
          {user.role === "CUSTOMER" && (
            <RowLink href="/cadastro/empresa" icon={<Store />} title="Tem uma loja ou empresa?" hint="Cadastre e apareça pra toda a Região" />
          )}
          <RowLink href="/termos" icon={<FileText />} title="Termos de uso" />
          <RowLink href="/privacidade" icon={<ShieldCheck />} title="Privacidade" />
        </div>
      </div>
    </>
  );
}

/* ---------------------------------- comum ---------------------------------- */

/** Celular perdido: derruba a conta em todos os aparelhos */
function EverywhereForm() {
  return (
    <LogoutForm action={logoutEverywhere} className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
      <p className="min-w-0 text-[12.5px] sm:text-[13px] text-fg-2">Perdeu o celular ou entrou em outro aparelho?</p>
      <button
        type="submit"
        className="hit relative inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] sm:text-[13px] font-semibold text-ink underline-offset-4 transition-colors hover:bg-hover hover:underline"
      >
        Sair de todos os aparelhos
      </button>
    </LogoutForm>
  );
}

/* --------------------------------- visitante -------------------------------- */

function GuestProfile() {
  const perks = [
    { art: PROFILE_ART.pedidos, title: "Acompanhe cada pedido ao vivo", caption: "Do envio até chegar na sua casa" },
    { art: PROFILE_ART.favoritas, title: "Guarde as lojas que você mais gosta", caption: "E ache todas num toque" },
    { art: PROFILE_ART.cupons, title: "Use os cupons das lojas da Região", caption: "Desconto, frete grátis e brindes" },
    { art: PROFILE_ART.avaliacoes, title: "Conte como foi", caption: "Sua nota aparece na página da loja" },
  ];
  return (
    <div className="mx-auto max-w-[620px] px-4 pt-3 sm:px-6 md:pb-12 md:pt-10">
      <div className="pf relative isolate grid gap-3 sm:gap-4">
        <Stage guest />
      <h1 className="text-[22px] sm:text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink md:text-[32px]">Perfil</h1>

      <section className="glass glass-still rounded-[24px] px-4 pb-4 pt-5 text-center sm:rounded-[28px] sm:px-8 sm:pb-8 sm:pt-7">
        <span className="relative inline-block">
          <Mascot priority className="w-[104px] drop-shadow-[0_14px_14px_rgb(120_40_10/.18)] sm:w-[148px]" />
        </span>
        <h2 className="relative mt-3 sm:mt-4 text-[18px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">Você ainda não entrou</h2>
        <p className="relative mx-auto mt-1.5 max-w-[340px] text-[13px] sm:text-[14.5px] leading-snug text-fg-2">
          Entre para salvar suas lojas favoritas, avaliar e acompanhar seus pedidos.
        </p>
        <div className="relative mt-4 sm:mt-6 grid gap-2.5 sm:grid-cols-2">
          <Link
            href="/entrar?next=%2Fperfil"
            className="inline-flex h-11 sm:h-12 items-center justify-center rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-transform active:scale-[.97]"
          >
            Entrar
          </Link>
          <Link
            href="/cadastro?next=%2Fperfil"
            className="glass glass-still glass-in glass-touch inline-flex h-11 sm:h-12 items-center justify-center rounded-full text-[14.5px] sm:text-[15px] font-semibold text-ink"
          >
            Criar conta grátis
          </Link>
        </div>
      </section>

      <Card className="rise" title="Com sua conta você pode">
        <ul className="grid gap-3 sm:gap-4">
          {perks.map((p) => (
            <li key={p.title} className="flex items-center gap-3.5">
              <Art src={p.art} className="size-[46px] sm:size-[54px]" />
              <span className="grid min-w-0 leading-tight">
                <b className="text-[14px] font-semibold tracking-[-0.01em] text-ink sm:text-[16px]">{p.title}</b>
                <span className="mt-0.5 text-[12.5px] leading-snug text-fg-2 sm:text-[13.5px]">{p.caption}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <div className="rise overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float" style={{ "--d": 2 } as CSSProperties}>
        <div className="divide-y divide-line">
          <ThemePicker />
          <RowLink href="/baixar" icon={<Smartphone />} title="Baixe o app" hint="Instale no celular ou no computador" />
        </div>
      </div>

      <p className="mt-2 text-center text-[12px] text-fg-3">
        <Link href="/termos" className="hit relative inline-block hover:text-ink hover:underline">
          Termos de uso
        </Link>{" "}
        ·{" "}
        <Link href="/privacidade" className="hit relative inline-block hover:text-ink hover:underline">
          Privacidade
        </Link>{" "}
        ·{" "}
        <Link href="/excluir-conta" className="hit relative inline-block hover:text-ink hover:underline">
          Excluir conta
        </Link>
      </p>
      </div>
    </div>
  );
}
