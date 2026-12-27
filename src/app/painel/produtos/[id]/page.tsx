import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/painel/product-form";
import { storeKindOf } from "@/lib/verticals";
import { chargeTrade } from "@/lib/charge-mode";
import { storeServiceKind } from "@/lib/service-kinds";
import { parseQuestions } from "@/lib/service-questions";
import { parseOptionGroups } from "@/lib/cart";
import { parseComboItems } from "@/lib/combo";
import { listComboChoices } from "@/lib/combo-server";
import { parseSaleHours } from "@/lib/sale-hours";
import { listAddonGroups } from "@/lib/addons-server";
import { saveGroup } from "../adicionais/actions";
import { deleteProduct, saveProduct } from "../actions";
import { SavedToast } from "@/components/painel/limit-meter";

export const metadata: Metadata = { title: "Editar produto" };

export default async function EditarProdutoPage({ params, searchParams }: PageProps<"/painel/produtos/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const photoRound = sp.proximo === "semfoto";
  const { store } = await requireMerchant();
  const product = await db.product.findFirst({ where: { id, storeId: store.id } });
  if (!product) notFound();
  const sections = await db.product.findMany({
    where: { storeId: store.id },
    distinct: ["section"],
    select: { section: true },
  });

  const [comboChoices, addons] = await Promise.all([listComboChoices(store.id, product.id), listAddonGroups(store.id)]);
  // item que não pode mais entrar no combo: o formulário mostra o nome para a loja tirar
  const comboItems = parseComboItems(product.comboItems);
  const lostIds = comboItems.map((i) => i.productId).filter((x) => !comboChoices.some((c) => c.id === x));
  const comboLost = lostIds.length ? await db.product.findMany({ where: { storeId: store.id, id: { in: lostIds } }, select: { id: true, name: true } }) : [];
  const missing = photoRound ? await db.product.count({ where: { storeId: store.id, imageUrl: null } }) : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {sp.salvo === "foto" && <SavedToast message="Foto salva. Agora este:" />}
      <PageHeader
        eyebrow={photoRound ? `Colocando fotos · ${missing === 1 ? "falta 1" : `faltam ${missing}`}` : "Produtos"}
        title={product.name}
        description={photoRound ? "Toque na caixa da foto, escolha a foto e salve. O app já abre o próximo." : "Altere o que precisar e salve."}
      />
      <ProductForm
        action={saveProduct}
        deleteAction={deleteProduct.bind(null, product.id)}
        sections={sections.map((s) => s.section)}
        category={store.category}
        kind={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices })}
        trade={chargeTrade({ ...store, categorySlug: store.category.slug })}
        live={store.status === "ACTIVE"}
        serviceKind={storeServiceKind({ ...store, categorySlug: store.category.slug })}
        photoRound={photoRound}
        product={{ ...product, options: parseOptionGroups(product.options), questions: parseQuestions(product.questions), comboItems, saleHours: parseSaleHours(product.saleHours) }}
        comboChoices={comboChoices}
        comboLost={comboLost}
        addons={addons}
        saveAddon={saveGroup}
      />
    </div>
  );
}
