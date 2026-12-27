"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppWindow, Check, Copy, Eye, Loader2, MessageCircleQuestion, Power, Printer, ReceiptText, RotateCcw, ShieldCheck, TriangleAlert, Zap } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { dark } from "@/components/painel/addons/window";
import { toast } from "@/components/ui/toast";
import type { PrinterConfig } from "@/lib/printer/config";
import { SYMPTOMS, nextFix, systemFix, type Setup, type Symptom } from "@/lib/printer/fix";
import { fullName, testMessage, type PrinterModel } from "@/lib/printer/models";
import { windowsShortcut } from "@/lib/printer/shortcut";
import { cn, whatsappLink } from "@/lib/utils";
import { PrinterError, printerChecked, printerNow, printerSilent, sendToPrinter, setPrinterBaud, usePrinter } from "./device";
import { GlassWindow, RowLink, Rows, Steps, glassButton } from "./glass-window";
import { testBytes, testSheets } from "./render";
import { OnStage, PaperOut, Stage, StepBar } from "./stage";
import { holdAuto } from "./state";
import { prepareOnWindows } from "./windows-client";
import { AddressBox, AppFix, WINDOWS_STEPS, needsFix } from "./windows-setup";
import { APP_ERRORS } from "@/lib/printer/windows-app";

const OTHER = { key: "other", label: "Outro problema" } as const;

type Step = { k: "printing" | "ask" | "silent" | "shortcut" | "done" } | { k: "tip"; say: string } | { k: "stuck"; problem: string } | { k: "error"; text: string; /** ela avisou, e nada saiu */ blocked: boolean; /** parou no meio */ partial: boolean; /** palavra de APP_ERRORS. acesso e recusado: o Windows quer a autorização da pessoa para usar a impressora */ code: string | null };

/**
 * "Como saiu?": imprime um teste pequeno e, pela resposta da loja, muda uma coisa de cada vez e imprime de novo.
 * O navegador não diz qual é a impressora nem o papel dela: quem vê o resultado é a pessoa.
 * O ajuste em teste só passa a valer para os pedidos no "Saiu certo". Impressora já conferida segue imprimindo como
 * antes durante o teste; a que ainda não foi, espera.
 */
export function PrinterTest({ slug, board, model, phone, config, onConfig, onSample, auto, onAuto, fresh, onClose }: { slug: string; /** onde o atalho do Windows abre */ board: string; model: PrinterModel | null; phone: string; config: PrinterConfig; onConfig: (c: PrinterConfig) => void; onSample: () => Promise<void>; auto: boolean; onAuto: () => Promise<boolean>; /** acabou de conectar: continua as etapas da janela anterior */ fresh: boolean; onClose: () => void }) {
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
  const system = printer.via === "system";

  const lang = tried[0].config.lang;
  const print = useCallback(
    async (setup: Setup, force = false) => {
      setStep({ k: "printing" });
      forced.current = force;
      try {
        // com o comando trocado não se pergunta nada: a pergunta errada também sai como letra no papel
        const job = await (printerNow().via === "system" ? testSheets : testBytes)(setup.config);
        await sendToPrinter(job, { probe: setup.config.lang === lang, baud: setup.baud, force });
        setStep({ k: "ask" });
      } catch (e) {
        const known = e instanceof PrinterError ? e : null;
        setStep({ k: "error", text: e instanceof Error ? e.message : "Não deu para imprimir.", blocked: known?.blocked ?? false, partial: known?.partial ?? false, code: known?.code ?? null });
      }
    },
    [lang],
  );

  /** O Windows abre a pergunta dele ("Deseja permitir…"): quem responde é a pessoa */
  const allow = async () => {
    setBusy(true);
    const error = await prepareOnWindows(printer.target ?? "");
    setBusy(false);
    if (error === null) return void print(now);
    setStep({ k: "error", text: APP_ERRORS[error] ?? APP_ERRORS.interno, blocked: false, partial: false, code: error });
  };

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
    const fix = symptom === "other" ? null : system ? systemFix(symptom, tried, checked) : nextFix(symptom, tried, printer.cable, checked);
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
    setStep({ k: system ? "silent" : "done" });
  };
  const silent = (yes: boolean) => {
    printerSilent(yes);
    setStep({ k: yes ? "done" : "shortcut" });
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
  const allowing = step.k === "error" && (step.code === "acesso" || step.code === "recusado");
  const fixing = step.k === "error" && needsFix(step.code);
  const help = step.k === "stuck" ? whatsappLink(phone, testMessage(model, step.problem, tried)) : null;
  const title = { printing: "Imprimindo o teste", ask: "Como saiu?", tip: "Confira o papel", stuck: "Ainda não acertamos", silent: "Abriu uma janela?", shortcut: "Falta criar o atalho", error: allowing ? "Falta uma autorização" : fixing ? (step.k === "error" && step.code === "permissao" ? "O navegador não deixou" : "O programa está fechado") : step.k === "error" && step.partial ? "O teste parou no meio" : "O teste não saiu", done: "Impressora pronta" }[step.k];

  const steps = printer.via === "windows" ? WINDOWS_STEPS : ["Conectar", "Testar"];
  const paper = step.k === "printing" || step.k === "ask" || step.k === "tip";
  const wide = cn(dark, "flex-1");
  const retry = step.k === "error" ? (step.code === "permissao" ? "Já liberei" : step.code === "fechado" ? "Já abri, tentar de novo" : "Tentar de novo") : "";
  const footer = {
    printing: null,
    ask: (
      <button type="button" onClick={() => void right()} disabled={busy} className={wide}>
        <Check /> Saiu certo
      </button>
    ),
    tip: (
      <button type="button" onClick={() => void print(now)} className={wide}>
        <Printer /> Imprimir de novo
      </button>
    ),
    error: allowing ? (
      <button type="button" onClick={() => void allow()} disabled={busy} className={wide}>
        {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {busy ? "Esperando o Windows…" : "Autorizar"}
      </button>
    ) : (
      <button type="button" onClick={() => void print(now)} disabled={busy} className={wide}>
        {retry}
      </button>
    ),
    stuck: help ? (
      <a href={help} target="_blank" rel="noopener noreferrer" className={wide}>
        <WhatsAppIcon /> Falar com o dev
      </a>
    ) : (
      <button type="button" onClick={restart} className={wide}>
        Fazer o teste de novo
      </button>
    ),
    silent: null,
    shortcut: null,
    done: auto ? (
      <button type="button" onClick={onClose} className={wide}>
        Concluir
      </button>
    ) : (
      <button type="button" onClick={() => void turnOn()} disabled={busy} className={wide}>
        <Zap /> Ligar impressão automática
      </button>
    ),
  }[step.k];

  return (
    <GlassWindow
      title={title}
      note={step.k === "ask" ? "Olhe o papel. Tem de aparecer uma barra preta de cada lado." : model ? fullName(model) : undefined}
      onClose={onClose}
      busy={busy}
      still={fresh}
      step={step.k}
      stage={
        <Stage tone={step.k === "done" ? "ok" : (step.k === "error" && !allowing) || step.k === "stuck" ? "off" : "brand"} steps={fresh && <StepBar steps={steps} at={step.k === "done" ? steps.length : steps.length - 1} />}>
          {paper ? (
            <PaperOut config={now.config} out={step.k !== "printing"} />
          ) : step.k === "error" && step.code === "permissao" ? (
            <AddressBox />
          ) : (
            <OnStage model={model} dim={step.k === "error" && !allowing} badge={step.k === "done" ? <Check strokeWidth={3} className="text-mint" /> : allowing ? <ShieldCheck /> : fixing ? <Power /> : step.k === "error" ? <TriangleAlert /> : step.k === "stuck" ? <MessageCircleQuestion /> : <AppWindow />} />
          )}
        </Stage>
      }
      footer={footer}
    >
      <div aria-live="polite" className="contents">
        {say && (step.k === "printing" || step.k === "ask") && <p className="rounded-[22px] bg-mint-soft p-4 text-[14.5px] font-medium leading-snug text-mint">{say} {step.k === "ask" ? "E agora, saiu certo?" : "Imprimindo de novo."}</p>}
        {step.k === "printing" && (
          <p className="flex items-center gap-2.5 px-1 text-[15px] text-fg-2">
            <Loader2 className="size-5 animate-spin" aria-hidden /> Enviando para a impressora…
          </p>
        )}
        {step.k === "ask" && !say && <p className="sr-only">Teste enviado. Como saiu? Olhe o papel e escolha uma opção.</p>}
        {step.k === "tip" && <p className="pr-in px-1 text-[16px] leading-snug text-ink">{step.say}</p>}
        {step.k === "error" && !fixing && (
          <p className="pr-in px-1 text-[16px] leading-snug text-ink">
            {!allowing ? step.text : busy ? "Clique em Sim na janela do Windows. Não apareceu? Ela está na barra de baixo da tela, com o desenho de um escudo piscando: clique nele." : "O Windows precisa que você autorize o uso desta impressora, uma vez só. Toque em Autorizar e, na janela que abrir, clique em Sim."}
          </p>
        )}
        {step.k === "error" && fixing && <AppFix code={step.code} />}
        {step.k === "stuck" && (
          <p className="pr-in px-1 text-[15px] leading-snug text-fg-2">
            {help ? "Já tentamos o que dá para ajustar daqui. Mande para o dev: a mensagem já vai com o modelo e o que foi testado." : "Já tentamos o que dá para ajustar daqui. Confira na etiqueta embaixo dela se é impressora de cupom ou de etiqueta térmica."}
          </p>
        )}
        {step.k === "silent" && <p className="pr-in px-1 text-[16px] leading-snug text-ink">Antes de sair no papel, apareceu a janela de impressão para você confirmar?</p>}
        {step.k === "done" && <p className="pr-in px-1 text-[16px] leading-snug text-ink">Os pedidos vão sair com este ajuste.{!auto && " Falta só ligar a impressão automática."}</p>}
      </div>
      {step.k === "ask" && (
        <section className="pr-in grid gap-3" aria-label="Não saiu certo?">
          <h3 className="px-1 text-[16px] font-semibold text-ink">Não saiu certo? O que você vê?</h3>
          <ul className="grid grid-cols-3 gap-2.5">
            {[...SYMPTOMS, OTHER].map((s) => (
              <li key={s.key}>
                <button type="button" onClick={() => answer(s.key, s.label)} className="flex h-full w-full flex-col items-center gap-2.5 rounded-[22px] bg-card px-2 pb-3 pt-3.5 text-center text-[13px] font-semibold leading-tight text-ink shadow-float transition-transform hover:bg-hover active:scale-[.97]">
                  <SymptomArt kind={s.key} />
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {step.k === "silent" && (
        <div className="grid gap-2.5">
          <button type="button" onClick={() => silent(false)} className={glassButton}>
            Sim, abriu a janela
          </button>
          <button type="button" onClick={() => silent(true)} className={glassButton}>
            Não, saiu direto
          </button>
        </div>
      )}
      {step.k === "shortcut" && <Shortcut board={board} onClose={onClose} />}
      {step.k === "error" && (allowing || step.partial || step.blocked) && (
        <Rows>
          {allowing && (
            <RowLink icon={<RotateCcw />} onClick={() => void print(now)} disabled={busy}>
              Tentar de novo
            </RowLink>
          )}
          {step.partial && (
            <RowLink icon={<Eye />} onClick={() => setStep({ k: "ask" })}>
              Ver como saiu
            </RowLink>
          )}
          {step.blocked && (
            <RowLink icon={<Printer />} onClick={() => void print(now, true)}>
              Imprimir mesmo assim
            </RowLink>
          )}
        </Rows>
      )}
      {step.k === "stuck" && help && (
        <Rows>
          <RowLink icon={<RotateCcw />} onClick={restart}>
            Fazer o teste de novo
          </RowLink>
        </Rows>
      )}
      {step.k === "done" && (
        <Rows>
          <RowLink icon={<ReceiptText />} onClick={() => void sample()} disabled={busy}>
            Imprimir pedido de exemplo
          </RowLink>
        </Rows>
      )}
    </GlassWindow>
  );
}

/** Papelzinho com o defeito desenhado: quem está no balcão compara com o que tem na mão */
function SymptomArt({ kind }: { kind: Symptom | "other" }) {
  return (
    <svg viewBox="0 0 44 40" className="h-11 w-auto" aria-hidden>
      {kind !== "nothing" && <path d="M4 0H40V37l-3-2.4-3 2.4-3-2.4-3 2.4-3-2.4-3 2.4-3-2.4-3 2.4-3-2.4-3 2.4-3-2.4L4 37Z" className="fill-white stroke-black/30" strokeWidth={0.8} />}
      <g fill="#1a1917">
        {kind === "symbols" && (
          <text fontFamily="monospace" fontSize={7.6} fontWeight={700}>
            <tspan x={8} y={12}>Ç#█%@</tspan>
            <tspan x={8} y={20.5}>?¢$&amp;Æ</tspan>
            <tspan x={8} y={29}>░!§*#</tspan>
          </text>
        )}
        {kind === "cut" && [0, 1, 2, 3].map((i) => <rect key={i} x={4} y={9 + i * 6} width={36} height={2.6} />)}
        {kind === "small" && [0, 1, 2, 3].map((i) => <rect key={i} x={8} y={9 + i * 3} width={i === 3 ? 7 : 12} height={1.4} rx={0.7} />)}
        {kind === "other" && (
          <text x={22} y={26} textAnchor="middle" fontSize={20} fontWeight={700}>
            ?
          </text>
        )}
      </g>
      {kind === "nothing" && (
        <>
          <rect x={4} y={12} width={36} height={12} rx={6} className="fill-ink" />
          <path d="M12 31h20" className="stroke-fg-3" strokeWidth={1.8} strokeDasharray="3 3.4" strokeLinecap="round" />
        </>
      )}
      {kind === "cut" && <g className="fill-coral">{[4, 40].map((x) => <rect key={x} x={x - 0.9} y={2} width={1.8} height={32} rx={0.9} />)}</g>}
    </svg>
  );
}

/** Windows: o painel aberto por este atalho imprime sem perguntar */
function Shortcut({ board, onClose }: { board: string; onClose: () => void }) {
  const text = windowsShortcut(window.location.origin, board, navigator.userAgent);
  const steps = ["Na área de trabalho do Windows, clique com o botão direito e escolha Novo › Atalho.", "Cole o texto abaixo, avance e dê o nome Vitraa.", "Abra o Vitraa por esse atalho e entre na sua conta (só na primeira vez).", "Lá dentro, volte em Impressora, conecte e faça este teste de novo."];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Texto copiado.");
    } catch {
      toast.error("Não deu para copiar. Selecione o texto e copie.");
    }
  };
  return (
    <>
      <p className="px-1 text-[15px] leading-snug text-fg-2">Com o painel aberto por um atalho do Windows, cada pedido sai sozinho na impressora padrão, sem janela. Mais fácil: feche, toque em Trocar e escolha Instalar no Windows.</p>
      <Steps list={steps} />
      <p className="select-all rounded-[22px] bg-sunken p-4 font-mono text-[12.5px] leading-relaxed text-ink [overflow-wrap:anywhere]">{text}</p>
      <div className="grid gap-2.5">
        <button type="button" onClick={() => void copy()} className={dark}>
          <Copy /> Copiar o texto
        </button>
        <button type="button" onClick={onClose} className={glassButton}>
          Fazer depois
        </button>
      </div>
      <p className="px-1 text-[13.5px] leading-snug text-fg-2">Deixe essa janela do Vitraa aberta enquanto a loja estiver atendendo. Sem o atalho, você ainda imprime tocando em Imprimir no pedido.</p>
    </>
  );
}
