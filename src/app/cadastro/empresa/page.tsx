import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, Megaphone, MessageCircle, TicketPercent } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { money } from "@/lib/format";
import { Logo } from "@/components/brand/logo";
import { OnboardingLook, OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { registerBusiness, saveStoreLook } from "./actions";

export const metadata: Metadata = {
  title: "Cadastre sua empresa",
  description: "Coloque sua loja no RinoShop e seja encontrado por toda Rinópolis.",
};

const DEFAULT_BAIRROS = ["Centro", "Jardim Bela Vista", "Vila Nova", "Jardim São Paulo", "Jardim América", "Zona Rural"];

const PERKS = [
  { icon: MessageCircle, text: "Clientes chamam direto no seu WhatsApp" },
  { icon: TicketPercent, text: "Crie cupons e atraia quem procura promoção" },
  { icon: BarChart3, text: "Veja de onde vêm as visitas e os contatos" },
  { icon: Megaphone, text: "Destaque sua loja na página inicial quando quiser" },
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
  const [categories, hoods, plan] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, icon: true, color: true },
    }),
    db.store.findMany({ distinct: ["neighborhood"], select: { neighborhood: true } }),
    settings.defaultPlanId ? db.plan.findUnique({ where: { id: settings.defaultPlanId } }) : null,
  ]);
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
      <div className="mx-auto grid w-full max-w-[1120px] gap-8 px-4 py-6 sm:px-6 lg:py-10">
        {!store && (
          <section className="relative isolate overflow-hidden rounded-2xl bg-coral p-6 text-white sm:p-8">
            <div className="absolute -right-20 -top-24 -z-10 size-72 rounded-full bg-white/10" aria-hidden />
            <div className="absolute -bottom-28 right-40 -z-10 size-56 rounded-full bg-white/10" aria-hidden />
            <span className="inline-flex rounded-full bg-white/20 px-3 py-1 text-[12px] font-semibold">
              Para empresas de Rinópolis
            </span>
            <h1 className="mt-3 max-w-[640px] text-[28px] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-[40px]">
              Coloque sua loja na palma da mão de toda a cidade.
            </h1>
            <ul className="mt-5 grid max-w-[720px] gap-2.5 sm:grid-cols-2">
              {PERKS.map((p) => (
                <li key={p.text} className="flex items-center gap-2.5 text-[13.5px] font-medium text-white">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-coral">
                    <p.icon className="size-4" />
                  </span>
                  {p.text}
                </li>
              ))}
            </ul>
          </section>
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
