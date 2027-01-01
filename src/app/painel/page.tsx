import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ArrowRight, BadgePercent, Banknote, Bike, CalendarClock, Check, ChevronDown, ChevronRight, CirclePlus, ClipboardList, Clock, ContactRound, Gift, GraduationCap, ImageOff, Images, Megaphone, MessageCircleQuestionMark, MessageSquareText, PackageCheck, PackagePlus, PackageX, Printer, QrCode, Star, TicketPercent, UserRoundCheck, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { AcceptingSwitch } from "@/components/painel/accepting-switch";
import { AlertsCard } from "@/components/painel/alerts-card";
import { Ring } from "@/components/painel/ring";
import { SalesCard } from "@/components/painel/sales-card";
import { HomeLead } from "@/components/painel/home/home-lead";
import { LeadStepCard } from "@/components/painel/home/lead-parts";
import { TradeAsk } from "@/components/painel/home/trade-ask";
import { StoreStatusBanner } from "@/components/painel/status-banner";
import { NextUp } from "@/components/painel/agenda/next-up";
import { GuideInvite } from "@/components/painel/guide-invite";
import { DoorStrip } from "@/components/painel/courier/door-strip";
import { SURFACE } from "@/components/painel/surface";
import { WeekBars } from "@/components/painel/week-bars";
import { ItemArt } from "@/components/site/item-art";
import { PilotCertificate } from "@/components/pilot/pilot";
import { isAndroidApp } from "@/lib/app-mode-server";
import { countStuckItems } from "@/lib/addons-server";
import { agendaDay } from "@/lib/agenda-blocks";
import { nextToday } from "@/lib/agenda-home";
import { requireMerchant } from "@/lib/auth";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { clientsReady } from "@/lib/clients/secret";
import { deskDays } from "@/lib/courier/queries-store";
import { peopleOf } from "@/lib/client-card";
import { lightToCall } from "@/lib/clients/light";
import { db } from "@/lib/db";
import { discreetStore } from "@/lib/discreet-store";
import { date, elapsedText, money, number } from "@/lib/format";
import { ACCEPTED, agendaOpens, cellsOf, homeOf, keepsSecret, type HomeGroup, type HomeShortcut } from "@/lib/home-kit";
import { loadLead } from "@/lib/home/lead";
import { offPeriod } from "@/lib/home/period-agenda";
import { NO_LEAD, type HomeCtx } from "@/lib/home/types";
import { homeUse } from "@/lib/home/use";
import { PRO_WORDS } from "@/lib/home/words";
import { openState } from "@/lib/hours";
import { orderPanelUrl } from "@/lib/order-details";
import { acceptingNow, resumeText } from "@/lib/order-pause";
import { promoShortcut } from "@/lib/painel-app-mode";
import { attentionItems, type AttentionItem, type AttentionKey } from "@/lib/painel-attention";
import { isShown, panelKit } from "@/lib/painel-kit";
import { slotDay } from "@/lib/preferred-slot";
import { pushPublicKey } from "@/lib/push";
import { getBestSellers, getDailySeries, getStoreChecklist, getStoreToday, getWaitingOrders, hiddenPanelAreas, type WaitingOrder } from "@/lib/queries/merchant";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { validCouponWhere } from "@/lib/queries/public";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { publicStoreHref, welcomeKind } from "@/lib/store-live";
import { missingItems } from "@/lib/store-readiness";
import { onRequestReady } from "@/lib/store-review/server";
import { sectionHref } from "@/lib/store-sections";
import { needsVerification, verificationEnabled, verifyStore } from "@/lib/store-verification/run";
import { storeZone } from "@/lib/store-zone";
import { packOf } from "@/lib/trade-packs";
import { cn, initials, whatsappLink } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";

// mesmo segmento do layout: o template do painel não se aplica a esta página
// a verificação da loja em análise pode rodar depois desta página (after): até 5 min
export const maxDuration = 300;

export const metadata: Metadata = { title: { absolute: "Início · Painel Vitraa" } };

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  // os números saíram daqui para Desempenho: endereço antigo (favorito, aba aberta) segue para lá
  if (typeof sp.ver === "string" || typeof sp.periodo === "string") {
    const q = new URLSearchParams();
    if (typeof sp.ver === "string") q.set("ver", sp.ver);
    if (typeof sp.periodo === "string") q.set("periodo", sp.periodo);
    redirect(`/painel/desempenho?${q}`);
  }
  const { user, store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const settings = await getSettings();
  // loja em análise: retoma a verificação automática se ela se perdeu (função encerrada no meio)
  let checking = false;
  if (store.status === "PENDING" && verificationEnabled()) {
    const last = await db.storeVerification.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { status: true } });
    checking = !last || last.status === "RUNNING";
    if ((await needsVerification(store.id)) && (await rateLimit(`verify:${store.id}`, 2, 600)).ok) {
      const storeId = store.id;
      const trigger = last ? "retry" : "signup";
      after(() => verifyStore(storeId, { trigger }).then(() => undefined));
    }
  }
  const welcome = sp["bem-vindo"] === "1" ? welcomeKind(store.status) : null;

  const now = new Date();
  const tz = storeZone(store.state);
  // horário marcado ligado: o Início mostra quem vem agora
  const booking = parseBooking(store.booking);
  const timed = timeBookingOn(booking, store.openingHours);
  // ligada, mas sem horário de funcionamento: ninguém marca, e quem já marcou continua à vista
  const byHour = booking.mode === "TIME";
  const kit = panelKit(store, clientsReady());
  const day = slotDay(now, 0, tz);
  // quem tem ficha marca consulta mesmo sem abrir horários no app
  const agendaToday = byHour || kit.people ? agendaDay(store.id, day, now) : null;
  const pack = packOf({ ...store, categorySlug: store.category.slug, timed: byHour });
  const loadHome = async () => {
    const extraCategory = store.extraCategoryId ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null;
    const discreet = discreetStore({ ...store, extraCategory });
    const use = await homeUse(store, kit, { timed: byHour, discreet });
    const home = homeOf(store, kit, pack, use);
    const ctx: HomeCtx = { store, home, kit, pack, timed, discreet, inApp, now, today: day, tz, day: agendaToday };
    const calls = use.customers && store.status === "ACTIVE" && CALLS_BACK.has(home.group);
    const [lead, toCall, bestSellers, accepted] = await Promise.all([loadLead(ctx), calls ? lightToCall(store.id, day).then((c) => c.count) : 0, home.bestTitle ? getBestSellers(store.id, tz, now) : [], home.group in OFF_LEAD ? db.order.groupBy({ by: ["status"], where: { storeId: store.id, channel: "APP", status: { in: ["ACCEPTED", "READY"] }, ...OFF_LEAD[home.group]!(day, now) }, _count: true }) : []]);
    // uma linha só: a de Clientes. Os do retorno pelo serviço continuam no número "Para voltar", que abre a Agenda
    const found = toCall && lead.block === "agenda" && lead.data ? { ...lead, data: { ...lead.data, call: null } } : lead;
    return { ctx, found, toCall, bestSellers, accepted };
  };
  const [{ ctx, found, toCall, bestSellers, accepted }, today, week, checklist, productCount, activeCoupons, unanswered, activePromos, pendingPromos, cheapestAd, vehicleCount, soldOut, noPhoto, devices, pushKey, waitingOrders, quotes, stuck, desk, enrollments, agenda, onRequest, hidden] = await Promise.all([
    loadHome(),
    getStoreToday(store.id, tz, now),
    getDailySeries(store.id, 7, tz),
    getStoreChecklist(store, kit, pack),
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id, ...validCouponWhere(now) } }),
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" }, hiddenAt: null } }),
    db.promotion.count({ where: { storeId: store.id, status: "ACTIVE", endsAt: { gte: now } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    db.adProduct.findFirst({ where: { active: true }, orderBy: { pricePerDay: "asc" }, select: { pricePerDay: true } }),
    store.sellsVehicles ? db.vehicle.count({ where: { storeId: store.id, status: { not: "SOLD" } } }) : 0,
    // acabou o estoque ou tem cliente esperando voltar (o que a loja só tirou do ar não conta)
    db.product.count({ where: { storeId: store.id, available: false, OR: [{ stock: { lte: 0 } }, { stockAlerts: { some: {} } }] } }),
    db.product.count({ where: { storeId: store.id, imageUrl: null } }),
    db.pushSubscription.count({ where: { userId: user.id } }),
    pushPublicKey(),
    // a mais: os que já estão na agenda de hoje saem do cartão
    getWaitingOrders(store.id, now, WAITING + 4),
    getQuoteDesk(store.id),
    countStuckItems(store.id),
    deskDays(store.id, now),
    getEnrollmentDesk(store.id),
    agendaToday && nextToday(store.id, now, tz, agendaToday),
    onRequestReady(store),
    hiddenPanelAreas(store, kit, tz, now),
  ]);

  const hours = openState(store.openingHours, now, tz);
  const live = store.status === "ACTIVE";
  const noItems = missingItems(store, productCount);
  const publicHref = publicStoreHref(store);
  const minAdPrice = cheapestAd?.pricePerDay ?? null;
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const service = kind === "service";
  const { home } = ctx;
  const agendaOn = agendaOpens(ctx);
  const byAgenda = home.group === "clients" || home.byDay;
  // suspensa ou recusada: o próximo passo é falar com o suporte, no aviso do topo
  const down = !live && store.status !== "PENDING";
  // bloco só com conselho cede o lugar ao que vem antes: cadastrar o primeiro item, ou o suporte
  const onlyAdvice = !found.data || found.advice || ("step" in found.data && found.data.step !== null);
  // o convite para a hora marcada vem junto do primeiro cadastro: um não atrapalha o outro
  const lead = onlyAdvice && noItems && !down && found.block === "period" && found.data?.invite ? { ...found, data: { today: [], more: 0, empty: null, invite: true } } : onlyAdvice && (down || noItems) ? { ...found, block: null, ...NO_LEAD, cells: found.cells } : found;
  const first = noItems && onlyAdvice && !down && today.waiting === 0 ? firstStep(pack || service ? "serviço" : "produto", byAgenda ? "marcar" : "pedir") : null;
  // o nome do serviço pode dizer o que a pessoa trata: aqui aparecem só o nome dela e a hora
  const secret = keepsSecret(ctx);
  const answers = lead.answers ?? [];
  const waitingRows = waitingOrders.filter((o) => !answers.includes(o.id)).slice(0, WAITING).map((o) => (secret ? { ...o, items: "", imageUrl: null } : o));
  // o bloco principal, ou o cartão de quem espera resposta, já mostra a pessoa: nada em dobro
  const twice = agenda?.next?.status === "NEW" && agenda.after === 0 && waitingRows.some((o) => o.id === agenda.next!.orderId);
  const nextUp = lead.covers.includes("next") || twice ? null : agenda && (secret && agenda.next ? { ...agenda, next: { ...agenda.next, services: "" } } : agenda);
  const queue = today.waiting + today.preparing + today.ready;
  // garagem sem produtos: não recebe pedido pelo app, o cliente chama no WhatsApp (se sobrou
  // pedido de um produto apagado, a fila continua aparecendo até ele ser resolvido)
  const garageOnly = home.group === "garage" && productCount === 0 && queue === 0;
  const accepting = acceptingNow(store, now);
  const resume = resumeText(store, now, tz);
  const visits = week.reduce((n, d) => n + d.views, 0);
  const contacts = week.reduce((n, d) => n + d.contacts, 0);
  const weekRevenue = today.week.reduce((n, d) => n + d.revenue, 0);
  const weekOrders = today.week.reduce((n, d) => n + d.orders, 0);
  // regra da profissão: nada de desconto nem de anúncio como propaganda
  const noPromo = kit.quiet.includes("ads") || Boolean(pack?.careful.noPromo);
  const stepsLeft = checklist.items;
  const stepsDone = stepsLeft.filter((i) => i.done).length;
  const photoStep = stepsLeft.some((i) => i.key === "fotos" && !i.done);

  // nenhum aparelho do dono recebe aviso de pedido
  const alertsOff = live && !garageOnly && Boolean(pushKey) && devices === 0;
  const waitingFor = attentionItems({
    pixToCheck: today.pixToCheck,
    pixOrderId: today.pixOrderId,
    newQuotes: quotes.newQuotes,
    quoteId: quotes.newestQuote?.id ?? null,
    newEnrollments: enrollments.newEnrollments,
    enrollmentId: enrollments.newestEnrollment?.id ?? null,
    // o primeiro cadastro já é o passo principal, ou o primeiro da lista "Deixe a loja pronta"
    noItems: null,
    unanswered,
    onRequest: live ? onRequest : 0,
    soldOut,
    fashion: kind === "fashion",
    stuck,
    // serviço vende sem foto, e os primeiros passos já pedem as fotos
    noPhoto: service || photoStep ? 0 : noPhoto,
    pendingPayments: pendingPromos,
    inApp,
  });
  // com os números do grupo no cartão, os três da fila dão lugar a eles
  const values = garageOnly ? { vehicles: vehicleCount, views: visits } : lead.cells;
  const cells = cellsOf(home, values, { new: today.waiting, preparing: today.preparing, ready: today.ready }, { service, agenda: agendaOn, people: kit.people });
  const showsQueue = cells.some((c) => c.key === "preparing");
  const toDeliver = showsQueue ? 0 : accepted.reduce((n, s) => n + s._count, 0);
  const attention: TodoItem[] = waitingFor.filter((i) => !lead.covers.includes(i.key));
  if (toDeliver) {
    const at = attention.findIndex((i) => !i.urgent);
    attention.splice(at < 0 ? attention.length : at, 0, {
      key: "entregar",
      label: `${toDeliver === 1 ? "1 pedido" : `${number(toDeliver)} pedidos`} para ${home.salesTitle === "Vendas" ? "entregar" : "atender"}`,
      hint: "Você já aceitou. Falta concluir.",
      href: accepted.some((s) => s.status === "ACCEPTED") ? ACCEPTED : "/painel/pedidos?aba=READY",
    });
  }

  if (toCall) {
    const at = attention.findIndex((i) => !i.urgent && i.key !== "entregar");
    attention.splice(at < 0 ? attention.length : at, 0, { key: "voltar", label: `${number(toCall)} para chamar de volta`, hint: "Chegou o dia que você marcou.", href: "/painel/clientes?filtro=voltar" });
  }
  // o nome já diz a profissão: confirmar é um toque, e só quando não há ninguém esperando
  const asksTrade = pack !== null && !store.trade && !down && !welcome && today.waiting === 0 && attention.length === 0 && !lead.pending;

  const promo = promoShortcut(inApp, pendingPromos, activePromos);
  type Shortcut = { href: string; icon: ReactNode; label: string; caption: string; alert?: boolean };
  const agendaShortcut: Shortcut = agendaOn
    ? { href: "/painel/agenda", icon: <CalendarClock />, label: "Agenda", caption: agenda?.next ? `${agenda.after + 1} ainda hoje` : "Dias e horários" }
    : home.group === "classes"
      ? { href: "/painel/aulas", icon: <CalendarClock />, label: "Aulas", caption: "Regras e horários" }
      : { href: sectionHref(byHour ? "horarios" : "servico"), icon: <CalendarClock />, label: "Agenda", caption: byHour ? "Falta o horário" : "Dias e vagas" };
  const team: Shortcut = { href: "/painel/equipe", icon: <UsersRound />, label: "Equipe", caption: "Quem ajuda na loja" };
  const count = (k: "back" | "people") => (typeof lead.cells[k] === "number" ? lead.cells[k] : 0);
  const allShortcuts: Record<HomeShortcut, Shortcut> = {
    hours: { href: sectionHref("horarios"), icon: <Clock />, label: "Horários", caption: hours.label },
    agenda: agendaShortcut,
    // quem marca hora ou presta serviço sem entregar nada tem a agenda no lugar
    delivery:
      timed || service
        ? agendaShortcut
        : { href: sectionHref("entrega"), icon: <Bike />, label: "Entrega", caption: store.deliveryAvailable ? "Taxa e tempo" : "Só retirada" },
    coupons: { href: "/painel/cupons", icon: <TicketPercent />, label: "Cupons", caption: activeCoupons ? `${activeCoupons} ${activeCoupons === 1 ? "ativo" : "ativos"}` : "Criar cupom" },
    loyalty: { href: "/painel/fidelidade", icon: <Gift />, label: "Fidelidade", caption: store.loyaltyEnabled ? `${store.loyaltyGoal} compras` : "Desligado" },
    share: { href: "/painel/divulgar", icon: <QrCode />, label: "Divulgar", caption: "Cartaz e link" },
    // app da Play Store: sem "a pagar" nem convite para anunciar
    ads: promo ? { href: "/painel/destaques", icon: <Megaphone />, label: "Destaques", ...promo } : team,
    deal: { href: "/painel/promocoes", icon: <BadgePercent />, label: "Promoção", caption: "Desconto do dia" },
    printer: { href: "/painel/impressora", icon: <Printer />, label: "Impressora", caption: "Pedido no papel" },
    quotes: {
      href: "/painel/pedidos/orcamentos",
      icon: <MessageSquareText />,
      label: "Orçamentos",
      caption: quotes.newQuotes ? `${quotes.newQuotes} para responder` : "Pedidos de preço",
      alert: quotes.newQuotes > 0,
    },
    works: { href: "/painel/trabalhos", icon: <Images />, label: "Trabalhos", caption: "Fotos do que faz" },
    services: { href: "/painel/produtos", icon: <ClipboardList />, label: kit.items, caption: productCount ? `${productCount} ${productCount === 1 ? "cadastrado" : "cadastrados"}` : "Cadastrar" },
    customers: { href: "/painel/clientes", icon: <ContactRound />, label: peopleOf(store).many, caption: "Quem já veio" },
    addons: { href: "/painel/produtos/adicionais", icon: <CirclePlus />, label: "Adicionais", caption: "Extras do item" },
    clients: { href: "/painel/pacientes", icon: <ContactRound />, label: "Pacientes", caption: count("people") ? `${count("people")} ${count("people") === 1 ? "ficha" : "fichas"}` : "Cadastrar" },
    back: { href: "/painel/pacientes?filtro=voltar", icon: <UserRoundCheck />, label: "Para voltar", caption: count("back") ? `${count("back")} para chamar` : "Ninguém agora" },
    enrollments: {
      href: "/painel/pedidos/matriculas",
      icon: <GraduationCap />,
      label: "Matrículas",
      caption: enrollments.newEnrollments ? `${enrollments.newEnrollments} para responder` : "Alunos e aulas",
      alert: enrollments.newEnrollments > 0,
    },
    team,
  };
  const shortcuts = home.shortcuts.map((k) => allShortcuts[k]).filter((s) => isShown(s.href, hidden));

  const firstName = user.name.split(" ")[0];

  // "Tudo em dia" só quando é verdade: loja no ar, avisos ligados, sem passo pendente e sem pedido, orçamento nem matrícula esperando
  const allDone = live && !alertsOff && waitingFor.length === 0 && toDeliver === 0 && toCall === 0 && !lead.pending && stepsDone === stepsLeft.length && today.waiting === 0 && quotes.newQuotes === 0 && enrollments.newEnrollments === 0;
  const hour = Number(date(now, { hour: "2-digit", hourCycle: "h23", timeZone: tz }).replace(/\D/g, ""));
  const greeting = hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";

  const dayText = date(now, { weekday: "long", day: "numeric", month: "long", timeZone: tz });

  // só fala dos pedidos "de baixo" quando a fila está logo abaixo, no cartão; "Consultas pedidas hoje" é o que entrou pelo app
  const nothingToday = queue > 0 && showsQueue ? "Nenhum pedido novo hoje. Os de baixo são de outros dias" : home.byDay && home.salesTitle !== "Vendas" ? "Nenhum horário pedido hoje" : home.salesTitle === "Vendas" ? "Nenhum pedido ainda hoje" : "Nenhum pedido pelo app hoje";

  // computador: com bloco principal ou pedido esperando, eles ficam com a primeira coluna e as vendas abrem a segunda.
  // Sem eles, vendas na primeira, e os primeiros passos completam a coluna mais curta
  const front = first !== null || lead.data !== null || waitingRows.length > 0;
  const side = !front && attention.length > 3;
  const sales = garageOnly ? (
    <SalesCard
      title="Contatos"
      days={week.map((d, i) => ({
        key: d.day,
        value: d.contacts,
        figure: number(d.contacts),
        note: d.contacts ? "Gente que chamou no WhatsApp ou ligou" : i === 6 ? "Quando alguém chamar no WhatsApp ou ligar, aparece aqui" : "Ninguém chamou neste dia",
      }))}
      week={{ figure: number(contacts), note: "Gente que chamou no WhatsApp ou ligou" }}
      cells={cells}
    />
  ) : (
    <SalesCard
      // o dinheiro é do que foi pedido no dia, não de quem vem nele
      title={home.salesTitle === "Vendas" ? "Vendas" : `${home.salesTitle} ${home.salesTitle === "Consultas" ? "pedidas" : "pedidos"}`}
      prefix="R$"
      days={today.week.map((d, i) => ({
        key: d.day,
        value: d.revenue,
        figure: bare(d.revenue),
        note: i < 6 ? orderCount(d.orders) : [d.orders ? orderCount(d.orders) : nothingToday, today.yesterday.revenue > 0 && `ontem ${money(today.yesterday.revenue)}`].filter(Boolean).join(" · "),
      }))}
      week={{ figure: bare(weekRevenue), note: orderCount(weekOrders) }}
      cells={cells}
    >
      {live && <AcceptingSwitch accepting={accepting} resume={resume} />}
    </SalesCard>
  );
  // um passo de cada vez: a lista vem depois do primeiro cadastro
  const steps = !first && !down && stepsDone < stepsLeft.length && <Checklist items={stepsLeft} done={stepsDone} total={stepsLeft.length} />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-8">
      <header className="on-photo px-1">
        <p className="text-[14px] font-medium first-letter:uppercase text-fg-2">{dayText}</p>
        <h1 className="mt-0.5 text-[30px] font-bold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[40px]">
          {greeting}, {firstName}
        </h1>
      </header>

      {/* motoboy na porta: vem antes de tudo, porque ele está esperando */}
      <DoorStrip days={desk.filter((d) => d.arrived && !d.ok)} />

      {nextUp && <NextUp {...nextUp} now={now} tz={tz} />}

      {welcome &&
        (store.pilotNumber ? (
          <PilotCertificate
            number={store.pilotNumber}
            storeName={store.name}
            ownerName={firstName}
            since={store.createdAt}
            pending={welcome === "pending"}
          >
            <WelcomeActions href={publicHref} />
          </PilotCertificate>
        ) : (
          <WelcomeCard city={store.city} name={firstName} href={publicHref} pending={welcome === "pending"} />
        ))}
      <StoreStatusBanner
        inApp={inApp}
        status={store.status}
        checking={checking}
        rejectReason={store.rejectReason}
        supportHref={settings.supportPhone ? whatsappLink(settings.supportPhone, `Oi! Sou da loja ${store.name} e ${store.status === "SUSPENDED" ? "ela está suspensa" : "o cadastro foi recusado"}.`) : null}
        billingEnabled={settings.billingEnabled}
        subscription={store.subscription}
      />
      {/* fica montado mesmo com aparelho inscrito: quem acabou de ligar ainda vê a confirmação */}
      {live && !garageOnly && pushKey && <AlertsCard off={alertsOff} pushKey={pushKey} />}

      {/* a ordem é a da urgência, no celular e na leitura; no computador, duas colunas */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start">
        {front && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {first && <LeadStepCard {...first} />}
            {/* na cozinha, responder o pedido vem antes de mexer no cardápio */}
            {home.group !== "kitchen" && <HomeLead lead={lead} ctx={ctx} />}
            {waitingRows.length > 0 && <Waiting orders={waitingRows} total={Math.max(waitingRows.length, today.waiting - answers.length)} service={service} />}
            {home.group === "kitchen" && <HomeLead lead={lead} ctx={ctx} />}
          </div>
        )}
        {/* sempre no mesmo lugar da árvore: chegar pedido não apaga o dia que a pessoa escolheu no gráfico */}
        <div className={cn("lg:row-start-1", front ? "lg:col-start-2" : "lg:col-start-1")}>{sales}</div>
        <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-6 empty:hidden lg:col-start-2", front ? "lg:row-start-2" : "lg:row-span-2 lg:row-start-1")}>
          {attention.length > 0 ? (
            <Attention items={attention} />
          ) : (
            allDone && (
              <p className="glass glass-flat flex items-center gap-3.5 rounded-[28px] p-5 text-[15px] text-fg-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint-soft text-mint">
                  <Check className="size-5" strokeWidth={2.6} aria-hidden />
                </span>
                Tudo em dia. Nada esperando por você.
              </p>
            )
          )}
          {asksTrade && <TradeAsk storeId={store.id} trade={pack.id} area={PRO_WORDS[pack.id].area} />}
          {/* loja sem nada: quem não sabe por onde começar conta o caso dela */}
          {noItems && !down && <GuideInvite />}
          {!side && steps}
        </div>
        {side && steps && <div className="lg:col-start-1 lg:row-start-2">{steps}</div>}
      </div>

      {home.bestTitle && bestSellers.length > 0 && <BestSellers title={home.bestTitle} items={bestSellers} category={store.category} serviceKind={store.serviceKind} />}

      <section className={cn(SURFACE, "p-5 sm:p-6")} aria-labelledby="atalhos">
        <h2 id="atalhos" className={HEADING}>
          Atalhos
        </h2>
        <ul className="mt-4 grid grid-cols-3 gap-x-1 gap-y-2 lg:grid-cols-6">
          {shortcuts.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="group flex h-full flex-col items-center gap-2 rounded-[20px] px-1 py-2.5 text-center">
                <span className="grid size-[54px] place-items-center rounded-full bg-sunken text-ink transition-transform group-hover:scale-105 group-active:scale-95 [&_svg]:size-[22px] [&_svg]:stroke-[1.8]">
                  {t.icon}
                </span>
                <span className="grid w-full min-w-0 gap-0.5">
                  <b className="truncate text-[14px] font-semibold leading-tight tracking-[-0.01em] text-ink">{t.label}</b>
                  <span className={cn("line-clamp-2 text-[12px] leading-tight", t.alert ? "font-semibold text-coral" : "text-fg-2")}>{t.caption}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-6">
        {!garageOnly && (
          <Link href="/painel/desempenho?periodo=7" className={cn(SURFACE, "group flex items-center justify-between gap-5 p-5 transition-shadow hover:shadow-mat sm:p-6")}>
            <span className="grid min-w-0 flex-1">
              <span className="flex items-center gap-1 text-[14px] font-medium text-fg-2">
                Visitas em 7 dias <ChevronRight className="size-4 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
              <b className="mt-1.5 text-[34px] font-bold leading-none tracking-[-0.04em] text-ink tabular-nums">{number(visits)}</b>
              <span className="mt-2 text-[13px] leading-snug text-fg-2">
                {visits === 0 ? "Compartilhe o link da sua loja" : `${number(contacts)} ${contacts === 1 ? "contato" : "contatos"} por WhatsApp ou telefone`}
              </span>
            </span>
            {visits > 0 && <WeekBars
              label="Visitas por dia"
              points={week.map((d) => ({ key: d.day, value: d.views, text: `${number(d.views)} ${d.views === 1 ? "visita" : "visitas"}` }))}
              className="h-[76px] w-[44%] max-w-[180px] shrink-0"
            />}
          </Link>
        )}
        {live && activePromos === 0 && !inApp && !noPromo && <PromoBanner city={store.city} fromPrice={minAdPrice} />}
      </div>
    </div>
  );
}

/** Quem marca a volta de cada pessoa na área Clientes */
const CALLS_BACK: ReadonlySet<HomeGroup> = new Set(["period", "timed", "quotes", "preorder"]);
/** quantos pedidos sem resposta o cartão mostra */
const WAITING = 3;
/** Grupos que não mostram a fila de pedidos: quais dos aceitos e prontos o bloco deles deixa de fora */
const OFF_LEAD: Partial<Record<HomeGroup, (today: string, now: Date) => Prisma.OrderWhereInput>> = {
  // a agenda mostra os que têm hora
  clients: () => NO_TIME,
  timed: () => NO_TIME,
  classes: () => NO_TIME,
  period: offPeriod,
  // "Trabalhos marcados" mostra os de hoje em diante
  quotes: (today) => ({ OR: [{ preferredSlot: null }, { preferredSlot: { lt: today } }] }),
  fashion: () => ({}),
};
const NO_TIME: Prisma.OrderWhereInput = { OR: [{ preferredSlot: null }, { NOT: { preferredSlot: { contains: ":" } } }] };

const firstStep = (what: "serviço" | "produto", ask: "marcar" | "pedir") => ({ title: `Cadastre seu primeiro ${what}`, hint: `O cliente vê o que você ${what === "serviço" ? "faz" : "vende"} e já pode ${ask}.`, href: "/painel/produtos" });

const HEADING = "text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink";
const bare = (cents: number) => money(cents).replace(/^R\$\s*/, "");
const orderCount = (n: number) => (n === 0 ? "Nenhum pedido" : `${number(n)} ${n === 1 ? "pedido" : "pedidos"}`);

/** Quem fez pedido e ainda não teve resposta: o toque abre o pedido no quadro, pronto para aceitar */
function Waiting({ orders, total, service }: { orders: WaitingOrder[]; total: number; service: boolean }) {
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-5" aria-labelledby="esperando">
      <h2 id="esperando" className={cn(HEADING, "px-5")}>
        {total === 1 ? "1 pedido esperando você" : `${number(total)} pedidos esperando você`}
      </h2>
      <ul className="mt-1.5">
        {orders.map((o) => (
          <li key={o.id} className="group/item">
            <Link href={orderPanelUrl(o.id)} className="group flex items-center gap-3.5 pl-4 transition-colors hover:bg-hover active:bg-hover sm:pl-5">
              {o.imageUrl ? (
                <ItemArt name="" imageUrl={o.imageUrl} emoji="" rounded="rounded-[14px]" className="size-11 shrink-0 min-[360px]:size-[52px]" />
              ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-[14px] min-[360px]:size-[52px] bg-ink/[.07] text-[20px] font-bold text-ink" aria-hidden>
                  {initials(o.name)[0]}
                </span>
              )}
              <span className="flex min-h-[78px] min-w-0 flex-1 items-center gap-3 border-line-2 py-3 pr-4 group-[:not(:last-child)]/item:border-b sm:pr-5">
                <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5">
                  <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{o.name}</b>
                  <span className="truncate text-[13px] leading-snug text-fg-2">{o.items}</span>
                  <span className="flex flex-wrap gap-x-2 text-[13px] leading-snug text-fg-2">
                    <span className="whitespace-nowrap font-semibold text-ink">
                      <Clock className="mr-1 inline size-3.5 -translate-y-px text-coral" strokeWidth={2.4} aria-hidden />
                      há {elapsedText(o.minutes)}
                    </span>
                    {!service && o.mode && <span>{o.mode === "PICKUP" ? "Retirada" : "Entrega"}</span>}
                  </span>
                </span>
                <span className="grid shrink-0 justify-items-end gap-1.5">
                  <b className="text-[15px] font-bold tracking-[-0.02em] text-ink tabular-nums">{o.total}</b>
                  <span className="rounded-full bg-[#c8371f] px-3 py-1.5 text-[12.5px] font-semibold leading-none text-white">Responder</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > orders.length && (
        <Link href="/painel/pedidos" className="flex h-12 items-center justify-center gap-1 text-[14px] font-semibold text-ink">
          Ver todos <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </section>
  );
}

/** O que mais saiu na semana, com foto: dá para ver num olhar o que não pode faltar */
function BestSellers({ title, items, category, serviceKind }: { title: string; items: Awaited<ReturnType<typeof getBestSellers>>; category: { slug: string; icon: string }; serviceKind: string | null }) {
  return (
    <section aria-labelledby="mais-vendidos">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="mais-vendidos" className={HEADING}>
          {title}
        </h2>
        <span className="text-[13px] text-fg-2">em 7 dias</span>
      </div>
      <ul className="no-scrollbar -mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-6 lg:px-0">
        {items.map((p) => (
          <li key={p.id} className="w-[136px] shrink-0 snap-start lg:w-auto">
            <Link href={`/painel/produtos/${p.id}`} className="group block">
              <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={productEmoji(p, category, serviceKind)} dim={!p.available} rounded="rounded-[24px]" className="aspect-square w-full transition-transform group-active:scale-[.97]" />
              <b className="mt-2.5 block truncate px-1 text-[14px] font-semibold leading-tight tracking-[-0.01em] text-ink">{p.name}</b>
              <span className="mt-0.5 block truncate px-1 text-[13px] leading-snug text-fg-2">
                {title === "Mais pedidos" ? `${number(p.sold)} ${p.sold === 1 ? "vez" : "vezes"}` : p.sold === 1 ? "1 vendido" : `${number(p.sold)} vendidos`}
              </span>
              {!p.available || (p.stock != null && p.stock <= 3) ? (
                <span className="block truncate px-1 text-[13px] font-semibold leading-snug text-coral">{!p.available || p.stock === 0 ? "Esgotado" : p.stock === 1 ? "Resta 1" : `Restam ${p.stock}`}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

type TodoItem = Omit<AttentionItem, "key"> & { key: AttentionKey | "entregar" | "voltar" };
const ATTENTION_ICON: Record<TodoItem["key"], ReactNode> = {
  entregar: <PackageCheck />,
  voltar: <UserRoundCheck />,
  pix: <Banknote />,
  orcamento: <ClipboardList />,
  matricula: <GraduationCap />,
  vazia: <PackagePlus />,
  avaliacoes: <Star />,
  parados: <PackageX />,
  consulta: <MessageCircleQuestionMark />,
  esgotados: <PackageX />,
  pagamento: <Megaphone />,
  fotos: <ImageOff />,
};

/** O que espera o lojista, do mais urgente para o que pode esperar */
function Attention({ items }: { items: TodoItem[] }) {
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-5" aria-labelledby="resolver">
      <h2 id="resolver" className={cn(HEADING, "px-5")}>
        Para resolver
      </h2>
      <ul className="mt-1.5">
        {items.map((it) => (
          <li key={it.key} className="group/item">
            <Link href={it.href} className="group flex items-center gap-3.5 pl-4 transition-colors hover:bg-hover active:bg-hover sm:pl-5">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-[19px]",
                  it.urgent ? "bg-[#c8371f] text-white" : "bg-ink/[.07] text-ink",
                )}
              >
                {ATTENTION_ICON[it.key]}
              </span>
              {/* a linha começa no texto, não no ícone */}
              <span className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 border-line py-3 pr-4 group-[:not(:last-child)]/item:border-b sm:pr-5">
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <b className="text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{it.label}</b>
                  <span className="text-[13px] leading-snug text-fg-2">{it.hint}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Primeiros passos: só o próximo aparece grande; os outros abrem com um toque */
function Checklist({ items, done, total }: Awaited<ReturnType<typeof getStoreChecklist>>) {
  const [next, ...rest] = items.filter((i) => !i.done);
  const left = total - done;
  if (!next) return null;
  return (
    <section className={cn(SURFACE, "p-4 sm:p-5")} aria-labelledby="checklist">
      <div className="flex items-center gap-4 px-1 pt-1">
        <Ring value={done / total}>
          {done}/{total}
        </Ring>
        <div className="min-w-0">
          <h2 id="checklist" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
            Deixe a loja pronta
          </h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{left === 1 ? "Falta só um passo." : `Faltam ${left} passos. O próximo é este:`}</p>
        </div>
      </div>
      <Link href={next.href} className="group mt-4 flex items-center gap-4 rounded-[22px] bg-sunken/70 p-4 transition-colors hover:bg-sunken active:scale-[.99]">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b className="text-[15.5px] font-semibold leading-tight text-ink">{next.label}</b>
          <span className="text-[13px] leading-snug text-fg-2">{next.hint}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-transform group-hover:translate-x-0.5">
          <ArrowRight className="size-[18px]" strokeWidth={2.2} aria-hidden />
        </span>
      </Link>
      {rest.length > 0 && (
        <details className="group/more">
          <summary className="-mb-2 mt-1 flex h-12 cursor-pointer list-none items-center justify-center gap-1 text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <span className="group-open/more:hidden">{rest.length === 1 ? "Ver o outro passo" : `Ver os outros ${rest.length} passos`}</span>
            <span className="hidden group-open/more:inline">Mostrar menos</span>
            <ChevronDown className="size-4 transition-transform group-open/more:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 divide-y divide-line px-1">
            {rest.map((it) => (
              <li key={it.key}>
                <Link href={it.href} className="group flex min-h-[60px] items-center gap-3 py-2.5">
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <b className="text-[15px] font-semibold leading-tight text-ink">{it.label}</b>
                    <span className="text-[13px] leading-snug text-fg-2">{it.hint}</span>
                  </span>
                  <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Convite para anunciar (só aparece quando a loja não tem destaque no ar) */
function PromoBanner({ fromPrice, city }: { fromPrice: number | null; city: string }) {
  return (
    <Link
      href="/painel/destaques/novo"
      className="group flex items-center gap-4 rounded-[28px] bg-coral-soft p-5 transition-transform active:scale-[.99] sm:p-6"
    >
      <span className="grid min-w-0 flex-1 gap-1">
        <b className="text-balance text-[19px] font-bold leading-[1.15] tracking-[-0.025em] text-ink">Apareça no topo para toda {city}</b>
        <span className="text-[13.5px] leading-snug text-fg">
          {fromPrice ? `Destaques a partir de ${money(fromPrice)} por dia.` : "Escolha onde e por quantos dias."} Sem contrato.
        </span>
      </span>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#c8371f] text-white transition-transform group-hover:translate-x-0.5">
        <ArrowRight className="size-[18px]" strokeWidth={2.2} aria-hidden />
      </span>
    </Link>
  );
}

function WelcomeCard({ name, href, pending, city }: { name: string; href: string | null; pending: boolean; city: string }) {
  return (
    <section className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-6 pt-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:p-8">
      <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]" />
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#ff8a70]">
        <Check className="size-4" strokeWidth={2.6} />
        {pending ? "Cadastro recebido" : "Sua loja está no ar"}
      </p>
      <h2 className="mt-1.5 text-[26px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[32px]">Bem-vindo ao Vitraa, {name}</h2>
      <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-white/65">
        {pending
          ? `Sua loja passa por uma conferência rápida e logo aparece para toda ${city}. `
          : `Toda ${city} já pode encontrar sua loja. `}
        Siga os primeiros passos abaixo para deixá-la completa e começar a receber contatos.
      </p>
      <div className="mt-5">
        <WelcomeActions href={href} />
      </div>
    </section>
  );
}

/** `href` = página da loja no app; null enquanto ela não está no ar (daria 404 até para o dono) */
function WelcomeActions({ href }: { href: string | null }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:flex">
        <Link
          href="/painel/loja"
          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-white px-6 text-[15px] font-semibold text-ink transition-transform active:scale-[.98]"
        >
          Completar minha loja
          <ArrowRight className="size-[18px]" />
        </Link>
        {href && (
          <Link
            href={href}
            target="_blank"
            className="inline-flex h-12 items-center justify-center rounded-full border-[1.5px] border-white/25 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
          >
            Ver como ficou
          </Link>
        )}
    </div>
  );
}
