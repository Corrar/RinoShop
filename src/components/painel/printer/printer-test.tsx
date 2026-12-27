"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, FileQuestion, FileX, Loader2, Minimize2, Printer, Scissors, StickyNote, Type } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { Action, Actions, Window, dark, line } from "@/components/painel/addons/window";
import { toast } from "@/components/ui/toast";
import { paperDots, type PrinterConfig } from "@/lib/printer/config";
import { SYMPTOMS, nextFix, type Setup, type Symptom } from "@/lib/printer/fix";
import { fullName, testMessage, type PrinterModel } from "@/lib/printer/models";
import { cn, whatsappLink } from "@/lib/utils";
import { PrinterError, printerChecked, sendToPrinter, setPrinterBaud, usePrinter } from "./device";
import { drawTest, testBytes } from "./render";
import { holdAuto } from "./state";

const ICON = { symbols: <Type />, cut: <Scissors />, small: <Minimize2 />, blank: <StickyNote />, nothing: <FileX />, other: <FileQuestion /> };
const OTHER = { key: "other", label: "Outro problema" } as const;

type Step = { k: "printing" | "ask" | "done" } | { k: "tip"; say: string } | { k: "stuck"; problem: string } | { k: "error"; text: string; /** ela avisou, e nada saiu */ blocked: boolean; /** parou no meio */ partial: boolean };

/**
 * "Como saiu?": imprime um teste pequeno e, pela resposta da loja, muda uma coisa de cada vez e imprime de novo.
 * O navegador não diz qual é a impressora nem o papel dela: quem vê o resultado é a pessoa.
 * O ajuste em teste só passa a valer para os pedidos no "Saiu certo". Impressora já conferida segue imprimindo como
 * antes durante o teste; a que ainda não foi, espera.
 */
export function PrinterTest({ slug, model, phone, config, onConfig, onSample, auto, onAuto, onClose }: { slug: string; model: PrinterModel | null; phone: string; config: PrinterConfig; onConfig: (c: PrinterConfig) => void; onSample: () => Promise<void>; auto: boolean; onAuto: () => Promise<boolean>; onClose: () => void }) {
  const printer = usePrinter();
  const [tried, setTried] = useState<Setup[]>(() => [{ config, baud: printer.baud }]);
  const [step, setStep] = useState<Step>({ k: "printing" });
  /** o que mudou desde o papel anterior */
  const [say, setSay] = useState<string | null>(null);
  /** já recebeu a orientação para estas respostas: se continua igual, então é o comando */
  const [checked, setChecked] = useState<Symptom[]>([]);
  /** o último papel saiu com "Imprimir mesmo assim" */
  const forced = useRef(false);
  const [busy, setBusy] = useState(false);
  const now = tried[tried.length - 1];

  const lang = tried[0].config.lang;
  const print = useCallback(
    async (setup: Setup, force = false) => {
      setStep({ k: "printing" });
      forced.current = force;
      try {
        // com o comando trocado não se pergunta nada: a pergunta errada também sai como letra no papel
        await sendToPrinter(await testBytes(setup.config), { probe: setup.config.lang === lang, baud: setup.baud, force });
        setStep({ k: "ask" });
      } catch (e) {
        const known = e instanceof PrinterError ? e : null;
        setStep({ k: "error", text: e instanceof Error ? e.message : "Não deu para imprimir.", blocked: known?.blocked ?? false, partial: known?.partial ?? false });
      }
    },
    [lang],
  );

  // abre já imprimindo, uma vez só (o React do desenvolvimento monta duas)
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void print(tried[0]);
  }, [print, tried]);

  const unsure = !printer.ok;
  useEffect(() => (unsure ? holdAuto(slug) : undefined), [unsure, slug]);

  const answer = (symptom: Symptom | "other", label: string) => {
    printerChecked(false);
    const fix = symptom === "other" ? null : nextFix(symptom, tried, printer.cable, checked);
    if (fix?.setup) {
      setTried([...tried, fix.setup]);
      setSay(fix.say);
      return void print(fix.setup);
    }
    if (fix && symptom !== "other") {
      setChecked([...checked, symptom]);
      return setStep({ k: "tip", say: fix.say });
    }
    setStep({ k: "stuck", problem: label });
  };
  const right = async () => {
    setBusy(true);
    if (tried.length > 1) onConfig(now.config);
    if (now.baud !== printer.baud) await setPrinterBaud(now.baud);
    printerChecked(true, forced.current);
    setBusy(false);
    setStep({ k: "done" });
  };
  const restart = () => {
    setTried([tried[0]]);
    setSay(null);
    setChecked([]);
    void print(tried[0]);
  };
  const sample = async () => {
    setBusy(true);
    try {
      await onSample();
      toast.success("Pedido de exemplo enviado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não deu para imprimir.");
    } finally {
      setBusy(false);
    }
  };
  const turnOn = async () => {
    setBusy(true);
    const on = await onAuto();
    setBusy(false);
    if (!on) return;
    toast.success("Impressão automática ligada.");
    onClose();
  };
  const help = step.k === "stuck" ? whatsappLink(phone, testMessage(model, step.problem, tried)) : null;
  const title = { printing: "Imprimindo o teste", ask: "Como saiu?", tip: "Confira o papel", stuck: "Ainda não acertamos", error: step.k === "error" && step.partial ? "O teste parou no meio" : "O teste não saiu", done: "Impressora pronta" }[step.k];

  return (
    <Window title={title} note={step.k === "ask" ? "Olhe o papel. Tem de aparecer uma barra preta de cada lado." : model ? fullName(model) : undefined} onClose={onClose} busy={busy}>
      <div aria-live="polite" className="contents">
        {say && (step.k === "printing" || step.k === "ask") && <p className="rounded-[18px] bg-mint-soft p-4 text-[14px] font-medium leading-snug text-mint">{say} {step.k === "ask" ? "E agora, saiu certo?" : "Imprimindo de novo."}</p>}
        {step.k === "printing" && (
          <p className="flex items-center justify-center gap-2 py-6 text-[15px] text-fg-2">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Enviando para a impressora…
          </p>
        )}
        {step.k === "ask" && !say && <p className="sr-only">Teste enviado. Como saiu? Olhe o papel e escolha uma opção.</p>}
        {step.k === "tip" && <p className="rounded-[18px] bg-card p-4 text-[15px] leading-snug text-ink">{step.say}</p>}
        {step.k === "error" && <p className="rounded-[18px] bg-card p-4 text-[15px] leading-snug text-ink">{step.text}</p>}
        {step.k === "stuck" && (
          <p className="rounded-[18px] bg-card p-4 text-[14.5px] leading-snug text-fg-2">
            {help ? "Já tentamos o que dá para ajustar daqui. Mande para o dev: a mensagem já vai com o modelo e o que foi testado." : "Já tentamos o que dá para ajustar daqui. Confira na etiqueta embaixo dela se é impressora de cupom ou de etiqueta térmica."}
          </p>
        )}
        {step.k === "done" && (
          <p className="flex items-center gap-3 rounded-[18px] bg-mint-soft p-4 text-[14.5px] font-medium leading-snug text-mint">
            <Check className="size-5 shrink-0" strokeWidth={2.6} aria-hidden /> Os pedidos vão sair com este ajuste.
          </p>
        )}
      </div>
      {step.k === "ask" && (
        <>
          <Expected config={now.config} />
          <button type="button" onClick={() => void right()} disabled={busy} className={dark}>
            <Check /> Saiu certo
          </button>
          <h3 className="px-1 text-[15px] font-semibold text-ink">Não saiu certo? O que você vê?</h3>
          <Actions>
            {[...SYMPTOMS, OTHER].map((s) => (
              <Action key={s.key} icon={ICON[s.key]} label={s.label} onClick={() => answer(s.key, s.label)} />
            ))}
          </Actions>
        </>
      )}
      {step.k === "tip" && (
        <button type="button" onClick={() => void print(now)} className={dark}>
          <Printer /> Imprimir de novo
        </button>
      )}
      {step.k === "error" && (
        <div className="grid gap-2.5">
          <button type="button" onClick={() => void print(now)} className={dark}>
            Tentar de novo
          </button>
          {step.partial && (
            <button type="button" onClick={() => setStep({ k: "ask" })} className={line}>
              Ver como saiu
            </button>
          )}
          {step.blocked && (
            <button type="button" onClick={() => void print(now, true)} className={line}>
              Imprimir mesmo assim
            </button>
          )}
        </div>
      )}
      {step.k === "stuck" && (
        <div className="grid gap-2.5">
          {help && (
            <a href={help} target="_blank" rel="noopener noreferrer" className={dark}>
              <WhatsAppIcon /> Falar com o dev
            </a>
          )}
          <button type="button" onClick={restart} className={cn(help ? line : dark)}>
            Fazer o teste de novo
          </button>
        </div>
      )}
      {step.k === "done" && (
        <div className="grid gap-2.5">
          {auto ? (
            <button type="button" onClick={onClose} className={dark}>
              Concluir
            </button>
          ) : (
            <button type="button" onClick={() => void turnOn()} disabled={busy} className={dark}>
              Ligar impressão automática
            </button>
          )}
          <button type="button" onClick={() => void sample()} disabled={busy} className={line}>
            Imprimir pedido de exemplo
          </button>
        </div>
      )}
    </Window>
  );
}

/** Como o teste tem de sair, para comparar com o papel */
function Expected({ config }: { config: PrinterConfig }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void drawTest(ref.current, config).catch(() => {});
  }, [config]);
  const p = paperDots(config);
  const side = `${(p.left / (config.width * p.mm)) * 100}%`;
  return (
    <figure className="grid justify-items-center gap-2 rounded-[18px] bg-sunken p-4">
      <div className="w-full max-w-[260px] rounded-[3px] bg-white shadow-[0_2px_10px_rgb(0_0_0/.14)]" style={{ padding: `10px ${side}` }}>
        <canvas ref={ref} role="img" aria-label="Teste certo: uma barra preta de cada lado e, no meio, Teste Vitraa e uma linha com acentos" className="block h-auto w-full" />
      </div>
      <figcaption className="text-center text-[12.5px] text-fg-2">Deve sair assim, com um pouco de branco dos dois lados</figcaption>
    </figure>
  );
}
