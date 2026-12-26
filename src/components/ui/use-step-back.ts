"use client";

import { useEffect, useRef } from "react";
import { holdSteps, listenSteps, newStepHold } from "@/lib/step-history";

/** Formulário com uma pergunta por tela: o Voltar do celular faz o mesmo que a seta do topo (ver lib/step-history) */
export function useStepBack(now: { step: number; busy: boolean; onBack: () => void }) {
  const hold = useRef(newStepHold());
  useEffect(() => holdSteps(hold.current, now));
  useEffect(() => listenSteps(hold.current), []);
}
