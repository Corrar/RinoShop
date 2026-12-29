"use client";

import { useEffect, useRef, useState } from "react";
import { addGuideItems, turnOnGuideService } from "@/app/painel/assistente/actions";
import { toast } from "@/components/ui/toast";
import { useStepBack } from "@/components/ui/use-step-back";
import type { ChargeTrade } from "@/lib/charge-mode";
import { reportActionFailure } from "@/lib/safe-action";
import { requestGuide } from "@/lib/store-guide/client";
import type { StepsContext } from "@/lib/store-guide/steps";
import type { GuideTalk } from "@/lib/store-guide/types";
import { DoneView } from "./done";
import { storyExamples } from "./guide-examples";
import { START, collectPicks, countOn, errorsById, firstWrong, needsService, nextTalk, pickedItems, storyError, takePlan, tidyStory, type ItemErrors } from "./guide-state";
import type { Problem } from "./parts";
import { PlanView, SERVICE_ID } from "./plan";
import { SaveBar } from "./save-bar";
import { TellView } from "./tell";
import { useGuide } from "./use-guide";

const OFFLINE = "Sem internet. Confira sua conexão e tente de novo.";
const FAIL = "Não consegui montar a sugestão agora. Tente de novo.";

/** Assistente: a pessoa conta o que faz, confere a sugestão e coloca na loja. Nada é gravado antes do botão */
export function StoreGuide({ storeId, trade, place, publicHref, ai }: { storeId: string; trade: ChargeTrade; place: StepsContext; publicHref: string | null; /** a leitura por IA está ligada */ ai: boolean }) {
  const { s, change } = useGuide(storeId);
  /** o que está sendo pedido agora, ou o último que não deu certo */
  const [asked, setAsked] = useState<GuideTalk | null>(null);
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

  async function send(talk: GuideTalk) {
    cancel();
    clear();
    setAsked(talk);
    if (navigator.onLine === false) return setProblem({ text: OFFLINE, again: true });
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
    change((now) => takePlan(now, talk, r));
    setRound((n) => n + 1);
  }

  function tell() {
    const short = storyError(s.story);
    if (short) return setProblem({ text: short, again: false });
    void send({ story: tidyStory(s.story), turns: [] });
  }
  const go = (stage: "tell" | "plan") => {
    clear();
    arrive.current = true;
    change(() => ({ stage }));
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

  // o Voltar do celular: refazendo → a sugestão de antes → o começo → sai
  const inPlan = s.stage === "plan" && s.plan !== null;
  useStepBack({
    step: (s.stage === "tell" ? 0 : 1) + (waiting ? 1 : 0),
    busy: saving,
    onBack: () => (waiting ? cancel() : s.stage === "done" ? again() : go("tell")),
  });

  if (s.stage === "done" && s.saved && s.plan) return <DoneView saved={s.saved} plan={s.plan} place={place} publicHref={publicHref} top={top} onAgain={again} />;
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
          onAsk={() => void send(nextTalk(s))}
          onBack={() => go("tell")}
          onRebuild={ai ? () => s.talk && void send(s.talk) : undefined}
        />
        {(some || waiting || problem) && <SaveBar count={countOn(s)} some={some} waiting={waiting} saving={saving} problem={problem} wrong={wrong} onSave={() => void save()} onCancel={cancel} onRetry={() => asked && void send(asked)} onClose={() => setProblem(null)} />}
      </div>
    );
  }
  return (
    <TellView
      story={s.story}
      examples={storyExamples(trade, place.vehicles)}
      seen={s.plan !== null && s.talk?.story === tidyStory(s.story)}
      waiting={waiting}
      problem={problem}
      onStory={(story) => {
        setProblem(null);
        change(() => ({ story }));
      }}
      onSend={tell}
      onSee={() => go("plan")}
      onCancel={cancel}
      onRetry={() => asked && void send(asked)}
    />
  );
}
