import type { Metadata } from "next";
import { lookStepOpen } from "@/lib/store-verification/when";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { enabledProviders } from "@/lib/oauth";
import { neighborhoodsFor } from "@/lib/neighborhoods";
import { HOME_CITY } from "@/lib/city-search";
import { isAndroidApp } from "@/lib/app-mode-server";
import { planNoteFor } from "@/lib/painel-app-mode";
import { Logo } from "@/components/brand/logo";
import { taglineExample } from "@/lib/trade-fill";
import { storeKindOf } from "@/lib/verticals";
import { OnboardingLook, OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { ClientsKept } from "@/components/painel/clients-kept";
import { keptClients } from "@/lib/clients/gate";
import { registerBusiness, saveStoreLook } from "./actions";

// a verificação da loja (agente) roda depois da resposta desta página: até 5 min
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Cadastre sua empresa",
  description: `Coloque sua loja no Vitraa e seja encontrado por toda a Região.`,
  // ?etapa=visual é a mesma página
  alternates: { canonical: "/cadastro/empresa" },
};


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
  // loja já no ar (ou fora da análise): logo e frase mudam pelo painel, que reconfere a loja
  if (store && !lookStepOpen(store.status)) redirect("/painel/loja");

  const settings = await getSettings();
  const [categoryRows, neighborhoods, plan] = await Promise.all([
    db.category.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, slug: true, name: true, icon: true, color: true, keywords: true },
    }),
    // bairros da cidade do app (lista do admin ou, sem ela, lojas + base de CEPs)
    neighborhoodsFor(HOME_CITY).then((r) => r.neighborhoods),
    settings.defaultPlanId ? db.plan.findUnique({ where: { id: settings.defaultPlanId } }) : null,
  ]);
  // "Outros" não vira botão: quem não acha a categoria usa "Outro" com texto
  const categories = categoryRows.filter((c) => c.slug !== OTHER_CATEGORY_SLUG);

  // app da Play Store: sem preço do plano nem menção a cobrança futura (ver lib/painel-app-mode.ts)
  const planNote = planNoteFor({ billingEnabled: settings.billingEnabled, trialDays: settings.trialDays, plan, inApp: await isAndroidApp() });
  // loja criada: só falta o toque final (logo, cor e frase), com a marca no topo
  if (store) {
    return (
      <div className="min-h-dvh bg-bg">
        <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center px-4 sm:px-6">
            <Logo suffix="empresas" />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-6 sm:px-6 lg:py-10">
          <OnboardingLook
            action={saveStoreLook}
            store={{
              name: store.name,
              kind: storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }),
              tagline: store.tagline,
              example: taglineExample({ ...store, categorySlug: store.category.slug }),
              brandColor: store.brandColor,
              logoUrl: store.logoUrl,
              categoryName: store.category.name,
              categoryIcon: store.category.icon,
              neighborhood: store.neighborhood,
              deliveryAvailable: store.deliveryAvailable,
              pickupAvailable: store.pickupAvailable,
            }}
          />
        </div>
      </div>
    );
  }

  // cadastro: uma pergunta por tela, sem propaganda em volta
  const kept = user && (await keptClients(user.id));
  return (
    <>
      {kept && <ClientsKept until={kept.until} />}
      <OnboardingWizard
        action={registerBusiness}
        loggedUser={user ? { name: user.name, email: user.email, phone: user.phone } : null}
        categories={categories}
        neighborhoods={neighborhoods}
        plan={planNote}
        support={{ phone: settings.supportPhone, email: settings.supportEmail }}
        socialProviders={user ? [] : enabledProviders()}
      />
    </>
  );
}
