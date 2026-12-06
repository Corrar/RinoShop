/* Autoteste da busca contra o seed — `npx tsx scripts/search-check.ts`
   Requer o banco populado (`npm run db:seed`). */
import Module from "node:module";

// "server-only" lança erro fora do bundle do Next; aqui é seguro ignorá-lo.
type Loader = (request: string, parent: unknown, isMain: boolean) => unknown;
const mod = Module as unknown as { _load: Loader };
const originalLoad = mod._load;
mod._load = function (request, parent, isMain) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, parent, isMain);
};

type Check = {
  q: string;
  /** slug(s) de loja que devem aparecer entre os N primeiros */
  stores?: string[];
  top?: number;
  /** categoria que deve aparecer nas sugestões de categoria */
  category?: string;
  /** deve vir algum produto cujo nome contenha este texto (normalizado) */
  product?: string;
  /** espera sugestão "Você quis dizer" ou correção automática contendo isto */
  correction?: string;
};

const CHECKS: Check[] = [
  { q: "farmacia", stores: ["drogaria-saude-total", "farmacia-popular-rinopolis"], top: 3, category: "farmacias" },
  { q: "remedio", stores: ["drogaria-saude-total", "farmacia-popular-rinopolis"], top: 3, category: "farmacias" },
  { q: "hamburguer", stores: ["burguer-do-ze"], top: 1, category: "lanches" },
  { q: "hamburger", stores: ["burguer-do-ze"], top: 1, category: "lanches" },
  { q: "pizaria", stores: ["pizzaria-forno-a-lenha"], top: 1, category: "pizzarias", correction: "pizzaria" },
  { q: "roupa", stores: ["boutique-flor-de-lis", "point-do-jeans"], top: 4, category: "moda" },
  { q: "tenis", stores: ["passo-certo-calcados"], top: 1, category: "calcados", product: "tenis" },
  { q: "conserto celular", stores: ["teccell-assistencia"], top: 1, category: "eletronicos" },
  { q: "acai", stores: ["acai-tropical"], top: 1, category: "acai-e-doces", product: "acai" },
  { q: "racao cachorro", stores: ["pet-amigo"], top: 1, category: "pet", product: "racao" },
  // extras
  { q: "Remédios", stores: ["drogaria-saude-total"], top: 3 },
  { q: "x-tudo", stores: ["burguer-do-ze"], top: 1, product: "x tudo" },
  { q: "pizzarias", stores: ["pizzaria-forno-a-lenha"], top: 1 },
  { q: "farm", stores: ["farmacia-popular-rinopolis"], top: 3 },
  { q: "cabelo", stores: ["studio-bela-hair"], top: 2, category: "beleza" },
  { q: "pet shop", stores: ["pet-amigo"], top: 1 },
  { q: "pizza aberto agora entrega", top: 1 },
];

async function main() {
  const { search, suggest, tokenize, stem, damerauLevenshtein } = await import("../src/lib/search");
  const { normalize } = await import("../src/lib/utils");
  const { db } = await import("../src/lib/db");

  let failed = 0;
  const assert = (ok: boolean, msg: string) => {
    if (!ok) {
      failed++;
      console.log(`   ✗ ${msg}`);
    }
  };

  // unidades
  assert(damerauLevenshtein("pizaria", "pizzaria") === 1, "DL pizaria/pizzaria = 1");
  assert(damerauLevenshtein("hamburger", "hamburguer") === 1, "DL hamburger/hamburguer = 1");
  assert(damerauLevenshtein("ab", "ba") === 1, "DL transposição = 1");
  assert(stem("pizzarias") === "pizzaria" && stem("racoes") === "racao" && stem("paes") === "pao", "stem plural");
  assert(stem("tenis") === "tenis", "stem não mexe em 'tenis'");
  assert(tokenize("X-Tudo da casa").includes("xtudo"), "tokenize x-tudo");

  const t0 = performance.now();
  for (const c of CHECKS) {
    const r = await search(c.q);
    const slugs = r.stores.map((s) => s.slug);
    const top = slugs.slice(0, c.top ?? 3);
    const before = failed;
    if (c.q === "pizza aberto agora entrega") {
      assert(r.intents.open && r.intents.delivery, "intenções 'aberto agora' + 'entrega' detectadas");
      assert(r.stores.every((s) => s.open && s.deliveryAvailable), "filtros de intenção aplicados");
    }
    for (const s of c.stores ?? []) assert(top.includes(s), `"${c.q}": esperava ${s} no top ${c.top ?? 3} (veio ${top.join(", ") || "nada"})`);
    if (c.category) {
      assert(
        r.categories.some((x) => x.slug === c.category),
        `"${c.q}": esperava categoria ${c.category} (veio ${r.categories.map((x) => x.slug).join(", ") || "nada"})`,
      );
    }
    if (c.product) {
      assert(
        r.products.some((p) => normalize(p.name).includes(c.product!)),
        `"${c.q}": esperava produto com "${c.product}" (veio ${r.products.map((p) => p.name).join(", ") || "nada"})`,
      );
    }
    if (c.correction) {
      const corr = normalize(r.didYouMean ?? "") + " " + normalize(r.correctedFrom ? r.query : "");
      assert(corr.includes(c.correction), `"${c.q}": esperava "Você quis dizer ${c.correction}" (veio ${r.didYouMean ?? "-"})`);
    }
    const mark = failed === before ? "✓" : "✗";
    console.log(
      `${mark} ${c.q.padEnd(28)} ${String(r.total).padStart(2)} lojas · ${slugs.slice(0, 3).join(", ")}${
        r.didYouMean ? ` · quis dizer: ${r.didYouMean}` : ""
      } · ${r.tookMs}ms`,
    );
  }

  const s = await suggest("piz");
  assert(s.stores.some((x) => x.slug === "pizzaria-forno-a-lenha"), 'suggest("piz") traz a pizzaria');
  const s2 = await suggest("");
  assert(s2.queries.length > 0, "suggest vazio traz buscas populares");
  console.log(`✓ suggest("piz") → ${s.stores.map((x) => x.name).join(", ")}`);

  const none = await search("xyzzyqwerty");
  assert(none.stores.length === 0, "consulta sem sentido não retorna lojas");

  console.log(`\n${CHECKS.length} consultas em ${Math.round(performance.now() - t0)}ms`);
  await db.$disconnect();
  if (failed) {
    console.log(`\n${failed} verificação(ões) falharam`);
    process.exit(1);
  }
  console.log("\nTudo certo ✔");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
