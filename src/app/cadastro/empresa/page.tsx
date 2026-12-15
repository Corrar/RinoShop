import { SERVED_CITIES_TEXT } from "@/lib/served-cities";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { enabledProviders } from "@/lib/oauth";
import { neighborhoodsFor } from "@/lib/neighborhoods";
import { HOME_CITY } from "@/lib/city-search";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ArrowDown, Check, CheckCheck, MessageCircle } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Mascot } from "@/components/brand/mascot";
import { TagPill } from "@/app/(site)/perfil/parts";
import { OnboardingLook, OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { registerBusiness, saveStoreLook } from "./actions";
import { verificationEnabled } from "@/lib/store-verification/run";

// a verificação da loja (agente) roda depois da resposta desta página: até 5 min
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Cadastre sua empresa",
  description: `Coloque sua loja no Vitraa e seja encontrado por toda a cidade: ${SERVED_CITIES_TEXT}.`,
};


const PERKS = [
  { tag: "WhatsApp", title: "Pedidos direto no seu número", caption: "sem taxa por pedido" },
  { tag: "Cupons", title: "Descontos que trazem clientes", caption: "apareça pra quem procura promoção" },
  { tag: "Números", title: "Veja visitas e contatos da loja", caption: "e de onde vem cada cliente" },
  { tag: "Destaque", title: "Apareça no topo da cidade", caption: "por alguns dias, quando quiser" },
];

export default async function CadastroEmpresaPage({ searchParams }: PageProps<"/cadastro/empresa">) {
  const autoCheck = verificationEnabled();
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
  const [categoryRows, neighborhoods, plan, liveStores] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, icon: true, color: true },
    }),
    // bairros da cidade do app (lista do admin ou, sem ela, lojas + base de CEPs)
    neighborhoodsFor(HOME_CITY).then((r) => r.neighborhoods),
    settings.defaultPlanId ? db.plan.findUnique({ where: { id: settings.defaultPlanId } }) : null,
    db.store.count({ where: { status: "ACTIVE" } }),
  ]);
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
    : "Durante o lançamento é grátis e sem taxa por pedido. As condições depois do lançamento serão anunciadas com antecedência, e nenhuma cobrança começa sem aviso prévio. Sem cartão.";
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
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pb-16 pt-6 sm:px-6 lg:py-10">
        {!store && (
          <Hero
            liveStores={liveStores}
            stats={[
              settings.billingEnabled
                ? { value: `${settings.trialDays} dias`, label: "grátis para testar" }
                : { value: "R$ 0", label: "no lançamento" },
              { value: "0%", label: "de taxa por pedido" },
              { value: "2 min", label: "para cadastrar" },
            ]}
          />
        )}

        {store ? (
          <OnboardingLook
            action={saveStoreLook}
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
            support={{ phone: settings.supportPhone, email: settings.supportEmail }}
            afterNote={afterNote}
            socialProviders={user ? [] : enabledProviders()}
          />
        )}

        {!store && (
          <section className="grid gap-9 rounded-[28px] bg-card px-5 py-7 shadow-float sm:px-8 sm:py-9 md:grid-cols-2 md:gap-12" aria-label="Como funciona">
            <div>
              <h2 className="text-[21px] font-bold tracking-[-0.025em] text-ink sm:text-[24px]">Depois do cadastro</h2>
              <ol className="mt-5 grid">
                {[
                  ["Você monta a loja", "Logo, fotos, produtos, horários e entrega, direto no painel."],
                  autoCheck
                    ? ["A gente confere", "Conferimos os dados na hora. Quase sempre a loja entra no app em poucos minutos. O status fica no seu painel."]
                    : settings.requireApproval
                      ? ["A equipe confere", "A loja aparece no app depois que a equipe do Vitraa conferir os dados. O status fica no seu painel."]
                      : ["A loja já aparece", "Assim que você terminar, a loja entra no app. A equipe pode pedir ajustes depois."],
                  ["Os pedidos chegam no WhatsApp", "O cliente acha a loja no app e fala direto com você, sem intermediário e sem taxa por pedido."],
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
 * Topo do cadastro: laranja, branco e preto, como o login. À direita, o que a loja
 * ganha na prática (um pedido chegando no WhatsApp); embaixo, as condições em números.
 */
function Hero({ liveStores, stats }: { liveStores: number; stats: { value: string; label: string }[] }) {
  return (
    <section aria-labelledby="hero-title" className="overflow-hidden rounded-[32px] bg-brand text-white">
      <div className="grid items-center gap-10 px-5 pb-8 pt-8 sm:px-10 sm:pb-10 sm:pt-12 md:grid-cols-[minmax(0,1fr)_minmax(0,340px)] md:gap-14">
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold uppercase tracking-[.12em] text-white/80">Vitraa para empresas</p>
          <h1 id="hero-title" className="mt-3 max-w-[17ch] text-balance text-[34px] font-bold leading-[1.02] tracking-[-0.04em] sm:text-[52px]">
            Sua loja no app do comércio de {SERVED_CITIES_TEXT}.
          </h1>
          <p className="mt-4 max-w-[46ch] text-[15.5px] font-medium leading-relaxed text-white/90 sm:text-[17px]">
            Os clientes encontram sua loja, veem produtos e preços e pedem direto no seu WhatsApp.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
            <a
              href="#cadastro"
              className="inline-flex h-[52px] items-center justify-center gap-2 rounded-full bg-ink px-7 text-[16px] font-semibold text-white transition-[background-color,transform] hover:bg-black active:scale-[.98]"
            >
              Cadastrar minha loja
              <ArrowDown className="size-4 opacity-80" strokeWidth={2.4} />
            </a>
            <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-white/85">
              <Check className="size-4 shrink-0" strokeWidth={2.6} />
              {liveStores >= 10 ? `${liveStores} lojas já estão no app` : "Sem cartão de crédito"}
            </p>
          </div>
        </div>
        <OrderMock />
      </div>
      <dl className="grid grid-cols-3 border-t-[1.5px] border-white/20">
        {stats.map((s) => (
          <div key={s.label} className="grid content-start gap-0.5 px-3 py-4 text-center [&+&]:border-l-[1.5px] [&+&]:border-white/20 sm:px-6 sm:py-5 sm:text-left">
            <dt className="order-2 text-[12px] font-medium leading-tight text-white/80 sm:text-[13.5px]">{s.label}</dt>
            <dd className="order-1 text-[20px] font-bold tabular-nums leading-tight tracking-[-0.03em] sm:text-[26px]">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Um pedido chegando no WhatsApp da loja: o que o Vitraa faz, sem precisar explicar */
function OrderMock() {
  return (
    <div aria-hidden className="relative mx-auto mt-8 hidden w-full max-w-[340px] md:block">
      {/* o Rino espia por cima do cartão */}
      <div className="pointer-events-none absolute -top-[58px] right-6 w-[76px] rotate-6">
        <Mascot sizes="76px" className="w-full" />
      </div>
      <div className="relative grid gap-3 rounded-[26px] bg-card p-4 text-ink shadow-[0_24px_50px_-24px_rgb(0_0_0/.45)]">
        <div className="flex items-center gap-3 px-1">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold text-white">SL</span>
          <span className="grid min-w-0">
            <b className="truncate text-[15px] font-semibold tracking-[-0.01em]">Sua loja</b>
            <span className="flex items-center gap-1.5 text-[12.5px] text-fg-2">
              <span className="size-1.5 rounded-full bg-mint" /> Aberta agora · Centro
            </span>
          </span>
        </div>
        <div className="rounded-[18px] bg-sunken p-3">
          <div className="grid gap-2 rounded-[14px] rounded-tl-[4px] bg-card p-3 text-[13px]">
            <p className="text-[11px] font-bold uppercase tracking-[.1em] text-coral">Novo pedido pelo Vitraa</p>
            <ul className="grid gap-1 tabular-nums">
              <li className="flex justify-between gap-3"><span>2× Pão de queijo</span><span className="text-fg-2">R$ 9,00</span></li>
              <li className="flex justify-between gap-3"><span>1× Bolo de fubá</span><span className="text-fg-2">R$ 18,00</span></li>
            </ul>
            <p className="flex justify-between gap-3 border-t border-line pt-2 font-semibold tabular-nums">
              <span>Total · retirar na loja</span>
              <span>R$ 27,00</span>
            </p>
            <p className="flex items-center justify-end gap-1 text-[11px] text-fg-3">
              17:44 <CheckCheck className="size-3.5 text-[#34b7f1]" strokeWidth={2.4} />
            </p>
          </div>
        </div>
        <span className="flex h-11 items-center justify-center gap-2 rounded-full bg-[#25a35a] text-[14px] font-semibold text-white">
          <MessageCircle className="size-4" strokeWidth={2.4} /> Responder no WhatsApp
        </span>
      </div>
    </div>
  );
}
