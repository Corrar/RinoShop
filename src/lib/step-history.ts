import { popOutcome, pushSheetEntry, stepsEntryDepth } from "@/lib/sheet-history";

type Steps = { step: number; busy: boolean; onBack: () => void };

/** `depth`: a entrada que segura o Voltar (0 = nenhuma, null = ainda não olhou). `coming`: indo de novo para ela. `now`: a etapa na tela */
export type StepHold = { depth: number | null; coming: boolean; now: Steps | null };

export const newStepHold = (): StepHold => ({ depth: null, coming: false, now: null });

/**
 * Formulário com uma pergunta por tela: o Voltar do celular volta uma tela, como a seta do topo, e só
 * sai na primeira. É UMA entrada no histórico para todas as telas, e não uma por tela: com dez, quem
 * concluísse o cadastro e voltasse do painel passaria por dez paradas que só levam de novo ao painel.
 * Chamar a cada mudança (a entrada não é criada duas vezes); quem ouve o Voltar é o `listenSteps`, uma vez só.
 */
export function holdSteps(hold: StepHold, now: Steps, win: Window = window) {
  hold.now = now;
  // recarregou no meio: a entrada da vez passada continua ali, marcada, e serve para esta (a de uma folha aberta, não)
  hold.depth ??= stepsEntryDepth(win.history.state);
  if (now.step > 0 && !hold.depth) hold.depth = pushSheetEntry(win.history, { steps: true });
}

/**
 * Ouve o Voltar enquanto o formulário está na tela. Trocar de ouvinte a cada mudança perdia o Voltar: o Next ouve
 * antes, o React redesenha no meio do mesmo aviso, e o ouvinte trocado ali já não é chamado. Devolve como parar.
 */
export function listenSteps(hold: StepHold, win: Window = window): () => void {
  const page = win.location.pathname;
  const onPop = () => {
    if (hold.coming) {
      hold.coming = false;
      return;
    }
    if (!hold.now) return;
    const { step, busy, onBack } = hold.now;
    const samePage = win.location.pathname === page;
    const outcome = popOutcome(hold.depth ?? 0, win.history.state, { busy: busy || step > 1, samePage });
    if (outcome === "stay") {
      // o Avançar do navegador caiu de novo na entrada das etapas: ela volta a contar (a de uma janela, não)
      if (!hold.depth && samePage) hold.depth = stepsEntryDepth(win.history.state);
      return;
    }
    if (outcome === "hold") {
      // volta para a mesma entrada, sem criar outra: a que nasce sem toque o Chrome pula no próximo Voltar
      hold.coming = true;
      win.history.forward();
      if (!busy) onBack();
      return;
    }
    hold.depth = 0;
    if (!samePage) return;
    if (step > 0) onBack();
    // já estava na primeira tela (chegou pela seta, ou recarregou): sai de uma vez
    else win.history.back();
  };
  win.addEventListener("popstate", onPop);
  return () => win.removeEventListener("popstate", onPop);
}
