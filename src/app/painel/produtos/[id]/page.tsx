import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Prisma } from "@prisma/client";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { PieceHead } from "@/components/painel/pieces/head";
import { ProductForm } from "@/components/painel/product-form";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { chargeTrade } from "@/lib/charge-mode";
import { storeServiceKind } from "@/lib/service-kinds";
import { parseQuestions } from "@/lib/service-questions";
import { parseOptionGroups } from "@/lib/cart";
import { parseComboItems } from "@/lib/combo";
import { listComboChoices } from "@/lib/combo-server";
import { parseSaleHours } from "@/lib/sale-hours";
import { listAddonGroups } from "@/lib/addons-server";
import { parseCourse } from "@/lib/course";
import { openedMark } from "@/lib/opened-mark";
import { itemDigest } from "@/lib/item-check/digest";
import { draftOf } from "@/lib/item-check/types";
import { isReturn, monthWays, professionOf } from "@/lib/trade-fill";
import { panelClasses } from "@/lib/courses-server";
import { lessonSchool } from "@/lib/queries/lesson-school";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { isFashion } from "@/lib/variants";
import { loadVariants } from "@/lib/variants-server";
import { CourseClasses } from "@/components/painel/courses/classes";
import { saveGroup } from "../adicionais/actions";
import { cleanPhotos, hasExtraPhotos } from "@/lib/piece-photos";
import { deleteProduct, saveProduct } from "../actions";
import { withPicks } from "../combo-picks";
import { SavedToast } from "@/components/painel/limit-meter";

export const metadata: Metadata = { title: "Editar item" };

export default async function EditarProdutoPage({ params, searchParams }: PageProps<"/painel/produtos/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const photoRound = sp.proximo === "semfoto";
  const { store } = await requireMerchant();
  const row = await db.product.findFirst({ where: { id, storeId: store.id }, include: { itemCheck: { select: { digest: true, keep: true } } } });
  if (!row) notFound();
  const { itemCheck, ...product } = row;
  const trade = chargeTrade({ ...store, categorySlug: store.category.slug });
  // a profissão da loja; o preço da consulta só importa ao retorno
  const profession = professionOf({ ...store, categorySlug: store.category.slug }, isReturn(product.name) ? await db.product.findMany({ where: { storeId: store.id }, select: { name: true, price: true, priceType: true } }) : []);
  // "Está certo assim" vale enquanto o item for o mesmo
  const kept = Boolean(itemCheck?.keep) && itemCheck!.digest === itemDigest(draftOf(product, trade, profession));
  const sections = await db.product.findMany({
    where: { storeId: store.id },
    distinct: ["section"],
    select: { section: true },
  });

  const byClass = parseCourse(product.course)?.format === "CLASS";
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const services = kind === "service";
  const [comboChoices, addons, classes, school, courses] = await Promise.all([
    listComboChoices(store.id, product.id).then((l) => withPicks(store.id, kind, l)),
    listAddonGroups(store.id),
    byClass ? panelClasses(store.id, product.id) : null,
    services || product.course ? lessonSchool(store) : null,
    services ? db.product.count({ where: { storeId: store.id, NOT: { course: { equals: Prisma.DbNull } } } }) : 0,
  ]);
  // item que não pode mais entrar no combo: o formulário mostra o nome para a loja tirar
  const comboItems = parseComboItems(product.comboItems);
  const lostIds = comboItems.map((i) => i.productId).filter((x) => !comboChoices.some((c) => c.id === x));
  const comboLost = lostIds.length ? await db.product.findMany({ where: { storeId: store.id, id: { in: lostIds } }, select: { id: true, name: true } }) : [];
  const fashion = isFashion(store);
  const variants = fashion ? ((await loadVariants([product.id])).get(product.id) ?? []) : undefined;
  const missing = photoRound ? await db.product.count({ where: { storeId: store.id, imageUrl: null } }) : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {sp.salvo === "curso" && <SavedToast message="Curso salvo. Agora crie as turmas." />}
      {sp.salvo === "foto" && <SavedToast message="Foto salva. Agora este:" />}
      {fashion && !photoRound ? (
        <PieceHead title={product.name} />
      ) : (
        <PageHeader
          eyebrow={photoRound ? `Colocando fotos · ${missing === 1 ? "falta 1" : `faltam ${missing}`}` : itemsTitle(kind)}
          title={product.name}
          description={photoRound ? "Toque na caixa da foto, escolha a foto e salve. O app já abre o próximo." : "Altere o que precisar e salve."}
        />
      )}
      {classes && <CourseClasses productId={product.id} initial={classes} today={slotDay(new Date(), 0, storeZone(store.state))} startOpen={sp.turmas === "nova"} pros={school?.pros ?? []} />}
      <ProductForm
        classCount={classes?.length ?? 0}
        school={school}
        profession={profession}
        ways={monthWays({ ...store, categorySlug: store.category.slug }, courses > 0)}
        action={saveProduct}
        opened={openedMark("product", product)}
        kept={kept}
        deleteAction={deleteProduct.bind(null, product.id)}
        sections={sections.map((s) => s.section)}
        category={store.category}
        kind={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices })}
        trade={trade}
        live={store.status === "ACTIVE"}
        serviceKind={storeServiceKind({ ...store, categorySlug: store.category.slug })}
        photoRound={photoRound}
        product={{ ...product, photos: hasExtraPhotos(kind) ? cleanPhotos(product.photos, product.imageUrl) : [], options: parseOptionGroups(product.options), questions: parseQuestions(product.questions), comboItems, saleHours: parseSaleHours(product.saleHours) }}
        variants={variants}
        comboChoices={comboChoices}
        comboLost={comboLost}
        addons={addons}
        saveAddon={saveGroup}
      />
    </div>
  );
}
