import { sold } from "@/lib/fashion-list";
import { STALE_DAYS, type NextStep, type PieceAgent, type PieceFacts } from "./types";

/* ==========================================================================
   A melhor coisa a fazer agora, escolhida com os números da loja. Regras
   puras, sem banco e sem React: a tela mostra o primeiro cartão que a pessoa
   não dispensou. O texto traz o motivo e não promete venda.
   ========================================================================== */

const DAY = 86_400_000;
/** o tamanho saiu tantas vezes em 30 dias */
const SIZE_SOLD = 2;
/** a peça saiu tantas vezes em 14 dias e só resta uma */
const FAST_SOLD = 3;
/** dias sem peça nova */
const NEWS_DAYS = 14;
/** por quantos dias o cartão do automático fica */
const AUTO_DAYS = 7;
/** sem um tempo de vendas registradas não dá para dizer que a peça não vende: só depois de tantos dias, e com outro texto */
const NO_SALES_DAYS = 60;
const MAX_STALE = 60;
/** peças por assunto: dispensar o cartão de uma não esconde a outra */
const MAX_EACH = 3;

const pieces = (n: number) => `${n} ${n === 1 ? "peça" : "peças"}`;
const onPromo = (p: PieceFacts) => p.promoPrice != null && p.promoPrice < p.price;
const imagesOf = (list: readonly PieceFacts[]) => list.flatMap((p) => p.imageUrl || []).slice(0, 3);

/** A loja registra vendas (balcão ou app) há tempo bastante para "não vendeu em 45 dias" ser verdade */
export const salesKnown = (facts: readonly PieceFacts[]): boolean => facts.some((p) => (p.firstSale ?? -1) >= STALE_DAYS);
/** Há quantos dias nada acontece com a peça: nem venda, nem reposição, nem volta à loja */
const stillFor = (p: PieceFacts) => Math.min(p.age, p.lastSold ?? Infinity, p.restocked ?? Infinity);

/** As paradas que dá para baixar o preço, a mais parada primeiro; em promoção, dela ou do dia, não entra. `kept` = as que o dono não quer: ficam de fora */
export function stalePieces(facts: readonly PieceFacts[], kept: readonly string[] = []): PieceFacts[] {
  const days = salesKnown(facts) ? STALE_DAYS : NO_SALES_DAYS;
  const out = new Set(kept);
  return facts
    .filter((p) => p.plain && !sold(p) && !onPromo(p) && !p.dealt && !out.has(p.id) && stillFor(p) >= days)
    .sort((a, b) => stillFor(b) - stillFor(a));
}

/** O que o automático baixou e ainda está com o preço dele. A que o dono já mudou fica de fora */
export const autoCuts = (facts: readonly PieceFacts[], agent: PieceAgent): PieceFacts[] => {
  const promo = new Map(agent.last?.items.map((i) => [i.id, i.promo]));
  return facts.filter((p) => p.promoPrice !== null && promo.get(p.id) === p.promoPrice);
};

const restock = (key: "waiting" | "size" | "fast", mark: string, p: PieceFacts, text: string): NextStep => ({
  key,
  mark: `${key}:${p.id}:${mark}`,
  title: p.name,
  text,
  button: "Repor",
  images: imagesOf([p]),
  go: { open: "restock", id: p.id },
});

/** Os cartões que servem agora, do mais importante para o menos. `uncounted` = peças sem quantidade; `full` = o plano não deixa cadastrar mais */
export function nextSteps({ facts, uncounted, agent, full, now = new Date() }: { facts: readonly PieceFacts[]; uncounted: number; agent: PieceAgent; full: boolean; now?: Date }): NextStep[] {
  const steps: NextStep[] = [];

  const last = agent.last;
  const cut = last && now.getTime() - Date.parse(last.at) < AUTO_DAYS * DAY ? autoCuts(facts, agent) : [];
  if (last && cut.length)
    steps.push({
      key: "auto",
      mark: `auto:${last.at}`,
      title: `Baixei o preço de ${pieces(cut.length)} ${cut.length === 1 ? "parada" : "paradas"}`,
      text: agent.auto.on ? "Você pode desfazer ou desligar." : "Você pode desfazer.",
      button: "Ver",
      images: imagesOf(cut),
      go: { open: "auto" },
    });

  // com unidade guardada e fora de venda, repor não resolve
  const waiting = facts.filter((p) => p.waiting > 0 && sold(p) && !(p.stock !== null && p.stock > 0)).sort((a, b) => b.waiting - a.waiting);
  for (const p of waiting.slice(0, MAX_EACH)) {
    const step = restock("waiting", String(p.waiting), p, `${p.waiting} ${p.waiting === 1 ? "cliente pediu" : "clientes pediram"} para avisar quando voltar.`);
    // sem quantidade para repor, quem resolve é a ficha: lá ela volta à venda
    steps.push(p.countsStock === false ? { ...step, button: "Abrir", go: { href: `/painel/produtos/${p.id}` } } : step);
  }

  const sizes = facts
    .flatMap((p) => {
      if (sold(p) || p.countsStock === false || !p.sizes.some((s) => s.left > 0)) return [];
      const [gone] = p.sizes.filter((s) => s.left <= 0 && s.sold >= SIZE_SOLD).sort((a, b) => b.sold - a.sold);
      return gone ? [{ p, gone }] : [];
    })
    .sort((a, b) => b.gone.sold - a.gone.sold);
  // a conta de 30 dias só diminui com o tamanho em falta: na marca, faria o cartão dispensado voltar
  for (const { p, gone } of sizes.slice(0, MAX_EACH)) steps.push(restock("size", gone.id, p, `Saíram ${gone.sold} no ${gone.name} em 30 dias. Acabou.`));

  const said = new Set(sizes.map((x) => x.p.id));
  const fast = facts.filter((p) => !sold(p) && p.countsStock !== false && p.stock === 1 && p.sold14 >= FAST_SOLD && !said.has(p.id)).sort((a, b) => b.sold14 - a.sold14);
  for (const p of fast.slice(0, MAX_EACH)) steps.push(restock("fast", "1", p, `Saíram ${p.sold14} em 14 dias. Só resta 1.`));

  const stale = stalePieces(facts, agent.kept).slice(0, MAX_STALE);
  if (stale.length) {
    const known = salesKnown(facts);
    steps.push({
      key: "stale",
      mark: "stale",
      count: stale.length,
      title: known ? `${pieces(stale.length)} ${stale.length === 1 ? "parada" : "paradas"}` : `Baixar o preço de ${pieces(stale.length)}?`,
      text: known ? `Sem vender há ${STALE_DAYS} dias ou mais.` : `Há mais de ${NO_SALES_DAYS} dias na loja.`,
      button: "Baixar o preço",
      images: imagesOf(stale),
      go: { open: "stale", ids: stale.map((p) => p.id) },
    });
  }

  if (uncounted > 0)
    steps.push({
      key: "count",
      mark: "count",
      count: uncounted,
      title: `${pieces(uncounted)} sem quantidade`,
      text: "O cliente pode pedir um tamanho que já acabou.",
      button: "Contar",
      images: [],
      go: { open: "count" },
    });

  const newest = facts.length ? facts.reduce((a, b) => (b.age < a.age ? b : a)) : null;
  if (newest && newest.age >= NEWS_DAYS && !full)
    steps.push({
      key: "news",
      mark: `news:${newest.id}`,
      title: `Sem peça nova há ${newest.age} dias`,
      text: "As novas aparecem primeiro na sua loja.",
      button: "Novas peças",
      images: [],
      go: { href: "/painel/produtos/pecas" },
    });

  return steps;
}
