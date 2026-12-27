"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, Printer } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { Window, dark, line } from "@/components/painel/addons/window";
import { fullName, type PrinterModel } from "@/lib/printer/models";
import { WINDOWS_APP, onlyPrinter, sortPrinters, type WindowsPrinter } from "@/lib/printer/windows-app";
import { cn } from "@/lib/utils";
import { askQuietly, findWindowsApp } from "./windows-client";
import { PrinterPhoto } from "./printer-picker";

type Step = "start" | "open" | "looking" | "off" | "denied" | "old" | "empty" | "choose";

/** O navegador da loja, para dizer o nome certo dos botões dele */
const edge = () => /\bEdg\//.test(navigator.userAgent);

/**
 * "Instalar no Windows": baixa o Vitraa Impressora, ajuda a abrir e escolhe a impressora. Quem já instalou neste
 * computador passa direto para a impressora.
 */
export function WindowsSetup({ model: m, paper, ready, help, busy, onPick, onManual, onOther, onBack }: { model: PrinterModel | null; /** tamanho da etiqueta, ou o que ela imprime */ paper: ReactNode; /** falta escolher o papel? avisa e devolve false */ ready: () => boolean; help: string | null; busy: boolean; onPick: (p: WindowsPrinter) => void; /** do jeito antigo: driver e atalho */ onManual: () => void; /** outro caminho: Bluetooth ou porta serial */ onOther?: { label: string; go: () => void }; onBack: () => void }) {
  const [step, setStep] = useState<Step>("start");
  const [found, setFound] = useState<WindowsPrinter[]>([]);
  /** o navegador ainda espera o "Permitir" */
  const [asked, setAsked] = useState(false);
  /** voltou, ou procurou de novo: a resposta da procura antiga não vale mais */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  const top = useRef<HTMLDivElement>(null);
  const go = (s: Step) => {
    turn.current++;
    setStep(s);
    top.current?.parentElement?.scrollTo({ top: 0 });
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

  return (
    <Window
      title={title}
      note={note}
      onClose={onBack}
      busy={busy}
      footer={
        <>
          <button type="button" onClick={() => (step === "start" || step === "choose" || step === "looking" ? onBack() : go("start"))} disabled={busy} aria-label="Voltar" className="grid size-12 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float disabled:opacity-40">
            <ChevronLeft className="size-5" />
          </button>
          {main ?? <span className="flex-1 text-center text-[14px] text-fg-2">Toque na impressora para continuar</span>}
        </>
      }
    >
      <div ref={top} aria-live="polite" className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {step === "start" && (
          <>
            {m && (
              <figure className="mx-auto grid justify-items-center gap-1.5">
                <PrinterPhoto model={m} className="size-[112px] rounded-[24px] sm:size-[150px]" />
                <figcaption className="text-[12px] text-fg-3">Imagem ilustrativa</figcaption>
              </figure>
            )}
            <div className="rounded-[18px] bg-card p-4 text-[14px] leading-snug text-fg-2">
              <p>
                <b className="font-semibold text-ink">O Vitraa instala tudo.</b> Não precisa de driver nem do programa que vem com ela. Depois disso, cada pedido sai sozinho.
              </p>
            </div>
            <Steps list={["Ligue o cabo USB dela neste computador, coloque o papel e ligue a impressora.", "Toque em Instalar no Windows. Baixa um arquivo pequeno.", "Abra o arquivo e volte para cá."]} />
          </>
        )}
        {step === "open" && (
          <>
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
            <RunBox />
            <BlueWindow />
            <p className="px-1 text-[13px] leading-snug text-fg-2">O aviso aparece porque o programa é novo e ainda não tem o selo da Microsoft. Baixe só por aqui: o Vitraa nunca manda este arquivo por WhatsApp ou e-mail.</p>
          </>
        )}
        {step === "looking" && (
          <p className="flex items-center justify-center gap-2 py-6 text-center text-[15px] leading-snug text-fg-2">
            <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> Se o navegador perguntar, toque em Permitir.
          </p>
        )}
        {step === "off" && (
          <>
            {asked && <Steps bullets list={[<><b className="font-semibold">O navegador perguntou se o Vitraa pode acessar este dispositivo?</b> Toque em Procurar de novo e escolha Permitir.</>]} />}
            <Steps bullets list={["Abriu o arquivo Vitraa-Impressora? Ele fica na pasta Downloads.", "A janela preta tem de dizer “Pronto”. Se ainda está instalando, espere alguns segundos.", "Já tinha instalado antes? Abra “Vitraa Impressora” no menu Iniciar do Windows."]} />
            {download(line, "Baixar de novo")}
            <BlueWindow />
          </>
        )}
        {step === "denied" && <AppFix code="permissao" />}
        {step === "old" && <Steps list={["Toque em Atualizar o programa e abra o arquivo que baixar, como da primeira vez.", "Volte aqui e toque em Continuar. Seus ajustes continuam."]} />}
        {step === "empty" && <Steps bullets list={["Ligue a impressora no botão dela e veja a luz acesa.", "Confira o cabo USB dos dois lados. Se der, troque de entrada no computador.", "Espere uns 10 segundos: na primeira vez o Windows leva um tempo para reconhecer.", "Continua sem aparecer? Instale o programa que vem com ela, ou o do site da marca, e procure de novo: o Vitraa acha sozinho."]} />}
        {listing && paper}
        {step === "empty" && listing && <h3 className="px-1 text-[15px] font-semibold text-ink">O que o Windows mostra agora</h3>}
        {listing && (
            <ul className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">
              {found.map((p) => (
                <li key={p.id}>
                  <button type="button" disabled={!p.on || busy} onClick={() => ready() && onPick(p)} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hover active:bg-hover disabled:hover:bg-transparent">
                    <Printer className={cn("size-5 shrink-0", p.on ? "text-ink" : "text-fg-3")} aria-hidden />
                    <span className="min-w-0 flex-1 leading-snug">
                      <span className={cn("block text-[15.5px] font-semibold [overflow-wrap:anywhere]", p.on ? "text-ink" : "text-fg-3")}>{p.name}</span>
                      <span className="block text-[13px] text-fg-2">{!p.on ? "Desligada ou sem cabo" : p.kind === "office" ? "Parece ser de folha comum: o pedido não sai certo nela" : p.usb ? "Ligada no cabo USB" : "Instalada no Windows"}</span>
                    </span>
                    {p.on && <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />}
                  </button>
                </li>
              ))}
            </ul>
        )}
        {step === "choose" && (
          <>
            <button type="button" onClick={() => void look()} disabled={busy} className={line}>
              Procurar de novo
            </button>
            <p className="px-1 text-[13px] leading-snug text-fg-2">A sua não está aqui? Veja se ela está ligada e com o cabo encaixado, e procure de novo.</p>
          </>
        )}
      </div>
      <div className="grid justify-items-start">
        {step === "start" && <Link onClick={() => void look()}>Já instalei neste computador</Link>}
        {(step === "start" || step === "empty" || step === "choose") && onOther && <Link onClick={onOther.go}>{onOther.label}</Link>}
        {(step === "open" || step === "off" || step === "empty" || step === "choose") && <Link onClick={onManual}>{step === "open" || step === "off" ? "O Windows bloqueou? Fazer do jeito manual" : "Fazer do jeito manual"}</Link>}
        {help && step !== "looking" && (
          <a href={help} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 px-1 text-[14px] font-semibold text-fg-2">
            <WhatsAppIcon className="size-4 text-[#25D366]" /> Precisa de ajuda? Fale com o dev
          </a>
        )}
      </div>
    </Window>
  );
}

const Link = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className="min-h-11 rounded-full px-1 text-left text-[14px] font-semibold text-ink underline decoration-line-2 underline-offset-4">
    {children}
  </button>
);

function Steps({ list, bullets, inset }: { list: ReactNode[]; /** o que conferir, sem ordem */ bullets?: boolean; inset?: boolean }) {
  const List = bullets ? "ul" : "ol";
  return (
    <List className={cn("grid gap-2.5 rounded-[18px] p-4 text-[14px] leading-snug text-fg", inset ? "bg-bg" : "bg-card")}>
      {list.map((t, i) => (
        <li key={i} className="flex gap-2.5">
          {bullets ? <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-ink" /> : <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-ink text-[12px] font-semibold text-on-ink">{i + 1}</span>}
          <span className="min-w-0">{t}</span>
        </li>
      ))}
    </List>
  );
}

/** O programa ainda não tem o selo da Microsoft: em alguns computadores o Windows nem mostra o Executar */
const BlueWindow = () => (
  <p className="rounded-[18px] bg-card p-4 text-[13.5px] leading-snug text-fg-2">
    <b className="font-semibold text-ink">Abriu uma janela azul, “O Windows protegeu o computador”?</b> É o Windows barrando programa novo. Feche a janela e toque em Fazer do jeito manual, aqui embaixo.
  </p>
);

/** Problemas que se resolvem fora da impressora: a tela mostra o passo a passo, e não só o aviso */
export const needsFix = (code: string | null) => code === "permissao" || code === "fechado";
export function AppFix({ code, inset }: { code: string | null; /** dentro de um cartão */ inset?: boolean }) {
  if (code === "permissao") return <Steps inset={inset} list={["Clique no desenho à esquerda do endereço, no alto do navegador.", "Procure “Apps neste dispositivo” (se não aparecer, abra Configurações do site) e escolha Permitir.", inset ? "Volte aqui e toque em Imprimir teste." : "Volte aqui e toque em Já liberei."]} />;
  return (
    <>
      <Steps inset={inset} list={["Abra o menu Iniciar do Windows e procure Vitraa Impressora.", "Clique nele. O V vermelho aparece perto do relógio, no canto da tela.", inset ? "Volte aqui e toque em Imprimir teste." : "Volte aqui e tente de novo."]} />
      <a href={WINDOWS_APP.file} download className="inline-flex min-h-11 items-center gap-1.5 justify-self-start px-1 text-[14px] font-semibold text-ink underline decoration-line-2 underline-offset-4">
        <Download className="size-4" aria-hidden /> Não está no menu? Baixe e abra de novo
      </a>
    </>
  );
}

/** A janela que o Windows abre, para a loja reconhecer qual botão é */
function RunBox() {
  return (
    <figure className="grid gap-2 rounded-[18px] bg-sunken p-4">
      <div aria-hidden className="theme-light mx-auto w-full max-w-[320px] rounded-[8px] border border-line-2 bg-card p-3.5 text-[11.5px] leading-snug text-fg shadow-float">
        <p className="font-semibold text-ink">Abrir Arquivo - Aviso de Segurança</p>
        <p className="mt-2 text-fg-2">Nome: Vitraa-Impressora.cmd</p>
        <p className="text-fg-2">Fornecedor: Fornecedor Desconhecido</p>
        <p className="mt-3 flex justify-end gap-2">
          <span className="rounded-[5px] bg-ink px-4 py-1 font-semibold text-on-ink ring-2 ring-coral ring-offset-2 ring-offset-card">Executar</span>
          <span className="rounded-[5px] border border-line-2 px-3 py-1 text-fg-2">Cancelar</span>
        </p>
      </div>
      <figcaption className="text-center text-[12.5px] text-fg-2">O aviso do Windows é parecido com este</figcaption>
    </figure>
  );
}
