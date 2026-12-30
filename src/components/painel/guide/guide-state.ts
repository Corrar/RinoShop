import { CHARGE_MODES, chargeName, type ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { answerOf, answeredLook } from "@/lib/item-check/live";
import { plain } from "@/lib/item-check/suggest";
import { completeFix, isOptionAsk, lookAfter, moreKey, optionAsks as asksOfOptions, optionKeys, optionsPriced, packKey, typedNames, type ItemAnswers, type ItemAsk, type ItemFix, type ItemLook } from "@/lib/item-check/types";
import { parseMonthly } from "@/lib/monthly";
import { MEASURE_UNITS, UNIT } from "@/lib/measure";
import { MAX_ANSWER, MAX_QUESTION, MAX_STORY, MAX_TURNS, tooShort } from "@/lib/store-guide/limits";
import { monthlyOn } from "@/lib/store-guide/months";
import { STEP_INFO, stepsFor, type ShownStep, type StepsContext } from "@/lib/store-guide/steps";
import { GUIDE_LEADS, GUIDE_STEPS, type GuideAnswer, type GuideBefore, type GuideItem, type GuidePick, type GuidePlan, type GuideTalk, type GuideTurn, type GuideWork } from "@/lib/store-guide/types";
import { typedMoneyError } from "@/lib/typed-money";
import { splitNames } from "../charge/form";

/* ==========================================================================
   O que a tela do Assistente guarda e as contas dela: uma sugestão nova por
   cima da anterior, o que vai para a IA e o que vai para a loja. Sem React e
   sem navegador, para testar.
   ========================================================================== */

/** O que a pessoa mexeu num item sugerido */
export type ItemEdit = { on: boolean; name: string; answers: ItemAnswers; /** trocou o tempo ou a volta de costume; ausente = o da sugestão */ minutes?: number | null; returnDays?: number | null };
/** O tempo e a volta que valem na tela: o que a pessoa trocou, ou o da sugestão */
export const timesOf = (i: GuideItem, e?: ItemEdit) => ({ minutes: e?.minutes === undefined ? i.minutes : e.minutes, returnDays: e?.returnDays === undefined ? (i.returnDays ?? null) : e.returnDays });
/** Resposta a uma pergunta do assistente. `own`: escrita no "Outra resposta" */
export type Reply = { text: string; own: boolean };

/** A dúvida respondida. `from`: de onde ela veio, que é para onde o Voltar leva */
export type Answered = { question: string; reply: GuideAnswer; from: "tell" | "plan" };

export type GuideState = {
  /** topics: a lista de dúvidas comuns inteira */
  stage: "tell" | "topics" | "answer" | "plan" | "done";
  /** o campo da história */
  story: string;
  /** o que gerou a sugestão que está na tela */
  talk: GuideTalk | null;
  plan: GuidePlan | null;
  /** por id do item */
  edits: Record<string, ItemEdit>;
  /** por id da pergunta */
  replies: Record<string, Reply>;
  /** "Mudar alguma coisa" */
  change: string;
  /** seguiu sem responder: as perguntas saem da frente */
  skipAsks: boolean;
  /** ligar atendimento de serviço junto */
  asService: boolean;
  answer: Answered | null;
  /** o campo da tela da resposta: outra pergunta, ou o que a pessoa vende */
  more: string;
  /** `at`: quando gravou. Passado um tempo, quem volta quer contar outra coisa */
  saved: { added: number; skipped: string[]; at: number } | null;
};

export const START: GuideState = { stage: "tell", story: "", talk: null, plan: null, edits: {}, replies: {}, change: "", skipAsks: false, asService: false, answer: null, more: "", saved: null };

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const nameKey = (s: string) => plain(tidy(s));

/* ------------------------------ sugestão nova ------------------------------ */

/** Preço de uma unidade não serve para o quilo */
const samePrice = (a: GuideItem, b: GuideItem) => (a.fix.mode === "measure") === (b.fix.mode === "measure") && a.fix.unit === b.fix.unit;

const PRICE_LABEL = (i: GuideItem) => (i.fix.mode === "from" ? "Menor preço" : i.fix.mode === "measure" && i.fix.unit ? `Preço de ${/^\d/.test(UNIT[i.fix.unit].label) ? "" : "1 "}${UNIT[i.fix.unit].label}` : "Preço");
/** O campo de preço de cada opção é só da tela: quem grava recebe o preço já na opção */
export const optionAsks = (item: GuideItem) => item.asks.filter(isOptionAsk);

/** O preço que já veio escrito também vira campo, preenchido: a leitura pode ter errado, e a loja corrige ali mesmo */
export function editable(item: GuideItem): GuideItem {
  const { fix, asks } = item;
  if (item.exists || fix.mode === "quote") return item;
  if (fix.packs?.some((p) => p.price != null)) {
    const own = fix.packs.flatMap((p): ItemAsk[] => {
      const key = packKey(p.units);
      const old = asks.find((a) => a.key === key);
      return p.price != null ? [{ key, label: `Preço de ${p.name.toLocaleLowerCase("pt-BR")}`, kind: "money", value: p.price, required: true }] : old ? [old] : [];
    });
    return { ...item, fix: { ...fix, packs: fix.packs.map((p) => ({ ...p, price: undefined })) }, asks: [...own, ...asks.filter((a) => !own.some((o) => o.key === a.key))] };
  }
  if (optionsPriced(fix)) return { ...item, asks: [...asksOfOptions(fix), ...asks.filter((a) => !isOptionAsk(a))] };
  if (fix.price == null || fix.mode === "qty" || asks.some((a) => a.key === "price")) return item;
  return { ...item, asks: [{ key: "price", label: PRICE_LABEL(item), kind: "money", value: fix.price, required: true }, ...asks] };
}

/** O valor de um campo agora; undefined = em branco ou não dá para ler */
function centsOf(ask: ItemAsk, answers: ItemAnswers): number | undefined {
  const text = answerOf(ask, answers);
  const cents = parseMoney(text);
  return !typedMoneyError(text, MAX_MONEY_CENTS) && cents > 0 ? cents : undefined;
}
const priced = <T extends { price?: number }>({ price: _, ...rest }: T, price: number | undefined) => ({ ...rest, ...(price != null ? { price } : {}) }) as T;

/** O item com o preço que está em cada opção na tela, no formato que o conferente e quem grava conhecem */
function settleOptions(item: GuideItem, answers: ItemAnswers): Pick<GuideItem, "fix" | "asks"> {
  const { fix, asks } = item;
  if (!fix.flavors || !asks.some(isOptionAsk)) return { fix, asks };
  const keys = optionKeys(fix);
  const items = fix.flavors.items.map((o, n) => {
    const ask = asks.find((a) => a.key === keys[n]);
    return ask ? priced(o, centsOf(ask, answers)) : o;
  });
  return { fix: { ...fix, flavors: { ...fix.flavors, items } }, asks: asks.filter((a) => !isOptionAsk(a)) };
}

/** O conserto com tudo o que já está escrito na tela. O que falta, ou não dá para ler, fica de fora */
function fixNow(item: GuideItem, answers: ItemAnswers): ItemFix {
  const { fix, asks } = settleOptions(item, answers);
  const ask = (key: string) => asks.find((a) => a.key === key);
  let out = fix;
  const price = ask("price");
  if (price) out = priced(out, centsOf(price, answers));
  if (out.packs) out = { ...out, packs: out.packs.map((p) => (ask(packKey(p.units)) ? priced(p, centsOf(ask(packKey(p.units))!, answers)) : p)) };
  const names = ask("flavors");
  if (names && out.flavors) {
    const seen = new Set<string>();
    out = { ...out, flavors: { ...out.flavors, items: splitNames(answerOf(names, answers)).filter((n) => !seen.has(nameKey(n)) && seen.add(nameKey(n))).map((name) => ({ name })) } };
  }
  if (out.more) out = { ...out, more: out.more.map((g, n) => (ask(moreKey(n)) ? { ...g, items: typedNames(answerOf(ask(moreKey(n))!, answers), g.paid) } : g)) };
  return out;
}

/** O que a pessoa já fez no item de mesmo nome (o da sugestão ou o que ela escreveu), sem as respostas que não servem mais */
function carry(prev: GuideState, item: GuideItem, used: Set<string>): ItemEdit {
  const fresh: ItemEdit = { on: !item.exists && !item.off, name: item.name, answers: {} };
  const key = nameKey(item.name);
  const open = (prev.plan?.items ?? []).filter((i) => !used.has(i.id) && prev.edits[i.id]);
  const was = open.find((i) => nameKey(i.name) === key) ?? open.find((i) => nameKey(prev.edits[i.id].name) === key);
  if (!was) return fresh;
  used.add(was.id);
  const edit = prev.edits[was.id];
  // a sugestão trouxe outro valor para o campo: é o que a pessoa acabou de contar, e vale mais que o digitado antes
  const newer = (now: ItemAsk) => now.value != null && now.value !== was.asks.find((a) => a.key === now.key)?.value;
  const answers = Object.fromEntries(Object.entries(edit.answers).filter(([k]) => item.asks.some((a) => a.key === k && !newer(a)) && (k !== "price" || samePrice(was, item))));
  // a escolha vale enquanto a sugestão é a mesma; se ela mudou, já traz a escolha ou o que a pessoa contou
  const times = { ...(edit.minutes !== undefined && item.minutes === was.minutes ? { minutes: edit.minutes } : {}), ...(edit.returnDays !== undefined && (item.returnDays ?? null) === (was.returnDays ?? null) ? { returnDays: edit.returnDays } : {}) };
  return { on: !item.exists && edit.on, name: tidy(edit.name) ? edit.name : item.name, answers, ...times };
}

/** Chegou uma sugestão. Vale também para a primeira */
export function takePlan(prev: GuideState, talk: GuideTalk, got: GuidePlan): GuideState {
  const plan: GuidePlan = { ...got, items: got.items.map(editable) };
  const used = new Set<string>();
  return {
    ...prev,
    stage: "plan",
    // a conversa pode ter começado na tela da resposta: a caixa do começo fica com a história que valeu
    story: talk.story,
    talk,
    plan,
    edits: Object.fromEntries(plan.items.map((i) => [i.id, carry(prev, i, used)])),
    replies: {},
    change: "",
    skipAsks: false,
    asService: plan.asService !== null && plan.asService === prev.plan?.asService && prev.asService,
    answer: null,
    more: "",
    saved: null,
  };
}

/* ------------------------------ resposta a uma dúvida ------------------------------ */

/** Chegou uma resposta. A sugestão que já existia e o que foi digitado nela continuam guardados */
export function takeAnswer(prev: GuideState, question: string, reply: GuideAnswer, from: Answered["from"]): GuideState {
  // a caixa fica livre para a próxima pergunta. Texto comprido pode ser uma história mal entendida: esse não some
  const story = from === "plan" || prev.story.length > MAX_QUESTION ? prev.story : (prev.talk?.story ?? "");
  return { ...prev, stage: "answer", answer: { question, reply, from }, story, change: from === "plan" ? "" : prev.change, more: "" };
}

/** Em que altura está, para o Voltar do celular: a dúvida que saiu da sugestão fica por cima dela */
export const stepOf = (s: GuideState) => (s.stage === "tell" ? 0 : s.stage === "answer" && s.answer?.from === "plan" ? 2 : 1);
/** Para onde o Voltar leva */
export const backFrom = (s: GuideState): "tell" | "plan" => (s.stage === "answer" && s.answer?.from === "plan" && s.plan ? "plan" : "tell");
/** O que a pessoa escreve na tela da resposta mexe na sugestão, ou começa outra conversa */
export const moreChanges = (s: GuideState) => backFrom(s) === "plan" && !talkFull(s);

/* ------------------------------ o que vai para a IA ------------------------------ */

export const replyText = (r: Reply | undefined) => tidy(r?.text ?? "").slice(0, MAX_ANSWER);

/** Há perguntas à vista nesta sugestão */
export const asksOpen = (s: GuideState) => Boolean(s.plan?.asks.length) && !s.skipAsks && !talkFull(s);
/** Todas têm resposta tocada: dá para refazer já, sem outro botão. A escrita à mão espera a pessoa terminar */
export const allAnswered = (s: GuideState, replies: Record<string, Reply>) => asksOpen(s) && s.plan!.asks.every((a) => replyText(replies[a.id])) && !Object.values(replies).some((r) => r.own);
/** Respondeu e ainda não valeu: colocar na loja agora deixaria a resposta para trás */
export const unsent = (s: GuideState) => asksOpen(s) && s.plan!.asks.some((a) => replyText(s.replies[a.id]));

/** Sem a IA e sem entender o caso: o que está na tela é só a pergunta */
export const isLost = (s: GuideState) => s.plan !== null && s.plan.source === "rules" && s.plan.asks.length > 0 && !s.skipAsks && !talkFull(s) && !s.plan.items.length && !s.plan.works.length;

const sentTimes = (i: GuideItem, e?: ItemEdit) => {
  const { minutes, returnDays } = timesOf(i, e);
  return { minutes, ...(returnDays !== (i.returnDays ?? null) || returnDays ? { returnDays } : {}) };
};
/** A sugestão como está na tela, com os nomes, os valores e o que foi desmarcado; null = ainda não há o que manter */
export function beforeOf(s: GuideState): GuideBefore | null {
  const { plan } = s;
  if (!plan || isLost(s) || !(plan.items.length || plan.works.length || plan.steps.length)) return null;
  return {
    lead: plan.lead,
    items: plan.items.map((i) => {
      const edit = s.edits[i.id];
      return { name: tidy(edit?.name ?? "").slice(0, MAX_ITEM_NAME) || i.name, description: i.description, section: i.section, fix: fixNow(i, edit?.answers ?? {}), leadDays: i.leadDays, ...sentTimes(i, edit), ...(i.common ? { common: true } : {}), ...(monthlyOn(i) ? { monthly: monthlyOn(i) } : {}), on: i.exists || (edit?.on ?? true) };
    }),
    works: plan.works.map((w) => w.title),
    steps: plan.steps.map((x) => x.id),
  };
}

/**
 * A conversa com o que a pessoa respondeu e pediu agora, e a sugestão que ela está vendo (sem ela, o assistente refaz
 * do zero e muda o que ninguém pediu). A pergunta pulada vai junto, em branco: é ela que conta a
 * rodada. Mandando só as respondidas, quem respondia uma por vez nunca parava de ouvir perguntas.
 */
export function nextTalk(s: GuideState): GuideTalk {
  const round: GuideTurn[] = (s.plan?.asks ?? []).map((a) => ({ question: a.question, answer: replyText(s.replies[a.id]) }));
  const change = tidy(s.change).slice(0, MAX_ANSWER);
  const before = s.talk?.turns ?? [];
  const asked: GuideTurn[] = change ? [{ question: "", answer: change }] : [];
  const room = Math.max(0, MAX_TURNS - before.length - asked.length);
  const answered = round.filter((t) => t.answer);
  // chegando no limite, o pedido escrito vale mais que uma resposta, e a resposta vale mais que a pulada
  const said = !answered.length && !change ? [] : round.length > room ? answered.slice(0, room) : round;
  const seen = beforeOf(s);
  return { story: s.talk?.story ?? tidyStory(s.story), turns: [...before, ...said, ...asked], ...(seen ? { before: seen } : {}) };
}
/** O que vai para o assistente a partir da tela da resposta */
export const moreTalk = (s: GuideState): GuideTalk => (moreChanges(s) ? nextTalk({ ...s, change: s.more }) : { story: tidyStory(s.more), turns: [] });

/** Não cabe mais pergunta nem pedido: só contando de novo */
export const talkFull = (s: GuideState) => (s.talk?.turns.length ?? 0) >= MAX_TURNS;

export const tidyStory = (s: string) => s.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
export function storyError(story: string): string | null {
  const text = tidyStory(story);
  if (tooShort(text)) return "Conte um pouco mais. Uma frase já ajuda.";
  return text.length > MAX_STORY ? "O texto ficou grande demais. Conte só o principal." : null;
}

/* ------------------------------ a espera ------------------------------ */

const WAIT: readonly [number, string][] = [
  [0, "Lendo o que você escreveu"],
  [3500, "Pensando no seu caso"],
  [9000, "Montando a resposta"],
  [20_000, "Falta pouco, só mais um instante"],
];
/** Em que etapa está depois de `ms` */
export const waitStep = (ms: number) => WAIT.findLastIndex(([at]) => ms >= at);
export const thinkingText = (step: number) => WAIT[Math.max(0, Math.min(step, WAIT.length - 1))][1];
export const WAIT_AT = WAIT.map(([at]) => at);

/* ------------------------------ o que vai para a loja ------------------------------ */

export const fieldId = (item: string, key: string) => `guia-${item}-${key}`;
export const MAX_ITEM_NAME = 80;
/** por id do item e por campo */
export type ItemErrors = Record<string, Record<string, string>>;

/** Tira um item da sugestão que está na tela; na loja nada muda */
export const dropItem = (s: GuideState, name: string): Partial<GuideState> => (s.plan ? { plan: { ...s.plan, items: s.plan.items.filter((i) => plain(i.name) !== plain(name)) } } : {});
export const pickedItems = (s: GuideState) => (s.plan?.items ?? []).filter((i) => !i.exists && s.edits[i.id]?.on);
export const countOn = (s: GuideState) => pickedItems(s).length;

const BY_TIME: readonly unknown[] = ["hora", "diaria"];
/** Marcou item por hora ou diária sem ligar o atendimento de serviço: a loja não teria como receber. `service`: já atende assim */
export const needsService = (s: GuideState, service: boolean) => !service && s.plan?.asService != null && !s.asService && pickedItems(s).some((i) => i.fix.mode === "measure" && BY_TIME.includes(i.fix.unit));

/** O primeiro campo com erro, na ordem da tela */
export function firstWrong(items: readonly GuideItem[], errors: ItemErrors): string | null {
  for (const i of items) {
    const found = errors[i.id];
    if (!found) continue;
    const key = ["name", ...i.asks.map((a) => a.key)].find((k) => found[k]);
    if (key) return fieldId(i.id, key);
  }
  return null;
}

/** `ids`: de que item é cada posição, para devolver o erro do servidor ao lugar certo */
export type Picked = { ok: true; picks: GuidePick[]; ids: string[] } | { ok: false; errors: ItemErrors; first: string | null };

/** Os itens marcados, prontos para gravar, ou o que falta em cada um. Quem grava confere tudo de novo */
export function collectPicks(s: GuideState): Picked {
  const on = pickedItems(s);
  const errors: ItemErrors = {};
  const seen = new Set<string>();
  const picks = on.map((i): GuidePick => {
    const edit = s.edits[i.id];
    const name = tidy(edit.name);
    const done = completeFix(i.fix, i.asks, edit.answers);
    const { fix, asks } = settleOptions(i, edit.answers);
    const answers = Object.fromEntries(Object.entries(edit.answers).filter(([key]) => !isOptionAsk({ key })));
    const found: Record<string, string> = done.ok ? {} : { ...done.errors };
    if (name.length < 2) found.name = "Dê um nome para este item.";
    else if (name.length > MAX_ITEM_NAME) found.name = `Use no máximo ${MAX_ITEM_NAME} letras.`;
    else if (seen.has(nameKey(name))) found.name = "Já tem um item com o mesmo nome aqui.";
    seen.add(nameKey(name));
    if (Object.keys(found).length) errors[i.id] = found;
    return { name, description: i.description, section: i.section, fix, asks, answers, leadDays: i.leadDays, ...sentTimes(i, edit), ...(monthlyOn(i) ? { monthly: monthlyOn(i) } : {}) };
  });
  return Object.keys(errors).length ? { ok: false, errors, first: firstWrong(on, errors) } : { ok: true, picks, ids: on.map((i) => i.id) };
}

/** Erros do servidor (por posição) de volta para cada item */
export const errorsById = (ids: readonly string[], errors: Record<number, Record<string, string>> = {}): ItemErrors =>
  Object.fromEntries(Object.entries(errors).flatMap(([n, e]) => (ids[Number(n)] ? [[ids[Number(n)], e]] : [])));

/* ------------------------------ como aparece ------------------------------ */

/** O item como o cliente vê, com o que a pessoa já digitou */
export function lookOf(item: GuideItem, trade: ChargeTrade, name: string, answers: ItemAnswers): ItemLook {
  const draft = { name: tidy(name) || item.name, description: item.description, trade, mode: item.fix.mode, price: 0, unit: null, packs: [], flavors: null, groups: [], questions: [] };
  const now = settleOptions(item, answers);
  return answeredLook(lookAfter(draft, now.fix), now, answers);
}

/** "Preço fixo", "Por m²" */
export const wayText = (item: Pick<GuideItem, "fix" | "monthly">, trade: ChargeTrade) => (monthlyOn(item) ? "Por mês" : item.fix.mode === "measure" && item.fix.unit ? `Por ${UNIT[item.fix.unit].label}` : chargeName(item.fix.mode, trade));

/**
 * O passo que é o caminho principal deste caso (null = são os itens) e os outros que servem para esta loja: sem o
 * principal, e sem Trabalhos quando as ideias já estão na tela. Curso e agenda só abrem o que serve com o serviço ligado.
 */
export function planSteps(plan: GuidePlan, place: StepsContext): { lead: ShownStep | null; rest: ShownStep[] } {
  const all = stepsFor(plan, place);
  const id = plan.lead;
  const lead = id === "items" || (id === "on-request" && place.onRequest) ? null : { ...STEP_INFO[id], id, why: plan.steps.find((s) => s.id === id)?.why || STEP_INFO[id].why };
  return { lead, rest: all.filter((s) => s.id !== id && !(s.id === "works" && plan.works.length) && (place.service || !BY_SERVICE.includes(s.id))) };
}
const BY_SERVICE: readonly unknown[] = ["course", "agenda"];
/** O caminho passa por curso ou agenda e a loja ainda não atende como serviço: ligar vem primeiro, com ou sem item */
export const serviceFirst = (plan: GuidePlan, place: StepsContext): boolean =>
  plan.asService !== null && !place.service && (plan.lead === "course" || (!plan.items.length && plan.steps.some((s) => BY_SERVICE.includes(s.id))));

/* ------------------------------ guardado na aba ------------------------------ */

const isText = (v: unknown): v is string => typeof v === "string";
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const listOf = (v: unknown, ok: (x: Record<string, unknown>) => boolean) => Array.isArray(v) && v.every((x) => isRecord(x) && ok(x));

const okItem = (i: Record<string, unknown>) =>
  isText(i.id) && isText(i.name) && isText(i.description) && isText(i.section) && isText(i.why) && isRecord(i.fix) && (CHARGE_MODES as readonly unknown[]).includes(i.fix.mode) && (i.fix.unit == null || (MEASURE_UNITS as readonly unknown[]).includes(i.fix.unit)) && listOf(i.asks, (a) => isText(a.key) && isText(a.label));
const okPlan = (p: unknown): p is GuidePlan =>
  isRecord(p) &&
  isText(p.heard) &&
  isText(p.advice) &&
  (GUIDE_LEADS as readonly unknown[]).includes(p.lead) &&
  listOf(p.asks, (a) => isText(a.id) && isText(a.question) && Array.isArray(a.options)) &&
  listOf(p.items, okItem) &&
  listOf(p.works, (w) => isText(w.title) && isText(w.tip)) &&
  listOf(p.steps, (x) => (GUIDE_STEPS as readonly unknown[]).includes(x.id));
const texts = (v: unknown) => (Array.isArray(v) ? v.filter(isText) : []);
/** De antes de existirem as fotos sugeridas e o id do item que já existe */
const fillPlan = (p: GuidePlan): GuidePlan => ({ ...p, items: p.items.map((i) => ({ ...i, existsId: isText(i.existsId) ? i.existsId : null, ...(i.monthly ? { monthly: parseMonthly(i.monthly) } : {}) })), works: p.works.map((w): GuideWork => ({ ...w, shots: texts(w.shots), text: isText(w.text) ? w.text : "" })) });
const okBefore = (b: unknown): b is GuideBefore =>
  isRecord(b) && (GUIDE_LEADS as readonly unknown[]).includes(b.lead) && listOf(b.items, (i) => isText(i.name) && isRecord(i.fix) && typeof i.on === "boolean") && Array.isArray(b.works) && b.works.every(isText) && Array.isArray(b.steps) && b.steps.every(isText);
function readAnswer(v: unknown, plan: boolean): Answered | null {
  if (!isRecord(v) || !isText(v.question) || !isRecord(v.reply) || !isText(v.reply.answer)) return null;
  const { answer, topics, support, source } = v.reply;
  return { question: v.question, from: v.from === "plan" && plan ? "plan" : "tell", reply: { answer, topics: texts(topics), support: support === true, source: source === "ai" ? "ai" : "rules" } };
}
const okTalk = (t: unknown): t is GuideTalk => isRecord(t) && isText(t.story) && listOf(t.turns, (x) => isText(x.question) && isText(x.answer));

const savedTimes = (e: Record<string, unknown>) => Object.fromEntries(["minutes", "returnDays"].flatMap((k) => (typeof e[k] === "number" || e[k] === null ? [[k, e[k]]] : [])));

/** quanto tempo os próximos passos continuam na tela para quem sai e volta (colocar foto, ver a loja) */
const DONE_KEEP = 30 * 60_000;
/** O que ficou guardado, conferido: de outra versão do app, sobra só a história */
export function parseGuide(raw: string | null, now = Date.now()): GuideState {
  let v: unknown = null;
  try {
    v = JSON.parse(raw ?? "null");
  } catch {
    /* gravado pela metade: começa vazio */
  }
  if (!isRecord(v)) return START;
  const savedAt = isRecord(v.saved) && typeof v.saved.at === "number" ? v.saved.at : 0;
  // já gravou há tempo: a história acabou, e a tela começa limpa
  if (v.stage === "done" && now - savedAt > DONE_KEEP) return START;
  const story = isText(v.story) ? v.story.slice(0, MAX_STORY) : "";
  const { plan: had, talk: said } = v;
  const known = okPlan(had) && okTalk(said);
  const answer = readAnswer(v.answer, known);
  const more = isText(v.more) ? v.more : "";
  /** a tela que não depende de sugestão */
  const alone = v.stage === "topics" ? "topics" : v.stage === "answer" && answer ? "answer" : null;
  if (!known) return { ...START, stage: alone ?? "tell", story, answer, more };
  const plan = fillPlan(had);
  const talk: GuideTalk = { story: said.story, turns: said.turns, ...(okBefore(said.before) ? { before: said.before } : {}) };
  const [edits, replies] = [isRecord(v.edits) ? v.edits : {}, isRecord(v.replies) ? v.replies : {}];
  const saved = isRecord(v.saved) && typeof v.saved.added === "number" && Array.isArray(v.saved.skipped) ? { added: v.saved.added, skipped: v.saved.skipped.filter(isText), at: savedAt } : null;
  return {
    stage: alone ?? (v.stage === "done" && saved ? "done" : v.stage === "tell" ? "tell" : "plan"),
    story,
    talk,
    plan,
    edits: Object.fromEntries(
      plan.items.map((i) => {
        const e = edits[i.id];
        const ok = isRecord(e) && isText(e.name) && isRecord(e.answers) && Object.values(e.answers).every(isText);
        return [i.id, ok ? { on: e.on === true, name: e.name as string, answers: e.answers as ItemAnswers, ...savedTimes(e) } : { on: !i.exists && !i.off, name: i.name, answers: {} }];
      }),
    ),
    replies: Object.fromEntries(Object.entries(replies).flatMap(([k, r]) => (isRecord(r) && isText(r.text) ? [[k, { text: r.text, own: r.own === true }]] : []))),
    change: isText(v.change) ? v.change : "",
    skipAsks: v.skipAsks === true,
    asService: v.asService === true && plan.asService !== null,
    answer,
    more,
    saved,
  };
}
