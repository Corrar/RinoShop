"use client";

import { useEffect, useRef, useState } from "react";
import { addGuideItems, turnOnGuideService } from "@/app/painel/assistente/actions";
import { doDeeds, undoDeeds } from "@/app/painel/assistente/deed-actions";
import { toast } from "@/components/ui/toast";
import { useStepBack } from "@/components/ui/use-step-back";
import type { ChargeTrade } from "@/lib/charge-mode";
import { reportActionFailure, runAction } from "@/lib/safe-action";
import { requestGuide } from "@/lib/store-guide/client";
import { PRIVATE_NOTE } from "@/lib/store-guide/private";
import { entersCounted } from "@/lib/store-guide/pieces";
import type { StepsContext } from "@/lib/store-guide/steps";
import type { CraftScreen } from "@/lib/store-guide/trade";
import type { ReadyRow } from "@/lib/store-guide/deeds/ready";
import type { Deed, DeedRead, DeedReply } from "@/lib/store-guide/deeds/types";
import { MORE_UNDO, NO_UNDO, dropUndo, isUndo, undoesAll, undoSpent } from "@/lib/store-guide/deeds/undo";
import { isAnswer, isDeeds, type GuideItem, type GuideTalk } from "@/lib/store-guide/types";
import type { StoreReview } from "@/lib/store-review/types";
import { AnswerView } from "./answer";
import { DeedCard } from "./deed-card";
import { DoneView } from "./done";
import { focusFirst } from "./focus";
import { askExamples, storyExamples, type StoryExample } from "./guide-examples";
import { START, type GuideState, backFrom, collectPicks, countOn, dropItem, errorsById, firstWrong, moreChanges, moreTalk, needsService, nextTalk, pickedItems, stepOf, storyError, takeAnswer, takePlan, tidyStory, unsent, type Answered, type ItemErrors } from "./guide-state";
import { areaOf, commonTopics, topicsOf } from "./guide-topics";
import { NextStep, nextOf } from "./next-step";
import type { Problem } from "./parts";
import { PlanView, SERVICE_ID } from "./plan";
import { ReadyCard } from "./ready-card";
import { StoreReviewCard } from "./review";
import { SaveBar } from "./save-bar";
import { TellView } from "./tell";
import { AllTopics, CommonTopics } from "./topics";
import { readUndos, writeUndos } from "./undo-kept";
import { useGuide } from "./use-guide";

const OFFLINE = "Sem internet. Confira sua conexão e tente de novo.";
const FAIL = "Não consegui responder agora. Tente de novo.";
/** O que uma ordem deu. Não vai para a aba: na volta, o Desfazer poderia estar velho */
type Ordered = { key: number; reply: DeedReply; undone?: boolean } & Pick<DeedRead, "already" | "missed" | "left">;
const NOTHING_YET: DeedReply = { done: null, asks: [], problems: [] };
/** O que foi pedido: a conversa, o que a pessoa escreveu agora e de que tela */
type Asked = { talk: GuideTalk; said: string; from: Answered["from"] };

/** Assistente: a pessoa pede uma mudança e ele faz, com Desfazer; ou conta o que faz, confere a sugestão e coloca na loja; ou tira uma dúvida */
export function StoreGuide({ storeId, trade, place, publicHref, ai, support, review, ready, orders = [], craft = null }: { storeId: string; trade: ChargeTrade; place: StepsContext; publicHref: string | null; /** a leitura por IA está ligada */ ai: boolean; /** por onde falar com o suporte */ support: string; /** o que está atrapalhando a loja hoje */ review?: StoreReview | null; /** o que ele já deixou pronto para um toque */ ready?: { deeds: Deed[]; rows: ReadyRow[] }; /** pedidos de exemplo com os itens da loja */ orders?: readonly StoryExample[]; /** o que muda para a profissão da loja */ craft?: CraftScreen | null }) {
  const { s, change } = useGuide(storeId, place.discreet);
  const note = place.discreet ? PRIVATE_NOTE : undefined;
  /** o que está sendo pedido agora, ou o último que não deu certo */
  const [asked, setAsked] = useState<Asked | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const [changing, setChanging] = useState(false);
  const [errors, setErrors] = useState<ItemErrors>({});
  const [wrong, setWrong] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [ordered, setOrdered] = useState<Ordered | null>(null);
  /** já fez alguma coisa nesta visita: no lugar da lista de pontos da loja, um próximo passo só */
  const [acted, setActed] = useState(false);
  /** como voltar cada ordem feita nesta aba, a mais nova no fim: é o que "desfaz" usa. Recarregar a página não perde */
  const undos = useRef<Deed[][]>([]);
  useEffect(() => {
    undos.current = readUndos(storeId);
  }, [storeId]);
  const keepUndos = (list: Deed[][]) => {
    undos.current = list;
    writeUndos(storeId, list);
  };
  /** muda quando um "desfaz" voltou o que o cartão "Já deixei pronto" fez: ele começa de novo */
  const [readyKey, setReadyKey] = useState(0);
  const readyUndo = useRef<Deed[] | null>(null);
  /** a ordem está sendo gravada: não dá mais para cancelar */
  const doing = useRef(false);
  const run = useRef<AbortController | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  /** a próxima tela começa do alto, com o foco no título */
  const arrive = useRef(false);
  // saiu da tela no meio: para o pedido no servidor também
  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (!arrive.current) return;
    arrive.current = false;
    window.scrollTo({ top: 0 });
    top.current?.focus({ preventScroll: true });
  }, [s.stage, round]);
  // no começo a espera toma o lugar da caixa e a página encurta: sobe para o título não ficar cortado
  useEffect(() => {
    if (waiting && s.stage === "tell") window.scrollTo({ top: 0 });
  }, [waiting, s.stage]);
  /** o botão tocado para enviar, quando ele continua na tela */
  const sentBy = useRef<Element | null>(null);
  const waited = useRef(false);
  // a espera toma o lugar do botão; cancelou ou não deu certo, o foco volta para onde a pessoa estava
  useEffect(() => {
    const find = (what: string) => document.querySelector<HTMLElement>(`[data-guide-${what}]`);
    if (waiting) {
      waited.current = true;
      focusFirst([find("wait")]);
    } else if (waited.current) {
      waited.current = false;
      // chegou resposta: o foco já foi para o título da tela nova
      if (document.activeElement && (document.activeElement === top.current || document.activeElement.closest("[data-guide-card]"))) return;
      focusFirst([sentBy.current instanceof HTMLButtonElement ? sentBy.current : null, find("send"), top.current]);
    }
  }, [waiting]);

  const clear = () => {
    setProblem(null);
    setErrors({});
    setWrong(null);
  };
  function cancel() {
    if (doing.current) return;
    run.current?.abort();
    run.current = null;
    setWaiting(false);
  }

  async function send(ask: Asked) {
    const { talk, said, from } = ask;
    if (doing.current) return;
    cancel();
    clear();
    setAsked(ask);
    if (navigator.onLine === false) return setProblem({ text: OFFLINE, again: true });
    sentBy.current = document.activeElement;
    const ctl = new AbortController();
    run.current = ctl;
    setWaiting(true);
    const r = await requestGuide(talk, ctl.signal).catch(() => ({ error: FAIL }));
    // cancelado, ou outro pedido passou na frente
    if (run.current !== ctl) return;
    if (!("error" in r) && isDeeds(r)) return order(r.orders, from);
    run.current = null;
    setWaiting(false);
    if ("error" in r) return r.error ? setProblem({ text: r.error, again: true }) : undefined;
    if ("nothing" in r) return setProblem({ text: r.message, again: false });
    arrive.current = true;
    setOrdered(null);
    change((now) => (isAnswer(r) ? takeAnswer(now, said, r, from) : takePlan(now, talk, r)));
    setRound((n) => n + 1);
  }

  /** Faz na hora o que a pessoa mandou. Aqui, e nunca num efeito: um efeito poderia rodar duas vezes */
  async function order({ deeds, asks, already, missed, left }: DeedRead, from: Answered["from"]) {
    doing.current = true;
    const did = deeds.length ? await runAction(() => doDeeds(deeds)) : NOTHING_YET;
    doing.current = false;
    run.current = null;
    setWaiting(false);
    // não gravou, e o aviso já apareceu: o texto fica na caixa para tentar de novo
    if (!did) return;
    window.scrollTo({ top: 0 });
    setRound((n) => n + 1);
    setOrdered({ key: Date.now(), reply: { ...did, asks: [...did.asks, ...asks] }, already, missed, left });
    if (did.done) acts(did.done.undo);
    change(told(from));
  }
  /** O que foi escrito já foi atendido: a caixa fica vazia, na tela de onde veio */
  const told = (from: Answered["from"]) => (now: GuideState): Partial<GuideState> => (from === "plan" && now.plan ? { stage: "plan", change: "", answer: null, more: "" } : { stage: "tell", story: "", answer: null, more: "" });
  /** Mudou alguma coisa na loja, e é assim que volta */
  function acts(undo: Deed[]) {
    if (undo.length) keepUndos([...undos.current, undo]);
    setActed(true);
  }
  const unacts = (undo: Deed[]) => {
    keepUndos(dropUndo(undos.current, undo));
  };
  /** A loja já tem o item e ela escreveu outro preço: muda ali mesmo, com Desfazer, e a sugestão continua como estava */
  async function changeKnown(item: GuideItem) {
    const deeds = item.change?.deeds;
    if (!deeds || doing.current || waiting || saving) return;
    clear();
    doing.current = true;
    setChanging(true);
    const did = await runAction(() => doDeeds(deeds));
    doing.current = false;
    setChanging(false);
    if (!did) return;
    window.scrollTo({ top: 0 });
    setOrdered({ key: Date.now(), reply: did, already: [], missed: false });
    if (!did.done) return;
    acts(did.done.undo);
    change((now) => (now.plan ? { plan: { ...now.plan, items: now.plan.items.map((i) => (i.id === item.id ? { ...i, change: null } : i)) } } : {}));
  }

  /** "desfaz": volta a última ordem desta visita. Não sai do aparelho para a leitura: é o mesmo caminho do botão */
  async function undoLast(said: string, from: Answered["from"]) {
    if (doing.current) return;
    cancel();
    clear();
    setAsked(null);
    const last = undos.current.at(-1);
    if (last && navigator.onLine === false) return setProblem({ text: OFFLINE, again: false });
    let did: DeedReply | null = { ...NOTHING_YET, problems: [NO_UNDO] };
    if (last) {
      doing.current = true;
      setWaiting(true);
      did = await runAction(() => undoDeeds(last));
      doing.current = false;
      setWaiting(false);
      if (!did) return;
      if (undoSpent(did)) unacts(last);
      if (last === readyUndo.current) setReadyKey((n) => n + 1);
    }
    window.scrollTo({ top: 0 });
    setRound((n) => n + 1);
    setOrdered({ key: Date.now(), reply: did, undone: true, already: did.done && undoesAll(said) && undos.current.length ? [MORE_UNDO] : [], missed: false });
    change(told(from));
  }

  function tell() {
    if (isUndo(s.story)) return void undoLast(s.story, "tell");
    const short = storyError(s.story);
    if (short) return setProblem({ text: short, again: false });
    const story = tidyStory(s.story);
    void send({ talk: { story, turns: [] }, said: story, from: "tell" });
  }
  /** Da sugestão: as respostas e o pedido de mudança. Se for uma dúvida, a resposta abre por cima e a sugestão fica guardada */
  const askPlan = () => void (isUndo(s.change) ? undoLast(s.change, "plan") : send({ talk: nextTalk(s), said: tidyStory(s.change) || (s.talk?.story ?? ""), from: "plan" }));
  /** Tocou na resposta que faltava: a sugestão já muda, sem outro botão */
  const answerAll = (replies: GuideState["replies"]) => void send({ talk: nextTalk({ ...s, replies }), said: s.talk?.story ?? "", from: "plan" });
  /** A pergunta da profissão responde num toque. O que já estava escrito em "Mudar alguma coisa" espera a vez dele */
  const answerTap = (id: string, text: string) => void send({ talk: nextTalk({ ...s, change: "", replies: { [id]: { text, own: false } } }), said: s.talk?.story ?? "", from: "plan" });
  /** Um toque pronto já vai: não há o que completar */
  function tapStory(story: string) {
    setProblem(null);
    change(() => ({ story }));
    void send({ talk: { story, turns: [] }, said: story, from: "tell" });
  }
  /** Da tela da resposta, sem voltar */
  function askMore() {
    const changes = moreChanges(s);
    if (isUndo(s.more)) return void undoLast(s.more, changes ? "plan" : "tell");
    const short = changes ? null : storyError(s.more);
    if (short) return setProblem({ text: short, again: false });
    void send({ talk: moreTalk(s), said: tidyStory(s.more), from: changes ? "plan" : "tell" });
  }
  const retry = () => asked && void send(asked);
  const go = (stage: "tell" | "plan" | "topics") => {
    clear();
    setOrdered(null);
    arrive.current = true;
    change(() => ({ stage, answer: null, more: "" }));
  };
  const again = () => {
    clear();
    setOrdered(null);
    arrive.current = true;
    change(() => START);
  };

  /** Leva a pessoa ao campo que falta, já com o erro escrito */
  function show(found: ItemErrors, first: string | null, message: string) {
    setErrors(found);
    setWrong(message);
    // depois que o erro entrou na tela: a página já tem a altura certa para rolar até o campo
    if (!first) return;
    window.setTimeout(() => {
      const field = document.getElementById(first);
      // no meio da tela: rolando só até aparecer, a barra do pé cobria o erro escrito embaixo do campo
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
    }, 60);
  }
  async function save() {
    if (saving || waiting) return;
    // respondeu e não usou: a resposta entra primeiro, e ela confere antes de colocar
    if (unsent(s)) return askPlan();
    clear();
    const got = collectPicks(s);
    if (!got.ok) {
      const n = Object.keys(got.errors).length;
      return show(got.errors, got.first, n === 1 ? "Falta completar 1 item." : `Falta completar ${n} itens.`);
    }
    // a chave fica abaixo dos itens: leva até ela em vez de marcar erro no item, que está certo
    if (needsService(s, place.service)) return show({}, SERVICE_ID, "Para cobrar por hora ou diária, ligue o atendimento de serviço.");
    setSaving(true);
    try {
      const r = await addGuideItems({ picks: got.picks, asService: s.asService ? (s.plan?.asService ?? null) : null });
      if (r.ok) {
        arrive.current = true;
        setOrdered(null);
        change(() => ({ stage: "done", saved: { added: r.added, skipped: r.skipped, at: Date.now() } }));
      } else {
        const found = errorsById(got.ids, r.errors);
        show(found, firstWrong(pickedItems(s), found), r.message);
      }
    } catch (e) {
      reportActionFailure(e);
    }
    setSaving(false);
  }

  /** Curso e agenda só abrem depois disso. A página volta com o serviço ligado e o botão certo aparece no lugar */
  async function turnOn() {
    const kind = s.plan?.asService;
    if (!kind || saving || waiting) return;
    clear();
    setSaving(true);
    try {
      const r = await turnOnGuideService(kind);
      if (r.ok) toast.success("Atendimento de serviço ligado.");
      else setProblem({ text: r.message, again: false });
    } catch (e) {
      reportActionFailure(e);
    }
    setSaving(false);
  }

  // o Voltar do celular: esperando → a tela de antes → a sugestão, se a dúvida veio dela → o começo → sai
  const inPlan = s.stage === "plan" && s.plan !== null;
  useStepBack({
    step: stepOf(s) + (waiting ? 1 : 0),
    busy: saving,
    onBack: () => (waiting ? cancel() : s.stage === "done" ? again() : go(backFrom(s))),
  });

  const kept = s.plan !== null;
  const card = ordered && <DeedCard key={ordered.key} reply={ordered.reply} already={ordered.already} missed={ordered.missed} left={ordered.left} undone={ordered.undone} focus onDone={acts} onUndone={unacts} onDrop={(name) => change((now) => dropItem(now, name))} />;
  const next = acted ? nextOf(review, publicHref) : null;

  if (s.stage === "done" && s.saved && s.plan) return <DoneView saved={s.saved} plan={s.plan} place={place} publicHref={publicHref} top={top} onAgain={again} noWorks={review?.findings.some((f) => f.id === "trabalhos")} counted={pickedItems(s).some((i) => entersCounted(i, (s.asService && s.plan?.asService) || trade))} />;
  if (s.stage === "answer" && s.answer)
    return (
      <AnswerView
        // assunto aberto na resposta de antes não fica aberto na nova
        key={round}
        answered={s.answer}
        more={s.more}
        changes={moreChanges(s)}
        plan={kept}
        support={support}
        area={areaOf(trade)}
        note={note}
        waiting={waiting}
        problem={problem}
        top={top}
        doors={{ "monta-cada-um": review?.findings.find((f) => f.id === "combo-uma-vez") }}
        onMore={(more) => {
          setProblem(null);
          change(() => ({ more }));
        }}
        onSend={askMore}
        onBack={() => go(backFrom(s))}
        onPlan={() => go("plan")}
        onCancel={cancel}
        onRetry={retry}
      />
    );
  if (s.stage === "topics")
    return (
      <AllTopics
        topics={topicsOf(trade, place)}
        top={top}
        onBack={() => go("tell")}
        onAsk={(story) => {
          go("tell");
          change(() => ({ story }));
        }}
      />
    );
  if (inPlan && s.plan) {
    const some = s.plan.items.some((i) => !i.exists);
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
        {card}
        <PlanView
          s={s}
          plan={s.plan}
          trade={trade}
          place={place}
          errors={errors}
          round={round}
          busy={waiting || saving || changing}
          top={top}
          onState={change}
          onTouch={(item, key) => {
            setWrong(null);
            setErrors((all) => {
              if (!all[item]?.[key]) return all;
              return { ...all, [item]: Object.fromEntries(Object.entries(all[item]).filter(([k]) => k !== key)) };
            });
          }}
          onService={(asService) => {
            setWrong(null);
            change(() => ({ asService }));
          }}
          onTurnOn={() => void turnOn()}
          onAsk={askPlan}
          onAnswered={answerAll}
          onChange={(item) => void changeKnown(item)}
          onTap={answerTap}
          craft={craft}
          onBack={() => go("tell")}
          // a lista de um toque sai sempre igual: montar de novo não muda nada
          onRebuild={ai && !craft?.taps.some((t) => t.text === s.talk?.story) ? () => s.talk && void send({ talk: s.talk, said: s.talk.story, from: "plan" }) : undefined}
        />
        {(some || waiting || problem) && <SaveBar count={countOn(s)} some={some} unsent={unsent(s)} waiting={waiting} saving={saving} problem={problem} wrong={wrong} onSave={() => void save()} onCancel={cancel} onRetry={retry} onClose={() => setProblem(null)} />}
      </div>
    );
  }
  return (
    <TellView
      story={s.story}
      // três histórias e duas dúvidas cabem em duas ou três linhas no celular
      examples={[...storyExamples(trade, place).slice(0, orders.length ? 2 : 3), ...askExamples(trade, place).slice(0, orders.length ? 1 : 2)]}
      orders={orders}
      cards={card}
      after={
          <ReadyCard
            key={readyKey}
            storeId={storeId}
            deeds={ready?.deeds ?? []}
            rows={ready?.rows ?? []}
            quietly={ordered !== null}
            next={next && <NextStep next={next} />}
            onDone={(undo) => {
              readyUndo.current = undo;
              acts(undo);
            }}
            onUndone={unacts}
          />
      }
      craft={craft}
      note={note}
      onTap={tapStory}
      kept={kept}
      seen={kept && s.talk?.story === tidyStory(s.story)}
      waiting={waiting}
      problem={problem}
      top={top}
      review={review && !acted && <StoreReviewCard review={review} />}
      topics={<CommonTopics topics={commonTopics(trade, place, craft?.noResults)} onAll={() => go("topics")} />}
      onStory={(story) => {
        setProblem(null);
        change(() => ({ story }));
      }}
      onSend={tell}
      onSee={() => go("plan")}
      onCancel={cancel}
      onRetry={retry}
    />
  );
}
