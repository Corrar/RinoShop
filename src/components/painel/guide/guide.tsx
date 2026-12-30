"use client";

import { useEffect, useRef, useState } from "react";
import { addGuideItems, turnOnGuideService } from "@/app/painel/assistente/actions";
import { toast } from "@/components/ui/toast";
import { useStepBack } from "@/components/ui/use-step-back";
import type { ChargeTrade } from "@/lib/charge-mode";
import { reportActionFailure } from "@/lib/safe-action";
import { requestGuide } from "@/lib/store-guide/client";
import { entersCounted } from "@/lib/store-guide/pieces";
import type { StepsContext } from "@/lib/store-guide/steps";
import { isAnswer, type GuideTalk } from "@/lib/store-guide/types";
import type { StoreReview } from "@/lib/store-review/types";
import { AnswerView } from "./answer";
import { DoneView } from "./done";
import { focusFirst } from "./focus";
import { askExamples, storyExamples } from "./guide-examples";
import { START, backFrom, collectPicks, countOn, errorsById, firstWrong, moreChanges, moreTalk, needsService, nextTalk, pickedItems, stepOf, storyError, takeAnswer, takePlan, tidyStory, type Answered, type ItemErrors } from "./guide-state";
import { commonTopics, topicsOf } from "./guide-topics";
import type { Problem } from "./parts";
import { PlanView, SERVICE_ID } from "./plan";
import { StoreReviewCard } from "./review";
import { SaveBar } from "./save-bar";
import { TellView } from "./tell";
import { AllTopics, CommonTopics } from "./topics";
import { useGuide } from "./use-guide";

const OFFLINE = "Sem internet. Confira sua conexão e tente de novo.";
const FAIL = "Não consegui responder agora. Tente de novo.";
/** O que foi pedido: a conversa, o que a pessoa escreveu agora e de que tela */
type Asked = { talk: GuideTalk; said: string; from: Answered["from"] };

/** Assistente: a pessoa conta o que faz ou tira uma dúvida, confere a sugestão e coloca na loja. Nada é gravado antes do botão */
export function StoreGuide({ storeId, trade, place, publicHref, ai, support, review }: { storeId: string; trade: ChargeTrade; place: StepsContext; publicHref: string | null; /** a leitura por IA está ligada */ ai: boolean; /** por onde falar com o suporte */ support: string; /** o que está atrapalhando a loja hoje */ review?: StoreReview | null }) {
  const { s, change } = useGuide(storeId);
  /** o que está sendo pedido agora, ou o último que não deu certo */
  const [asked, setAsked] = useState<Asked | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ItemErrors>({});
  const [wrong, setWrong] = useState<string | null>(null);
  const [round, setRound] = useState(0);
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
      if (top.current && document.activeElement === top.current) return;
      focusFirst([sentBy.current instanceof HTMLButtonElement ? sentBy.current : null, find("send"), top.current]);
    }
  }, [waiting]);

  const clear = () => {
    setProblem(null);
    setErrors({});
    setWrong(null);
  };
  function cancel() {
    run.current?.abort();
    run.current = null;
    setWaiting(false);
  }

  async function send(ask: Asked) {
    const { talk, said, from } = ask;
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
    run.current = null;
    setWaiting(false);
    if ("error" in r) return r.error ? setProblem({ text: r.error, again: true }) : undefined;
    if ("nothing" in r) return setProblem({ text: r.message, again: false });
    arrive.current = true;
    change((now) => (isAnswer(r) ? takeAnswer(now, said, r, from) : takePlan(now, talk, r)));
    setRound((n) => n + 1);
  }

  function tell() {
    const short = storyError(s.story);
    if (short) return setProblem({ text: short, again: false });
    const story = tidyStory(s.story);
    void send({ talk: { story, turns: [] }, said: story, from: "tell" });
  }
  /** Da sugestão: as respostas e o pedido de mudança. Se for uma dúvida, a resposta abre por cima e a sugestão fica guardada */
  const askPlan = () => void send({ talk: nextTalk(s), said: tidyStory(s.change) || (s.talk?.story ?? ""), from: "plan" });
  /** Da tela da resposta, sem voltar */
  function askMore() {
    const changes = moreChanges(s);
    const short = changes ? null : storyError(s.more);
    if (short) return setProblem({ text: short, again: false });
    void send({ talk: moreTalk(s), said: tidyStory(s.more), from: changes ? "plan" : "tell" });
  }
  const retry = () => asked && void send(asked);
  const go = (stage: "tell" | "plan" | "topics") => {
    clear();
    arrive.current = true;
    change(() => ({ stage, answer: null, more: "" }));
  };
  const again = () => {
    clear();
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
        <PlanView
          s={s}
          plan={s.plan}
          trade={trade}
          place={place}
          errors={errors}
          round={round}
          busy={waiting || saving}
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
          onBack={() => go("tell")}
          onRebuild={ai ? () => s.talk && void send({ talk: s.talk, said: s.talk.story, from: "plan" }) : undefined}
        />
        {(some || waiting || problem) && <SaveBar count={countOn(s)} some={some} waiting={waiting} saving={saving} problem={problem} wrong={wrong} onSave={() => void save()} onCancel={cancel} onRetry={retry} onClose={() => setProblem(null)} />}
      </div>
    );
  }
  return (
    <TellView
      story={s.story}
      // três histórias e duas dúvidas cabem em duas ou três linhas no celular
      examples={[...storyExamples(trade, place.vehicles).slice(0, 3), ...askExamples(trade, place.vehicles)]}
      kept={kept}
      seen={kept && s.talk?.story === tidyStory(s.story)}
      waiting={waiting}
      problem={problem}
      top={top}
      review={review && <StoreReviewCard review={review} />}
      topics={<CommonTopics topics={commonTopics(trade, place)} onAll={() => go("topics")} />}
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
