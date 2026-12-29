import { CHARGE_MODES, chargeName, type ChargeTrade } from "@/lib/charge-mode";
import { answeredLook } from "@/lib/item-check/live";
import { plain } from "@/lib/item-check/suggest";
import { completeFix, lookAfter, packKey, type ItemAnswers, type ItemAsk, type ItemLook } from "@/lib/item-check/types";
import { MEASURE_UNITS, UNIT } from "@/lib/measure";
import { MAX_ANSWER, MAX_STORY, MAX_TURNS, MIN_STORY } from "@/lib/store-guide/limits";
import { STEP_INFO, stepsFor, type ShownStep, type StepsContext } from "@/lib/store-guide/steps";
import { GUIDE_LEADS, GUIDE_STEPS, type GuideItem, type GuidePick, type GuidePlan, type GuideTalk, type GuideTurn } from "@/lib/store-guide/types";

/* ==========================================================================
   O que a tela do Assistente guarda e as contas dela: uma sugestão nova por
   cima da anterior, o que vai para a IA e o que vai para a loja. Sem React e
   sem navegador, para testar.
   ========================================================================== */

/** O que a pessoa mexeu num item sugerido */
export type ItemEdit = { on: boolean; name: string; answers: ItemAnswers };
/** Resposta a uma pergunta do assistente. `own`: escrita no "Outra resposta" */
export type Reply = { text: string; own: boolean };

export type GuideState = {
  stage: "tell" | "plan" | "done";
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
  /** `at`: quando gravou. Passado um tempo, quem volta quer contar outra coisa */
  saved: { added: number; skipped: string[]; at: number } | null;
};

export const START: GuideState = { stage: "tell", story: "", talk: null, plan: null, edits: {}, replies: {}, change: "", skipAsks: false, asService: false, saved: null };

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const nameKey = (s: string) => plain(tidy(s));

/* ------------------------------ sugestão nova ------------------------------ */

/** Preço de uma unidade não serve para o quilo */
const samePrice = (a: GuideItem, b: GuideItem) => (a.fix.mode === "measure") === (b.fix.mode === "measure") && a.fix.unit === b.fix.unit;

const PRICE_LABEL = (i: GuideItem) => (i.fix.mode === "from" ? "Menor preço" : i.fix.mode === "measure" && i.fix.unit ? `Preço de ${/^\d/.test(UNIT[i.fix.unit].label) ? "" : "1 "}${UNIT[i.fix.unit].label}` : "Preço");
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
  if (fix.price == null || fix.mode === "qty" || asks.some((a) => a.key === "price")) return item;
  return { ...item, asks: [{ key: "price", label: PRICE_LABEL(item), kind: "money", value: fix.price, required: true }, ...asks] };
}

/** O que a pessoa já fez no item de mesmo nome (o da sugestão ou o que ela escreveu), sem as respostas que não servem mais */
function carry(prev: GuideState, item: GuideItem, used: Set<string>): ItemEdit {
  const fresh: ItemEdit = { on: !item.exists, name: item.name, answers: {} };
  const key = nameKey(item.name);
  const open = (prev.plan?.items ?? []).filter((i) => !used.has(i.id) && prev.edits[i.id]);
  const was = open.find((i) => nameKey(i.name) === key) ?? open.find((i) => nameKey(prev.edits[i.id].name) === key);
  if (!was) return fresh;
  used.add(was.id);
  const edit = prev.edits[was.id];
  // a sugestão trouxe outro valor para o campo: é o que a pessoa acabou de contar, e vale mais que o digitado antes
  const newer = (now: ItemAsk) => now.value != null && now.value !== was.asks.find((a) => a.key === now.key)?.value;
  const answers = Object.fromEntries(Object.entries(edit.answers).filter(([k]) => item.asks.some((a) => a.key === k && !newer(a)) && (k !== "price" || samePrice(was, item))));
  return { on: !item.exists && edit.on, name: tidy(edit.name) ? edit.name : item.name, answers };
}

/** Chegou uma sugestão. Vale também para a primeira */
export function takePlan(prev: GuideState, talk: GuideTalk, got: GuidePlan): GuideState {
  const plan: GuidePlan = { ...got, items: got.items.map(editable) };
  const used = new Set<string>();
  return {
    ...prev,
    stage: "plan",
    talk,
    plan,
    edits: Object.fromEntries(plan.items.map((i) => [i.id, carry(prev, i, used)])),
    replies: {},
    change: "",
    skipAsks: false,
    asService: plan.asService !== null && plan.asService === prev.plan?.asService && prev.asService,
    saved: null,
  };
}

/* ------------------------------ o que vai para a IA ------------------------------ */

export const replyText = (r: Reply | undefined) => tidy(r?.text ?? "").slice(0, MAX_ANSWER);

/**
 * A conversa com o que a pessoa respondeu e pediu agora. A pergunta pulada vai junto, em branco: é ela que conta a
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
  return { story: s.talk?.story ?? tidyStory(s.story), turns: [...before, ...said, ...asked] };
}

/** Não cabe mais pergunta nem pedido: só contando de novo */
export const talkFull = (s: GuideState) => (s.talk?.turns.length ?? 0) >= MAX_TURNS;

export const tidyStory = (s: string) => s.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
export function storyError(story: string): string | null {
  const n = tidyStory(story).length;
  if (n < MIN_STORY) return "Conte um pouco mais. Uma frase já ajuda.";
  return n > MAX_STORY ? "O texto ficou grande demais. Conte só o principal." : null;
}

/* ------------------------------ a espera ------------------------------ */

const WAIT: readonly [number, string][] = [
  [0, "Lendo o que você contou"],
  [3500, "Escolhendo o jeito de cobrar"],
  [9000, "Montando a sugestão"],
  [20_000, "Falta pouco, ainda montando"],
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
    const found: Record<string, string> = done.ok ? {} : { ...done.errors };
    if (name.length < 2) found.name = "Dê um nome para este item.";
    else if (name.length > MAX_ITEM_NAME) found.name = `Use no máximo ${MAX_ITEM_NAME} letras.`;
    else if (seen.has(nameKey(name))) found.name = "Já tem um item com o mesmo nome aqui.";
    seen.add(nameKey(name));
    if (Object.keys(found).length) errors[i.id] = found;
    return { name, description: i.description, section: i.section, fix: i.fix, asks: i.asks, answers: edit.answers, minutes: i.minutes, leadDays: i.leadDays };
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
  return answeredLook(lookAfter(draft, item.fix), item, answers);
}

/** "Preço fixo", "Por m²" */
export const wayText = (item: Pick<GuideItem, "fix">, trade: ChargeTrade) => (item.fix.mode === "measure" && item.fix.unit ? `Por ${UNIT[item.fix.unit].label}` : chargeName(item.fix.mode, trade));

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
const okTalk = (t: unknown): t is GuideTalk => isRecord(t) && isText(t.story) && listOf(t.turns, (x) => isText(x.question) && isText(x.answer));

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
  const { plan, talk } = v;
  if (!okPlan(plan) || !okTalk(talk)) return { ...START, story };
  const [edits, replies] = [isRecord(v.edits) ? v.edits : {}, isRecord(v.replies) ? v.replies : {}];
  const saved = isRecord(v.saved) && typeof v.saved.added === "number" && Array.isArray(v.saved.skipped) ? { added: v.saved.added, skipped: v.saved.skipped.filter(isText), at: savedAt } : null;
  return {
    stage: v.stage === "done" && saved ? "done" : v.stage === "tell" ? "tell" : "plan",
    story,
    talk,
    plan,
    edits: Object.fromEntries(
      plan.items.map((i) => {
        const e = edits[i.id];
        const ok = isRecord(e) && isText(e.name) && isRecord(e.answers) && Object.values(e.answers).every(isText);
        return [i.id, ok ? { on: e.on === true, name: e.name as string, answers: e.answers as ItemAnswers } : { on: !i.exists, name: i.name, answers: {} }];
      }),
    ),
    replies: Object.fromEntries(Object.entries(replies).flatMap(([k, r]) => (isRecord(r) && isText(r.text) ? [[k, { text: r.text, own: r.own === true }]] : []))),
    change: isText(v.change) ? v.change : "",
    skipAsks: v.skipAsks === true,
    asService: v.asService === true && plan.asService !== null,
    saved,
  };
}
