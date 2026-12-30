import { money } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { LOST, editPlan, itemsNamed, type EditTools } from "./edit";
import { MAX_QUESTION, MAX_TURNS } from "./limits";
import { lostNow, usedIn } from "./lost";
import { NOBODY, OUT, SAME, costsAsk, entersAsk, isLostQuestion, readTap, whoseAsk } from "./lost-tap";
import { looseIn, moneyIn, readSaid } from "./said";
import { SIZE_ADJECTIVE, isSizes } from "./sizes";
import type { GuideAsk, GuideBefore, GuideItem, GuidePlan, GuideTalk } from "./types";
import { FORBIDDEN, isMedicine } from "./words";

/* ==========================================================================
   Valor sem lugar no meio da conversa ("corte 40, barba 20", com Corte na
   lista e Barba não): em vez de pedir para escrever de novo, uma pergunta de
   um toque por vez. O toque é lido aqui, sem a IA. O que não dá para perguntar
   com certeza continua com o aviso escrito de lost.ts.
   ========================================================================== */

/** começo do id: a tela mostra só botões */
export const LOST_ASK = "valor-";
const MAX_NAMES = 4;
const MAX_PIECES = 6;
const SIZE_NAME = /^(?:familia|broto|inteir[oa]|mei[oa]|metade|individual|gigante|mini|maxi|kids|infantil|normal|pp?|m|gg?|xg)$/;

type Before = GuideTalk & { before: GuideBefore };

/* ------------------------------ o que ela escreveu, valor por valor ------------------------------ */

type Piece = { name: string; cents: number[] };
/** outro tipo de pedido no meio: não dá para saber o que cada valor faz */
const OTHER = /\b(?:era|estava|custava|antes|mensalidades?|matriculas?|turmas?|adicional|adicionais|acrescimo|borda|tir\w+|remov\w+|apag\w+|exclu\w+|aument\w+|baix\w+|abaix\w+|diminu\w+|reduz\w*|sob[ea]|reajust\w+|separ\w+|divid\w+|junt\w+|desconto|promoc\w+|entreg\w+|taxas?|frete|encomenda|orcamento|vezes|parcel\w+|tudo|todos|todas|cada|partir)\b|%|\br\$ [\d,]+ (?:para|pra|por|a|ate) r\$/;
const HEAD = /^(?:(?:,|e|ou|o|a|os|as|do|da|dos|das|no|na|por|para|pra|de|um|uma|tambem|coloc\w+|bot(?:a|e|ar)|poe|adicion\w+|acrescent\w+|inclu\w+|mud\w+|agora|preco|valor)(?: |$))+/;
const TAIL = /(?:(?:^| )(?:,|e|ou|=|o|a|por|para|pra|de|custa|sai|fica|agora|vai|ser|reais|real|n[oa] (?:pix|cartao|credito|debito|dinheiro)|a vista))+$/;
const tidy = (s: string) => s.replace(/[():"“”]/g, " ").replace(/\s*,\s*/g, " , ").replace(/\s+/g, " ").trim();
const nameIn = (s: string) => tidy(s).replace(/^(?:(?:reais|real|n[oa] (?:pix|cartao|credito|debito|dinheiro)|a vista)(?: |$))+/, "").replace(HEAD, "").trim().replace(TAIL, "").trim();

/** "corte 40, barba 20" → cada nome com os seus valores. null = não é uma lista dessas */
function piecesOf(text: string): Piece[] | null {
  const out: Piece[] = [];
  for (const sentence of text.split(/[\n;!?]+|\.(?!\d)/)) {
    const marks = [...[...sentence.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, cents: moneyIn(m[0])[0] })), ...looseIn(sentence)].sort((a, b) => a.at - b.at);
    if (!marks.length) {
      if (/[a-z]/.test(sentence)) return null;
      continue;
    }
    for (const [i, m] of marks.entries()) {
      const between = sentence.slice(i ? marks[i - 1].end : 0, m.at);
      const name = nameIn(between);
      // "200 ou 210", "9 no pix e 10 no cartão": o mesmo item. Com vírgula, é outro valor, sem nome
      if (!name && i && !between.includes(",")) out.at(-1)!.cents.push(m.cents);
      else out.push({ name, cents: [m.cents] });
    }
    if (nameIn(sentence.slice(marks.at(-1)!.end))) return null;
  }
  if (out.some((p) => /\d|r\$/.test(p.name))) return null;
  // "coxinha 9, coxinha 11": o mesmo item com dois valores
  return out.reduce<Piece[]>((all, p) => {
    const same = p.name && all.find((x) => x.name === p.name);
    if (!same) return [...all, p];
    same.cents.push(...p.cents);
    return all;
  }, []);
}

/* ------------------------------ as perguntas ------------------------------ */

const edit = (talk: Before, before: GuideBefore, tools: EditTools, text: string, sure?: "new" | "change") => editPlan({ story: talk.story, turns: [{ question: "", answer: text }], before }, tools, sure);

export type LostTools = { tools: EditTools; /** a sugestão como ela volta na próxima mensagem */ keep: (p: GuidePlan) => GuideBefore };

/**
 * `plan`: a sugestão que vai para a tela, sem o aviso. `sure`: ela acabou de escrever, e as regras podem fazer na hora
 * o que é certo ("corte 40", com um Corte só). null = nada a perguntar: o aviso continua.
 */
export function askLost(talk: Before, plan: GuidePlan, { tools, keep }: LostTools, sure: boolean): GuidePlan | null {
  const at = talk.turns.findLastIndex((t) => !t.question.trim() && t.answer.trim());
  // conversa cheia não leva mais resposta, e com outra pergunta na tela esta não seria de um toque
  if (at < 0 || plan.asks.length || talk.turns.length >= MAX_TURNS) return null;
  const request = talk.turns[at];
  const said = readSaid({ story: "", turns: [request] }).text.trim();
  if (OTHER.test(said) || FORBIDDEN.test(said) || isMedicine(said, tools.pharmacy)) return null;
  const pieces = piecesOf(said);
  if (!pieces || pieces.length > MAX_PIECES) return null;
  // "a família é 35": com um item de tamanhos na lista, pode ser o tamanho dele
  if (plan.items.some((i) => isSizes(i.fix)) && pieces.some((p) => SIZE_ADJECTIVE.test(p.name) || SIZE_NAME.test(p.name))) return null;

  const lost = new Set(lostNow({ story: talk.story, turns: [request], before: talk.before }, { ...plan, advice: "", heard: "" }));
  const asked = talk.turns.slice(at + 1).filter((t) => isLostQuestion(t.question)).map((t) => normalize(t.question));
  const wasAsked = (p: Piece) => asked.some((q) => p.cents.every((c) => q.includes(normalize(money(c)))) && (p.name ? q.includes(normalize(p.name)) : q === normalize(whoseAsk(money(p.cents[0])))));
  const owners = (p: Piece, on: GuidePlan) => (p.name ? itemsNamed(p.name, keep(on).items) : []);
  const has = (i: GuideItem, c: number) => usedIn([i]).has(c);
  /** este pedaço ainda não está em lugar nenhum da sugestão */
  const open = (p: Piece, on: GuidePlan) => {
    if (wasAsked(p)) return false;
    const [own] = owners(p, on);
    if (own?.exact) return p.cents.some((c) => !on.items.some((i) => i.name === own.name && has(i, c)));
    return sure || p.cents.some((c) => lost.has(c) || on.items.filter((i) => has(i, c)).length < pieces.filter((x) => x.cents.includes(c)).length);
  };

  let now = plan;
  const done: string[] = [];
  if (sure)
    for (const p of pieces.filter((x) => x.cents.length === 1 && open(x, plan))) {
      const [own] = owners(p, now);
      if (!own?.exact) continue;
      const next = edit(talk, keep(now), tools, `${own.name} agora = ${money(p.cents[0])}`, "change");
      if (!next.changed || next.plan.asks.length || open(p, next.plan)) continue;
      now = next.plan;
      done.push(`${own.name} agora custa ${money(p.cents[0])}.`);
    }
  const left = pieces.filter((p) => open(p, now));
  // só pergunta o que o toque consegue fazer
  const works = (a: Omit<GuideAsk, "id">) => a.question.length <= MAX_QUESTION && a.options.slice(0, -1).every((answer) => {
    const tap = readTap({ question: a.question, answer });
    return tap && edit(talk, keep(now), tools, tap.text, tap.sure).changed;
  });
  const asks = left.map((p): Omit<GuideAsk, "id"> | null => {
    const own = owners(p, now);
    const prices = p.cents.map((c) => money(c));
    if (own[0]?.exact) return { question: costsAsk(own[0].name, prices), options: [...prices, SAME] };
    if (prices.length > 1) return null;
    // nome que ainda não está na lista, e que não lembra nenhum dela
    if (p.name && !own.length) {
      const name = tools.spell(p.name);
      return { question: entersAsk(name, prices[0]), options: [`Sim, colocar ${name}`, OUT] };
    }
    const names = own.length ? own.map((o) => o.name) : now.items.filter((i) => !i.off).map((i) => i.name);
    return names.length && names.length <= MAX_NAMES ? { question: whoseAsk(prices[0]), options: [...names, NOBODY] } : null;
  });
  // o que não cabe numa pergunta continua escrito no aviso
  if (!asks.every((a) => a && works(a)) || (!asks.length && !done.length)) return null;
  // o que o pedido já tinha mudado continua dito
  const was = sure ? plan.advice.replace(LOST, "").replace("O resto ficou igual.", "").trim() : "";
  const changed = [was, ...done].filter(Boolean).join(" ");
  return {
    ...now,
    ...(sure ? { heard: changed ? "Mudei só o que você pediu." : "Só falta confirmar com você.", advice: changed ? `${changed} O resto ficou igual.` : "Nada mudou ainda." } : {}),
    asks: asks[0] ? [{ id: `${LOST_ASK}${talk.turns.length}`, ...asks[0] }] : [],
  };
}

/** Ela tocou: faz o que o toque diz, e só isso, e traz a próxima pergunta que faltar */
export function answerLost(talk: Before, help: LostTools): GuidePlan {
  const tap = readTap(talk.turns.at(-1)!);
  const plan = tap ? edit(talk, talk.before, help.tools, tap.text, tap.sure).plan : { ...edit(talk, talk.before, help.tools, "obrigada").plan, heard: "Deixei como estava.", advice: "Confira a lista e coloque na loja." };
  return askLost(talk, plan, help, false) ?? plan;
}
