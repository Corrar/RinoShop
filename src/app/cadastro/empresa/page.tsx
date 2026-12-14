import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { neighborhoodsFor } from "@/lib/neighborhoods";
import { HOME_CITY } from "@/lib/city-search";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { TagPill } from "@/app/(site)/perfil/parts";
import { OnboardingLook, OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { PilotSeats, PilotTicket } from "@/components/pilot/pilot";
import { PilotCta } from "@/components/pilot/pilot-cta";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { getPilotSeats, PILOT_SEATS, pilotLabel, type PilotSeats as Seats } from "@/lib/pilot";
import { registerBusiness, saveStoreLook } from "./actions";

export const metadata: Metadata = {
  title: "Cadastre sua empresa",
  description: "Coloque sua loja no Vitraa e seja encontrado por toda Rinópolis.",
};


const PERKS = [
  { tag: "WhatsApp", title: "Pedidos direto no seu número", caption: "sem taxa por pedido" },
  { tag: "Cupons", title: "Descontos que trazem clientes", caption: "apareça pra quem procura promoção" },
  { tag: "Números", title: "Veja visitas e contatos da loja", caption: "e de onde vem cada cliente" },
  { tag: "Destaque", title: "Apareça no topo da cidade", caption: "por alguns dias, quando quiser" },
];

export default async function CadastroEmpresaPage({ searchParams }: PageProps<"/cadastro/empresa">) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const store = user
    ? await db.store.findFirst({
        where: { ownerId: user.id, deletedAt: null },
        orderBy: { createdAt: "asc" },
        include: { category: true },
      })
    : null;
  if (store && sp.etapa !== "visual") redirect("/painel");

  const settings = await getSettings();
  const [categoryRows, neighborhoods, plan, liveStores, seats] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, icon: true, color: true },
    }),
    // bairros da cidade do app (lista do admin ou, sem ela, lojas + base de CEPs)
    neighborhoodsFor(HOME_CITY).then((r) => r.neighborhoods),
    settings.defaultPlanId ? db.plan.findUnique({ where: { id: settings.defaultPlanId } }) : null,
    db.store.count({ where: { status: "ACTIVE" } }),
    getPilotSeats(),
  ]);
  // projeto piloto: enquanto houver vaga, o cadastro vira a entrada de uma das 10 primeiras empresas
  const pilotNext = store ? null : seats.next;
  // "Outros" não vira botão: quem não acha a categoria usa "Outro" com texto
  const categories = categoryRows.filter((c) => c.slug !== OTHER_CATEGORY_SLUG);

  const planNote = settings.billingEnabled
    ? {
        headline: `${settings.trialDays} dias grátis para testar`,
        pill: `${settings.trialDays} dias grátis`,
        detail: `Sua loja começa no plano ${plan?.name ?? "inicial"}${plan?.priceMonthly ? ` (${money(plan.priceMonthly)}/mês depois do teste)` : ""}. Sem cartão de crédito agora.`,
      }
    : {
        headline: "Grátis durante o lançamento",
        pill: "Grátis no lançamento",
        detail: "Cadastrar e manter sua loja no Vitraa não custa nada agora. Você será avisado antes de qualquer cobrança.",
      };
  const afterNote = settings.billingEnabled
    ? `Os ${settings.trialDays} dias grátis começam no cadastro. Os planos e preços ficam no seu painel, e nenhuma cobrança começa sem aviso prévio. Sem cartão agora.`
    : "Durante o lançamento é grátis e sem taxa por pedido. As condições depois do piloto serão anunciadas com antecedência, e nenhuma cobrança começa sem aviso prévio. Sem cartão.";
  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6">
          <Logo suffix="empresas" />
          {user ? (
            <span className="truncate text-[13px] text-fg-2">
              Conectado como <b className="font-semibold text-ink">{user.name.split(" ")[0]}</b>
            </span>
          ) : (
            <Link
              href="/entrar?next=/cadastro/empresa"
              className="inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] border-ink px-3.5 text-[13px] font-semibold text-ink transition-colors hover:bg-ink hover:text-white"
            >
              Já tenho conta
            </Link>
          )}
        </div>
      </header>
      <div className={cn("mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-16 pt-6 sm:px-6 lg:py-10", pilotNext != null && "max-lg:pb-28")}>
        {!store && pilotNext != null && <PilotHero seats={seats} next={pilotNext} pills={[planNote.pill, "Sem taxa por pedido", "Sem cartão"]} />}

        {!store && pilotNext == null && (
          <section className="grid gap-3 px-1">
            <p className="text-[13px] font-semibold uppercase tracking-[.1em] text-coral">Vitraa para negócios</p>
            <h1 className="max-w-[640px] text-[34px] font-bold leading-[1.04] tracking-[-0.035em] text-ink sm:text-[48px]">
              Sua loja na mão de toda Rinópolis
            </h1>
            <p className="max-w-[520px] text-[15.5px] leading-snug text-fg-2 sm:text-[17px]">
              {liveStores > 0 ? `Junte-se a ${liveStores} ${liveStores === 1 ? "loja que já está" : "lojas que já estão"} no app. ` : ""}
              O cadastro leva uns 2 minutos.
            </p>
            <ul className="mt-1 flex flex-wrap gap-2" aria-label="Condições">
              {[planNote.pill, "Sem taxa por pedido", "Sem cartão"].map((t) => (
                <li key={t}>
                  <TagPill size="lg">{t}</TagPill>
                </li>
              ))}
            </ul>
          </section>
        )}

        {store ? (
          <OnboardingLook
            action={saveStoreLook}
            pilotNumber={store.pilotNumber}
            store={{
              name: store.name,
              tagline: store.tagline,
              brandColor: store.brandColor,
              logoUrl: store.logoUrl,
              categoryName: store.category.name,
              categoryIcon: store.category.icon,
              neighborhood: store.neighborhood,
              deliveryAvailable: store.deliveryAvailable,
              pickupAvailable: store.pickupAvailable,
            }}
          />
        ) : (
          <OnboardingWizard
            action={registerBusiness}
            loggedUser={user ? { name: user.name, email: user.email, phone: user.phone } : null}
            categories={categories}
            neighborhoods={neighborhoods}
            plan={planNote}
            pilotNumber={pilotNext}
            support={{ phone: settings.supportPhone, email: settings.supportEmail }}
            afterNote={afterNote}
          />
        )}

        {!store && (
          <section className="grid gap-9 rounded-[28px] bg-card px-5 py-7 shadow-float sm:px-8 sm:py-9 md:grid-cols-2 md:gap-12" aria-label="Como funciona">
            <div>
              <h2 className="text-[21px] font-bold tracking-[-0.025em] text-ink sm:text-[24px]">Depois do cadastro</h2>
              <ol className="mt-5 grid">
                {[
                  ["Você monta a loja", "Logo, fotos, produtos, horários e entrega, direto no painel."],
                  settings.requireApproval
                    ? ["A equipe confere", "A loja aparece no app depois que a equipe do Vitraa conferir os dados. O status fica no seu painel."]
                    : ["A loja já aparece", "Assim que você terminar, a loja entra no app. A equipe pode pedir ajustes depois."],
                  // um selo só por página: no piloto, o selo de empresa piloto
                  pilotNext != null
                    ? ["Selo de empresa piloto", "Aparece na página da sua loja assim que o cadastro é concluído e fica para sempre."]
                    : ["Selo de verificada", "É dado pela equipe do Vitraa depois de conferir a loja; não depende de plano nem de pagamento."],
                ].map(([t, d], i, all) => (
                  <li key={t} className="relative flex gap-4 pb-6 last:pb-0">
                    {/* linha ligando um passo ao próximo */}
                    {i < all.length - 1 && <span aria-hidden className="absolute bottom-0 left-[15px] top-9 w-[1.5px] bg-line-2" />}
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full text-[13.5px] font-bold tabular-nums",
                        i === 0 ? "bg-ink text-white" : "border-[1.5px] border-ink text-ink",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="pt-1 text-[14px] leading-snug text-fg-2">
                      <b className="block text-[15.5px] font-semibold tracking-[-0.01em] text-ink">{t}</b>
                      <span className="mt-0.5 block">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="border-t border-line pt-8 md:border-l md:border-t-0 md:pl-12 md:pt-0">
              <h2 className="text-[21px] font-bold tracking-[-0.025em] text-ink sm:text-[24px]">O que sua loja ganha</h2>
              <ul className="mt-5 grid gap-5">
                {PERKS.map((p) => (
                  <li key={p.tag} className="grid grid-cols-[96px_1fr] items-start gap-x-3">
                    <TagPill className="mt-px justify-self-start">{p.tag}</TagPill>
                    <span className="grid min-w-0">
                      <b className="text-[15.5px] font-semibold leading-snug tracking-[-0.01em] text-ink">{p.title}</b>
                      <span className="mt-0.5 text-[13px] leading-snug text-fg-2">{p.caption}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/**
 * Topo do cadastro enquanto o projeto piloto tem vaga, nas três cores da marca
 * (laranja, branco e preto, como o login): ingresso de papel com o Rino espiando
 * e as 10 vagas.
 */
function PilotHero({ seats, next, pills }: { seats: Seats; next: number; pills: string[] }) {
  return (
    <section aria-labelledby="pilot-title" className="relative overflow-hidden rounded-[32px] bg-brand px-5 pb-11 pt-7 text-white sm:px-10 sm:pb-12 sm:pt-10">
      <div className="grid items-center gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,330px)] md:gap-12">
        <div className="min-w-0">
          <p className="inline-flex h-8 max-w-full items-center gap-2 whitespace-nowrap rounded-full border-[1.5px] border-white/60 pl-1.5 pr-3.5 text-[11.5px] font-bold uppercase tracking-[.08em] min-[360px]:text-[12px] min-[360px]:tracking-[.1em]">
            <span className="grid size-5 place-items-center rounded-full bg-white text-[11px] tabular-nums text-brand">{seats.left}</span>
            Projeto piloto · {seats.left === 1 ? "última vaga" : `${seats.left} vagas`}
          </p>
          <h1 id="pilot-title" className="mt-5 max-w-[15ch] text-balance text-[38px] font-bold leading-[1] tracking-[-0.045em] sm:text-[56px]">
            Seja uma das <span className="text-ink">{PILOT_SEATS} primeiras</span> empresas do Vitraa.
          </h1>
          <p className="mt-4 max-w-[44ch] text-[15.5px] font-medium leading-relaxed sm:text-[17px]">
            O app do comércio de Rinópolis está começando, e as primeiras lojas entram com cadastro especial. A sua entra como{" "}
            <b className="font-bold">empresa piloto nº {pilotLabel(next)}</b>, com selo na página para sempre.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Condições">
            {pills.map((t) => (
              <li key={t} className="inline-flex h-9 items-center rounded-full border-[1.5px] border-white/60 px-3.5 text-[13.5px] font-semibold">
                {t}
              </li>
            ))}
          </ul>
          <PilotCta seat={pilotLabel(next)} />
        </div>
        <div className="relative mx-auto w-full max-w-[330px] pt-6 md:pt-0">
          <PilotTicket number={next} reserved tone="paper" />
          {/* o Rino espia por cima do ingresso */}
          <div aria-hidden className="pointer-events-none absolute -top-[44px] right-5 w-[84px] rotate-6 md:-top-[72px]">
            <Mascot sizes="84px" className="w-full" />
          </div>
        </div>
      </div>
      <div className="mt-10 grid gap-3 border-t-[1.5px] border-white/25 pt-6 sm:mt-12">
        <p className="flex items-baseline justify-between gap-3 text-[13px]">
          <span className="font-bold">Vagas do piloto</span>
          <span className="text-right font-medium">
            {seats.taken === 0 ? "Nenhuma ocupada ainda: seja a primeira" : `${seats.taken} ${seats.taken === 1 ? "ocupada" : "ocupadas"} · ${seats.left} ${seats.left === 1 ? "livre" : "livres"}`}
          </span>
        </p>
        <PilotSeats taken={seats.taken} mine={next} tone="brand" />
      </div>
    </section>
  );
}
