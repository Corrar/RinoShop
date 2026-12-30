import type { Metadata } from "next";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { ButtonLink } from "@/components/ui/button";
import { Crown } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { PieceHead } from "@/components/painel/pieces/head";
import { ProductForm } from "@/components/painel/product-form";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { chargeTrade } from "@/lib/charge-mode";
import { storeServiceKind } from "@/lib/service-kinds";
import { monthWays, professionOf } from "@/lib/trade-fill";
import { importSection } from "@/lib/product-import";
import { cleanSectionName } from "@/lib/menu-order";
import { listComboChoices } from "@/lib/combo-server";
import { lessonSchool } from "@/lib/queries/lesson-school";
import { listAddonGroups } from "@/lib/addons-server";
import { saveGroup } from "../adicionais/actions";
import { saveProduct } from "../actions";
import { withPicks } from "../combo-picks";

export const metadata: Metadata = { title: "Novo item" };

export default async function NovoProdutoPage({ searchParams }: PageProps<"/painel/produtos/novo">) {
  const { store } = await requireMerchant();
  // vindo de "Organizar cardápio": o produto já nasce na seção (nova ou não) que o lojista escolheu
  const secao = cleanSectionName((await searchParams).secao);
  const inApp = await isAndroidApp();
  const [limits, count, sections] = await Promise.all([
    getStoreLimits(store.id),
    db.product.count({ where: { storeId: store.id } }),
    db.product.findMany({ where: { storeId: store.id }, distinct: ["section"], select: { section: true } }),
  ]);
  const names = sections.map((s) => s.section);
  if (secao && !names.includes(secao)) names.push(secao);
  const reached = limits.maxProducts != null && count >= limits.maxProducts;
  // o produto novo segue o último cadastrado: a seção e, na loja que trabalha sob encomenda, o prazo
  const last = await db.product.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { leadTimeDays: true, section: true } });

  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const [comboChoices, addons, school, mine] = await Promise.all([
    listComboChoices(store.id).then((l) => withPicks(store.id, kind, l)),
    listAddonGroups(store.id),
    kind === "service" ? lessonSchool(store) : null,
    // o que já está na loja sai das fichas, e a consulta serve para conferir o retorno
    kind === "service" ? db.product.findMany({ where: { storeId: store.id }, select: { name: true, price: true, priceType: true, course: true } }) : [],
  ]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {/* sem o limite, o título é o de cada tela do cadastro ("Como você cobra?") */}
      {kind === "fashion" ? <PieceHead title="Nova peça" /> : reached && <PageHeader eyebrow={itemsTitle(kind)} title={kind === "service" ? "Novo serviço" : "Novo produto"} />}
      {reached ? (
        <EmptyState
          icon={<Crown />}
          title={`Seu plano permite até ${limits.maxProducts} ${kind === "fashion" ? "peças" : kind === "service" ? "serviços" : "produtos"}`}
          description={
            inApp
              ? `Para cadastrar outro, exclua um ${kind === "service" ? "serviço que você não faz" : "produto que você não vende"} mais.`
              : `Para cadastrar mais, escolha um plano maior. Você também pode excluir ${kind === "service" ? "serviços que não faz" : "produtos que não vende"} mais.`
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {!inApp && (
                <ButtonLink href="/painel/plano" variant="coral">
                  Ver planos
                </ButtonLink>
              )}
              <ButtonLink href="/painel/produtos" variant="secondary">
                Voltar
              </ButtonLink>
            </div>
          }
        />
      ) : (
        <ProductForm
          action={saveProduct}
          sections={names}
          category={store.category}
          comboChoices={comboChoices}
          addons={addons}
          saveAddon={saveGroup}
          school={school}
          profession={professionOf({ ...store, categorySlug: store.category.slug }, mine)}
          ways={monthWays({ ...store, categorySlug: store.category.slug }, mine.some((p) => p.course != null))}
          storeId={store.id}
          sectionPicked={Boolean(secao)}
          kind={kind}
          trade={chargeTrade({ ...store, categorySlug: store.category.slug })}
          live={store.status === "ACTIVE"}
          serviceKind={storeServiceKind({ ...store, categorySlug: store.category.slug })}
          product={{
            name: "",
            description: "",
            price: null,
            promoPrice: null,
            imageUrl: null,
            section: secao ?? last?.section ?? importSection(kind),
            tags: "",
            available: true,
            stock: null,
            leadTimeDays: last?.leadTimeDays ?? null,
            featured: false,
            requiresPrescription: false,
            // a posição é definida ao salvar (fim do cardápio) e arrumada em "Organizar"
            sortOrder: 0,
            options: [],
          }}
        />
      )}
    </div>
  );
}
