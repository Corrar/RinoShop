import { popOutcome, pushSheetEntry, sheetEntryDepth } from "@/lib/sheet-history";

/** `depth`: a entrada que segura o Voltar (0 = nenhuma, null = ainda não olhou). `coming`: indo de novo para ela */
export type StepHold = { depth: number | null; coming: boolean };

/**
 * Formulário com uma pergunta por tela: o Voltar do celular volta uma tela, como a seta do topo, e só
 * sai na primeira. É UMA entrada no histórico para todas as telas, e não uma por tela: com dez, quem
 * concluísse o cadastro e voltasse do painel passaria por dez paradas que só levam de novo ao painel.
 * Devolve como parar de ouvir; chamar de novo a cada mudança (a entrada não é criada duas vezes).
 */
export function holdSteps(
  hold: StepHold,
  { step, busy, onBack }: { step: number; busy: boolean; onBack: () => void },
  win: Window = window,
): () => void {
  // recarregou no meio: a entrada da vez passada continua ali, marcada, e serve para esta
  hold.depth ??= sheetEntryDepth(win.history.state);
  if (step > 0 && !hold.depth) hold.depth = pushSheetEntry(win.history, { steps: true });
  const page = win.location.pathname;
  const onPop = () => {
    if (hold.coming) {
      hold.coming = false;
      return;
    }
    const samePage = win.location.pathname === page;
    const outcome = popOutcome(hold.depth ?? 0, win.history.state, { busy: busy || step > 1, samePage });
    if (outcome === "stay") return;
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
