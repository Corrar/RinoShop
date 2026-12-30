import type { Category, Store } from "@prisma/client";
import { SavedToast } from "@/components/painel/limit-meter";
import { isAndroidApp } from "@/lib/app-mode-server";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { getStoreLimits } from "@/lib/billing";
import { saleRowSelect, saleView } from "@/lib/combo";
import { db } from "@/lib/db";
import { loadItemChecks } from "@/lib/item-check/server";
import { autoCuts, nextSteps, salesKnown } from "@/lib/piece-agent/next";
import { parseAgent } from "@/lib/piece-agent/auto";
import { loadFacts } from "@/lib/piece-agent/facts-server";
import type { PieceFacts } from "@/lib/piece-agent/types";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { loadVariants } from "@/lib/variants-server";
import { productEmoji } from "@/lib/visuals";
import { productSaved } from "@/app/painel/produtos/saved";
import { quietOf } from "./helper/view";
import { oneNotice, pieceRow, tabFrom, uncounted } from "./list";
import { PiecesList } from "./pieces-list";

/** a sugestão é um extra: a lista não espera mais do que isto por ela */
const FACTS_WAIT_MS = 1_500;
/** Os fatos para escolher a sugestão; [] = falhou ou demorou, e a página abre sem ela */
async function factsInTime(store: Store): Promise<PieceFacts[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<PieceFacts[]>((done) => (timer = setTimeout(done, FACTS_WAIT_MS, [])));
  const facts = loadFacts(store).catch((e): PieceFacts[] => {
    console.error("[ajudante] fatos em Peças", e);
    return [];
  });
  return Promise.race([facts, late]).finally(() => clearTimeout(timer));
}

/** Painel › Peças: a lista da loja de roupa, da mais nova para a mais antiga */
export async function PiecesPage({ store, filtro, busca, salvo }: { store: Store & { category: Category }; filtro: unknown; busca: unknown; salvo: unknown }) {
  const [products, limits, checks, inApp, facts] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id }, // as que entraram juntas ficam na ordem das fotos
      orderBy: [{ createdAt: "desc" }, { sortOrder: "asc" }], select: { ...saleRowSelect, section: true, tags: true, imageUrl: true } }),
    getStoreLimits(store.id),
    // é só um aviso: se a conferência falhar, a lista abre do mesmo jeito
    loadItemChecks(store).catch((e) => {
      console.error("[item-check] aviso em Peças", e);
      return { items: [], pending: 0 };
    }),
    isAndroidApp(),
    factsInTime(store),
  ]);
  const variants = await loadVariants(products.map((p) => p.id));
  const byId = new Map(products.map((p) => [p.id, p]));
  const max = limits.maxProducts;
  const full = max != null && products.length >= max;
  const rows = products.map((p) => pieceRow(p, variants.get(p.id), store, productEmoji(p, store.category, store.serviceKind)));
  const photo = productPhotoEnabled();
  const agent = parseAgent(store.pieceAgent);
  const steps = facts.length ? nextSteps({ facts, uncounted: uncounted(rows).length, agent, full }) : [];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
      <SavedToast message={productSaved(salvo, store.status, "fashion")} />
      <PiecesList
        pieces={rows}
        tab={tabFrom(filtro)}
        search={typeof busca === "string" ? busca.slice(0, 60) : ""}
        toCount={filtro === "semquantidade"}
        notice={oneNotice({
          stuck: products.filter((p) => p.available && saleView(p, byId, "fashion").short.length > 0),
          used: products.length,
          max,
          check: checks.items.length,
          inApp,
        })}
        steps={steps}
        quiet={quietOf(steps, facts)}
        auto={{ ...agent.auto, items: autoCuts(facts, agent).map((p) => p.id), waits: facts.length > 0 && !salesKnown(facts) }}
        full={full}
        photo={photo}
        // a mesma regra da rota que lê a frase difícil
        canRead={photo && storeCanUseAi(store.status)}
        storeSlug={store.slug}
        asks={store.catalogOnRequest}
      />
    </div>
  );
}
