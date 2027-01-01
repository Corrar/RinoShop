"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { cn } from "@/lib/utils";
import { Window, dark, line } from "../addons/window";

export type Stage = "opening" | "reading" | "checking";
type Step = { key: Stage | "ready"; text: string };
const STEPS: Step[] = [
  { key: "reading", text: "Lendo" },
  { key: "checking", text: "Separando adicionais e conferindo preços" },
  { key: "ready", text: "Pronto" },
];
/** Pelo link, abrir a página vem antes */
const LINK_STEPS: Step[] = [
  { key: "opening", text: "Abrindo a página" },
  { key: "reading", text: "Lendo os itens" },
  { key: "checking", text: "Conferindo" },
];

/** Andamento de verdade: muda quando cada pedido ao servidor começa */
export function Progress({ stage, link = false, onCancel }: { stage: Stage; link?: boolean; onCancel: () => void }) {
  useScreenOn();
  // o Voltar do celular cancelava a leitura sem avisar
  const [leaving, setLeaving] = useState(false);
  useBackToClose(!leaving, () => setLeaving(true));
  const steps = link ? LINK_STEPS : STEPS;
  const now = steps.findIndex((s) => s.key === stage);
  return (
    <div className="max-w-xl rounded-[24px] bg-card px-5 py-8 shadow-float">
      <ol className="grid gap-5" aria-label="Andamento">
        {steps.map((s, i) => (
          <li key={s.key} aria-current={i === now ? "step" : undefined} className="flex items-center gap-3.5">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", i < now ? "bg-mint-soft text-mint-deep" : i === now ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2")}>
              {i < now ? <Check className="size-5" strokeWidth={2.6} /> : i === now ? <Loader2 className="size-5 animate-spin" /> : null}
            </span>
            <span className={cn("text-[17px] leading-tight", i === now ? "font-semibold text-ink" : i < now ? "text-fg-2" : "text-fg-3")}>{s.text}</span>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {steps[now].text}
      </p>
      <p className="mt-6 text-[13.5px] leading-snug text-fg-2">Pode levar uns dois minutos. Não feche esta tela.</p>
      <button type="button" onClick={onCancel} className="mt-3 inline-flex h-11 items-center rounded-full border-[1.5px] border-line-2 px-5 text-[14.5px] font-semibold text-ink transition-colors hover:border-ink">
        Cancelar
      </button>
      {leaving && (
        <Window title="Parar a leitura?" note="Ainda estou lendo. Se parar agora, vai precisar ler de novo." onClose={() => setLeaving(false)}>
          <div className="grid gap-2.5">
            <button type="button" onClick={() => setLeaving(false)} className={dark}>
              Continuar lendo
            </button>
            <button type="button" onClick={onCancel} className={line}>
              Parar
            </button>
          </div>
        </Window>
      )}
    </div>
  );
}

/** A tela do celular apaga em 30 s, e o aparelho corta o envio: fica acesa enquanto lê, se o navegador deixar */
function useScreenOn() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    navigator.wakeLock?.request("screen").then(
      (l) => (gone ? void l.release() : void (lock = l)),
      () => {},
    );
    return () => {
      gone = true;
      void lock?.release().catch(() => {});
    };
  }, []);
}
