"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bluetooth, Cable, ChevronRight, CircleCheck, Download, Loader2, Printer, RefreshCw, ShieldAlert, SlidersHorizontal, Unplug, Wrench } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { dark } from "@/components/painel/addons/window";
import { fullName, type PrinterModel } from "@/lib/printer/models";
import { WINDOWS_APP, onlyPrinter, sortPrinters, type WindowsPrinter } from "@/lib/printer/windows-app";
import { cn } from "@/lib/utils";
import { askQuietly, findWindowsApp } from "./windows-client";
import { GlassWindow, RowLink, Rows, Steps, Tip, glassButton } from "./glass-window";
import { Caption, OnStage, Stage, StepBar } from "./stage";

/** As etapas de quem instala; o teste (printer-test.tsx) continua da última */
export const WINDOWS_STEPS = ["Instalar", "Abrir", "Testar"] as const;

type Step = "start" | "open" | "looking" | "off" | "denied" | "old" | "empty" | "choose";

/** O navegador da loja, para dizer o nome certo dos botões dele */
const edge = () => /\bEdg\//.test(navigator.userAgent);

/**
 * "Instalar no Windows": baixa o Vitraa Impressora, ajuda a abrir e escolhe a impressora. Quem já instalou neste
 * computador passa direto para a impressora.
 */
export function WindowsSetup({ model: m, paper, ready, help, busy, onPick, onManual, onOther, onBack, onExit }: { model: PrinterModel | null; /** tamanho da etiqueta, ou o que ela imprime */ paper: ReactNode; /** falta escolher o papel? avisa e devolve false */ ready: () => boolean; help: string | null; busy: boolean; onPick: (p: WindowsPrinter) => void; /** do jeito antigo: driver e atalho */ onManual: () => void; /** outro caminho: Bluetooth ou porta serial */ onOther?: { label: string; go: () => void; wired: boolean }; onBack: () => void; onExit: () => void }) {
  const [step, setStep] = useState<Step>("start");
  const [found, setFound] = useState<WindowsPrinter[]>([]);
  /** o navegador ainda espera o "Permitir" */
  const [asked, setAsked] = useState(false);
  /** voltou, ou procurou de novo: a resposta da procura antiga não vale mais */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  const go = (s: Step) => {
    turn.current++;
    setStep(s);
  };

  const look = async (quiet = false) => {
    if (!quiet) go("looking");
    const mine = ++turn.current;
    const r = await findWindowsApp();
    if (mine !== turn.current) return;
    if (!r.ok) {
      setAsked(r.asked);
      return void (quiet || go(r.why));
    }
    if (r.app.version < WINDOWS_APP.version) return go("old");
    const list = sortPrinters(r.app.printers);
    setFound(list);
    // só a de folha comum ligada: a de cupom é que não apareceu
    if (!list.some((p) => p.on && p.kind !== "office")) return go("empty");
    // com papel ainda por escolher, a tela espera a loja
    const one = paper ? null : onlyPrinter(list);
    if (one && !quiet) return onPick(one);
    go("choose");
  };

  // já instalado e permitido: não precisa mostrar a instalação de novo. Sem a permissão não se procura, porque o navegador perguntaria sem ninguém ter tocado em nada
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void askQuietly().then((ok) => (ok ? look(true) : undefined));
  });

  /** no "nenhuma ligada" ainda pode ter uma que parece de folha comum, e a loja sabe se é ela */
  const listing = step === "choose" || (step === "empty" && found.some((p) => p.on));
  const download = (className: string, label: string, after: Step = "open") => (
    <a href={WINDOWS_APP.file} download onClick={() => go(after)} className={cn(className, "flex-1")}>
      <Download /> {label}
    </a>
  );
  const again = (label: string) => (
    <button type="button" onClick={() => void look()} className={cn(dark, "flex-1")}>
      {label}
    </button>
  );
  const main = {
    start: download(dark, "Instalar no Windows"),
    open: again("Já abri, continuar"),
    looking: (
      <button type="button" disabled className={cn(dark, "flex-1")}>
        <Loader2 className="animate-spin" /> Procurando…
      </button>
    ),
    off: again("Procurar de novo"),
    denied: again("Já liberei"),
    old: download(dark, "Atualizar o programa"),
    empty: again("Procurar de novo"),
    choose: null,
  }[step];
  const title = { start: m ? fullName(m) : "Outra impressora", open: "Abra o arquivo que baixou", looking: "Procurando a impressora", off: "Ainda não achei o programa", denied: "O navegador não deixou", old: "Atualize o programa", empty: "Nenhuma impressora ligada", choose: "Qual é a sua impressora?" }[step];
  const note = { start: m ? m.about : "Cupom ou etiqueta, pelo cabo USB.", open: "Falta só isso para os pedidos saírem sozinhos.", looking: undefined, off: "Ele precisa estar aberto neste computador.", denied: "Ele não deixa o Vitraa falar com o programa deste computador.", old: "O deste computador é de uma versão antiga.", empty: "O programa está funcionando, mas não vê a impressora.", choose: undefined }[step];

  const back = () => (step === "start" || step === "choose" || step === "looking" ? onBack() : go("start"));
  const off = step === "off" || step === "denied" || step === "empty";
  const blocked = step === "open" || step === "off";
  const manual = step === "open" || step === "off" || step === "empty" || step === "choose";
  return (
    <GlassWindow
      over
      title={title}
      note={note}
      onClose={onBack}
      onBack={back}
      onExit={onExit}
      busy={busy}
      step={step}
      stage={
        <Stage tone={off ? "off" : "brand"} steps={<StepBar steps={WINDOWS_STEPS} at={step === "start" || step === "old" ? 0 : 1} />}>
          {step === "open" ? <RunBox /> : step === "denied" ? <AddressBox /> : <OnStage model={m} search={step === "looking" || busy} dim={off} badge={step === "off" ? <Download /> : step === "empty" ? <Unplug /> : step === "old" ? <RefreshCw /> : undefined} />}
        </Stage>
      }
      footer={main ?? <span className="flex min-h-12 flex-1 items-center justify-center px-4 text-center text-[14px] font-medium text-fg-2">Toque na impressora para continuar</span>}
    >
      {/* a região fica montada: trocada junto com o passo, o leitor de tela não diria nada */}
      <div aria-live="polite">
        <div key={step} className="pr-in grid grid-cols-[minmax(0,1fr)] gap-4">
          <p className="sr-only">{title}</p>
          {step === "start" && (
            <>
              <p className="px-1 text-[15px] leading-snug text-fg-2">
                <b className="font-semibold text-ink">O Vitraa instala tudo.</b> Não precisa de driver nem do programa que vem com ela. Depois disso, cada pedido sai sozinho.
              </p>
              <Steps list={["Ligue o cabo USB dela neste computador, coloque o papel e ligue a impressora.", "Toque em Instalar no Windows. Baixa um arquivo pequeno.", "Abra o arquivo e volte para cá."]} />
            </>
          )}
          {step === "open" && (
            <Steps
              list={[
                <>
                  Abra <b className="font-semibold">Vitraa-Impressora</b>, no alto do navegador, à direita.{" "}
                  {edge() ? "Se o Edge disser que o arquivo pode ser perigoso, passe o mouse nele, toque nos três pontinhos e em Manter." : "Se o Chrome perguntar, toque em Manter."}
                </>,
                <>
                  O Windows pergunta se pode abrir. Clique em <b className="font-semibold">Executar</b>.
                </>,
                <>
                  Volte aqui e toque em Continuar. O navegador pergunta se o Vitraa pode acessar este dispositivo: toque em <b className="font-semibold">Permitir</b>.
                </>,
              ]}
            />
          )}
          {step === "looking" && <p className="px-1 text-[15px] leading-snug text-fg-2">Se o navegador perguntar, toque em Permitir.</p>}
          {step === "off" && (
            <>
              <Steps
                bullets
                list={[
                  ...(asked ? [<><b className="font-semibold">O navegador perguntou se o Vitraa pode acessar este dispositivo?</b> Toque em Procurar de novo e escolha Permitir.</>] : []),
                  "Abriu o arquivo Vitraa-Impressora? Ele fica na pasta Downloads.",
                  "A janela preta tem de dizer “Pronto”. Se ainda está instalando, espere alguns segundos.",
                  "Já tinha instalado antes? Abra “Vitraa Impressora” no menu Iniciar do Windows.",
                ]}
              />
              {download(glassButton, "Baixar de novo")}
            </>
          )}
          {step === "denied" && <AppFix code="permissao" />}
          {step === "old" && <Steps list={["Toque em Atualizar o programa e abra o arquivo que baixar, como da primeira vez.", "Volte aqui e toque em Continuar. Seus ajustes continuam."]} />}
          {step === "empty" && <Steps bullets list={["Ligue a impressora no botão dela e veja a luz acesa.", "Confira o cabo USB dos dois lados. Se der, troque de entrada no computador.", "Espere uns 10 segundos: na primeira vez o Windows leva um tempo para reconhecer.", "Continua sem aparecer? Instale o programa que vem com ela, ou o do site da marca, e procure de novo: o Vitraa acha sozinho."]} />}
          {listing && paper}
          {step === "empty" && listing && <h3 className="px-1 text-[16px] font-semibold text-ink">O que o Windows mostra agora</h3>}
          {listing && (
            <ul className="grid gap-2.5">
              {found.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={!p.on || busy} onClick={() => ready() && onPick(p)} className={cn("flex min-h-[72px] w-full items-center gap-3.5 rounded-[24px] px-3.5 py-3 text-left transition-transform active:scale-[.98] disabled:active:scale-100", p.on ? "bg-card shadow-float hover:bg-hover" : "bg-sunken/60")}>
                    <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", !p.on ? "text-fg-3" : p.kind === "office" ? "bg-sunken text-fg-2" : "bg-mint-soft text-mint")}>
                      <Printer className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 leading-snug">
                      <span className={cn("block text-[15.5px] font-semibold [overflow-wrap:anywhere]", p.on ? "text-ink" : "text-fg-3")}>{p.name}</span>
                      <span className={cn("block text-[13.5px]", p.on ? "text-fg-2" : "text-fg-3")}>{!p.on ? "Desligada ou sem cabo" : p.kind === "office" ? "Parece ser de folha comum: o pedido não sai certo nela" : p.usb ? "Ligada no cabo USB" : "Instalada no Windows"}</span>
                    </span>
                    {p.on && <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {step === "choose" && <p className="px-1 text-[13.5px] leading-snug text-fg-2">A sua não está aqui? Veja se ela está ligada e com o cabo encaixado, e procure de novo.</p>}
          {step === "choose" && (
            <button type="button" onClick={() => void look()} disabled={busy} className={glassButton}>
              <RefreshCw /> Procurar de novo
            </button>
          )}
        </div>
      </div>
      {step !== "looking" && (step === "start" || manual || help) && (
        <Rows>
          {step === "start" && (
            <RowLink icon={<CircleCheck />} onClick={() => void look()}>
              Já instalei neste computador
            </RowLink>
          )}
          {blocked && (
            <Tip icon={<ShieldAlert />} title="Abriu uma janela azul, “O Windows protegeu o computador”?">
              É o Windows barrando programa novo. Feche a janela e toque em Fazer do jeito manual, aqui embaixo.
            </Tip>
          )}
          {step === "open" && (
            <Tip icon={<Download />} title="Por que aparece esse aviso?">
              O programa é novo e ainda não tem o selo da Microsoft. Baixe só por aqui: o Vitraa nunca manda este arquivo por WhatsApp ou e-mail.
            </Tip>
          )}
          {(step === "start" || step === "empty" || step === "choose") && onOther && (
            <RowLink icon={onOther.wired ? <Cable /> : <Bluetooth />} onClick={onOther.go}>
              {onOther.label}
            </RowLink>
          )}
          {manual && (
            <RowLink icon={<Wrench />} onClick={onManual}>
              {blocked ? "O Windows bloqueou? Fazer do jeito manual" : "Fazer do jeito manual"}
            </RowLink>
          )}
          {help && (
            <RowLink icon={<WhatsAppIcon className="text-[#25D366]" />} href={help}>
              Precisa de ajuda? Fale com o dev
            </RowLink>
          )}
        </Rows>
      )}
    </GlassWindow>
  );
}

/** Problemas que se resolvem fora da impressora: a tela mostra o passo a passo, e não só o aviso */
export const needsFix = (code: string | null) => code === "permissao" || code === "fechado";
export function AppFix({ code, inset }: { code: string | null; /** no cartão da página, fora das janelas */ inset?: boolean }) {
  if (code === "permissao") return <Steps list={["Clique no desenho à esquerda do endereço, no alto do navegador.", "Procure “Apps neste dispositivo” (se não aparecer, abra Configurações do site) e escolha Permitir.", inset ? "Volte aqui e toque em Imprimir teste." : "Volte aqui e toque em Já liberei."]} />;
  return (
    <>
      <Steps list={["Abra o menu Iniciar do Windows e procure Vitraa Impressora.", "Clique nele. O V vermelho aparece perto do relógio, no canto da tela.", inset ? "Volte aqui e toque em Imprimir teste." : "Volte aqui e tente de novo."]} />
      <a href={WINDOWS_APP.file} download className="inline-flex min-h-11 items-center gap-2 justify-self-start px-1 text-[14px] font-semibold text-ink underline decoration-line-2 underline-offset-4">
        <Download className="size-4" aria-hidden /> Não está no menu? Baixe e abra de novo
      </a>
    </>
  );
}

/** A janela que o Windows abre, para a loja reconhecer qual botão é */
function RunBox() {
  return (
    <figure className="pr-pop grid w-full max-w-[300px] gap-3">
      <div aria-hidden className="theme-light w-full rounded-[10px] bg-card p-4 text-[12px] leading-snug text-fg shadow-[0_24px_50px_-16px_rgb(0_0_0/.6)]">
        <p className="font-semibold text-ink">Abrir Arquivo - Aviso de Segurança</p>
        <p className="mt-2 text-fg-2">Nome: Vitraa-Impressora.cmd</p>
        <p className="text-fg-2">Fornecedor: Fornecedor Desconhecido</p>
        <p className="mt-3.5 flex justify-end gap-2.5">
          <span className="rounded-[5px] bg-ink px-4 py-1 font-semibold text-on-ink ring-2 ring-coral ring-offset-2 ring-offset-card">Executar</span>
          <span className="rounded-[5px] border border-line-2 px-3 py-1 text-fg-2">Cancelar</span>
        </p>
      </div>
      <Caption>O aviso do Windows é parecido com este</Caption>
    </figure>
  );
}

/** Onde fica o desenho que abre as permissões, ao lado do endereço */
export function AddressBox() {
  return (
    <figure className="pr-pop grid w-full max-w-[290px] gap-3">
      <div aria-hidden className="glass flex h-14 items-center gap-2.5 rounded-full px-2 text-[15px] font-medium text-ink">
        <span className="grid size-10 place-items-center rounded-full bg-card ring-2 ring-coral">
          <SlidersHorizontal className="size-[18px]" />
        </span>
        vitraa.com.br
      </div>
      <Caption>É este desenho, ao lado do endereço</Caption>
    </figure>
  );
}
