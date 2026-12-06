import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money } from "@/lib/format";
import { Emoji } from "@/components/brand/emoji";
import { Logo } from "@/components/brand/logo";
import { categoryEmoji } from "@/lib/visuals";
import { OnboardingLook, OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { registerBusiness, saveStoreLook } from "./actions";

export const metadata: Metadata = {
  title: "Cadastre sua empresa",
  description: "Coloque sua loja no RinoShop e seja encontrado por toda Rinópolis.",
};

const DEFAULT_BAIRROS = ["Centro", "Jardim Bela Vista", "Vila Nova", "Jardim São Paulo", "Jardim América", "Zona Rural"];

const PERKS = [
  { emoji: "💬", title: "Pedidos no WhatsApp", text: "O cliente chama direto no seu número, sem taxa por pedido." },
  { emoji: "🎟️", title: "Cupons que atraem", text: "Crie descontos e apareça pra quem procura promoção." },
  { emoji: "📊", title: "Números da loja", text: "Veja de onde vêm as visitas e os contatos." },
  { emoji: "📣", title: "Destaque quando quiser", text: "Apareça no topo da cidade por alguns dias." },
];

export default async function CadastroEmpresaPage({ searchParams }: PageProps<"/cadastro/empresa">) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const store = user
    ? await db.store.findFirst({
        where: { ownerId: user.id },
        orderBy: { createdAt: "asc" },
        include: { category: true },
      })
    : null;
  if (store && sp.etapa !== "visual") redirect("/painel");

  const settings = await getSettings();
  const [categoryRows, hoods, plan, liveStores] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, icon: true, color: true },
    }),
    db.store.findMany({ distinct: ["neighborhood"], select: { neighborhood: true } }),
    settings.defaultPlanId ? db.plan.findUnique({ where: { id: settings.defaultPlanId } }) : null,
    db.store.count({ where: { status: "ACTIVE" } }),
  ]);
  const categories = categoryRows.map(({ slug, ...c }) => ({ ...c, emoji: categoryEmoji({ slug, icon: c.icon }) }));
  const neighborhoods = [...new Set([...DEFAULT_BAIRROS, ...hoods.map((h) => h.neighborhood)])].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );

  const planNote = settings.billingEnabled
    ? {
        headline: `${settings.trialDays} dias grátis para testar`,
        detail: `Sua loja começa no plano ${plan?.name ?? "inicial"}${plan?.priceMonthly ? ` (${money(plan.priceMonthly)}/mês depois do teste)` : ""}. Sem cartão de crédito agora.`,
      }
    : {
        headline: "Grátis durante o lançamento",
        detail: "Cadastrar e manter sua loja no RinoShop não custa nada agora. Você será avisado antes de qualquer cobrança.",
      };

  return (
    <div className="min-h-dvh bg-sunken">
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between gap-4 px-4 sm:px-6">
          <Logo suffix="empresas" />
          {user ? (
            <span className="truncate text-[13px] text-fg-2">
              Conectado como <b className="font-semibold text-ink">{user.name.split(" ")[0]}</b>
            </span>
          ) : (
            <Link
              href="/entrar?next=/cadastro/empresa"
              className="inline-flex h-9 items-center rounded-[10px] border border-line-2 px-3.5 text-[13px] font-semibold text-coral hover:bg-coral-soft"
            >
              Já tenho conta
            </Link>
          )}
        </div>
      </header>
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-5 sm:px-6 lg:py-10">
        {!store && (
          <>
            <section
              className="relative isolate overflow-hidden rounded-3xl px-5 pb-6 pt-5 text-white sm:px-10 sm:py-10"
              style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
            >
              <span
                aria-hidden
                className="absolute inset-0 -z-10 opacity-50"
                style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "20px 20px" }}
              />
              <span
                aria-hidden
                className="absolute -right-14 top-1/2 -z-10 grid aspect-square h-[70%] -translate-y-1/2 place-items-center rounded-full bg-white shadow-[inset_0_-14px_30px_rgb(0_0_0/.10)] sm:right-[6%] sm:h-[88%] lg:right-[9%]"
              />
              <span aria-hidden className="absolute right-[4%] top-1/2 -z-10 -translate-y-1/2 sm:right-[11%] lg:right-[14%]">
                <span className="relative block">
                  <Emoji char="🏪" className="rotate-[-6deg] text-[64px] drop-shadow-[0_14px_16px_rgb(0_0_0/.25)] sm:text-[140px]" />
                  <Emoji char="💬" className="absolute -left-5 -top-3 rotate-[-12deg] text-[24px] sm:-left-12 sm:-top-2 sm:text-[52px]" />
                  <Emoji char="📈" className="absolute -bottom-3 -right-1 rotate-[8deg] text-[24px] sm:-right-8 sm:text-[50px]" />
                  <Emoji char="✨" className="absolute -right-2 -top-4 hidden text-[38px] sm:block" />
                </span>
              </span>
              <div className="max-w-[66%] sm:max-w-[56%]">
                <span className="inline-flex rounded-full bg-white/20 px-3 py-1 text-[11.5px] font-semibold sm:text-[12px]">
                  RinoShop para empresas
                </span>
                <h1 className="mt-3 text-[24px] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-[42px]">
                  Sua loja na mão de toda Rinópolis
                </h1>
                <p className="mt-2 text-[13px] leading-snug text-white/90 sm:mt-3 sm:text-[16px]">
                  {liveStores > 0 ? `Junte-se a ${liveStores} ${liveStores === 1 ? "loja que já está" : "lojas que já estão"} no app. ` : ""}
                  Cadastro em 2 minutos.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-white py-1.5 pl-2 pr-3.5 text-[12.5px] font-semibold text-ink sm:mt-5 sm:text-[14px]">
                <Emoji char="🎁" className="text-[20px]" />
                {planNote.headline}
              </span>
            </section>

            <ul
              aria-label="Por que entrar no RinoShop"
              className="-mx-4 -mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:mt-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4"
            >
              {PERKS.map((p) => (
                <li key={p.title} className="w-[200px] shrink-0 snap-start rounded-2xl border border-line bg-white p-4 sm:w-auto">
                  <span className="grid size-12 place-items-center rounded-full bg-sunken">
                    <Emoji char={p.emoji} className="text-[28px]" />
                  </span>
                  <b className="mt-3 block text-[15px] font-semibold leading-tight text-ink">{p.title}</b>
                  <span className="mt-1 block text-[13px] leading-snug text-fg-2">{p.text}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {store ? (
          <OnboardingLook
            action={saveStoreLook}
            hasAccountStep={sp.conta !== "0"}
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
            loggedUser={user ? { name: user.name, email: user.email } : null}
            categories={categories}
            neighborhoods={neighborhoods}
            plan={planNote}
          />
        )}
      </div>
    </div>
  );
}
