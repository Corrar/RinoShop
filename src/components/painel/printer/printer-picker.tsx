"use client";

import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { BatteryCharging, Bluetooth, Cable, FlaskConical, Loader2, Monitor, PlugZap, Printer, Search, Usb, X } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { dark } from "@/components/painel/addons/window";
import { GlassTabs } from "@/components/ui/glass";
import { toast } from "@/components/ui/toast";
import type { PrinterConfig } from "@/lib/printer/config";
import { OTHER_PAPERS, configFor, configForOther, devMessage, fitFor, fullName, imageOf, labelSizes, searchModels, waysFor, type PrinterModel, type PrinterVia } from "@/lib/printer/models";
import { cn, whatsappLink } from "@/lib/utils";
import { choosePrinter, noList, type PrinterSupport } from "./device";
import { GlassWindow, RowLink, Rows, Steps, Tip, glassButton } from "./glass-window";
import { OnStage, Stage, StepBar } from "./stage";
import { WindowsSetup } from "./windows-setup";

/** Foto pequena da impressora, no mesmo chão dos cartões da lista */
export function PrinterPhoto({ model, className, dim }: { model: PrinterModel; className?: string; dim?: boolean }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden pr-tile rounded-[16px]", className)}>
      <Image src={imageOf(model)} alt="" width={384} height={384} unoptimized className={cn("size-full object-contain", dim && "opacity-45 grayscale")} />
    </span>
  );
}

const KINDS = [
  { key: "all", label: "Todas" },
  { key: "roll", label: "Cupom" },
  { key: "label", label: "Etiqueta" },
] as const;

/**
 * "Escolha sua impressora": pesquisa por marca ou modelo. A que conecta já acerta papel e comandos; a que não
 * conecta fica apagada, com o caminho para falar com o suporte.
 */
/** Acerta o papel da loja para a impressora escolhida */
export type Fit = (c: PrinterConfig) => PrinterConfig;

export function PrinterPicker({ support, phone, config, onFit, onDone, onClose }: { support: PrinterSupport; /** WhatsApp do suporte */ phone: string; config: PrinterConfig; onFit: (fit: Fit) => void; onDone: () => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]["key"]>("all");
  const [open, setOpen] = useState<PrinterModel | "other" | null>(null);
  const [busy, setBusy] = useState(false);
  /** fechou a lista do navegador sem escolher: o mais comum é ela não ter aparecido */
  const [closed, setClosed] = useState(false);

  const connect = async (m: PrinterModel | null, via: PrinterVia, fit: Fit, target?: { id: string; name: string }) => {
    setBusy(true);
    setClosed(false);
    try {
      if (!(await choosePrinter(via, m?.id ?? null, () => onFit(fit), target))) return setClosed(true);
      onDone();
      onClose();
    } catch {
      toast.error(noList(via));
    } finally {
      setBusy(false);
    }
  };

  // quem pesquisa quer achar: o filtro só vale na lista inteira
  const typed = q.trim() !== "";
  const found = searchModels(q).filter((m) => typed || kind === "all" || m.kind === kind);
  const here = found.filter((m) => fitFor(m, support.host) === "yes");
  const away = found.filter((m) => fitFor(m, support.host) === "elsewhere");
  const not = found.filter((m) => m.ok === "no");
  // o modelo abre por cima: ao voltar, a lista está no mesmo ponto
  return (
    <>
      <GlassWindow
        title="Escolha sua impressora"
        note="A marca e o modelo ficam na etiqueta embaixo dela."
        onClose={onClose}
        // resultado novo começa do alto: rolada, a lista mostraria só as que não conectam
        step={`${q}|${kind}`}
        bar={
          <div className="glass flex h-14 items-center rounded-full transition-shadow focus-within:ring-[1.5px] focus-within:ring-ink md:h-11">
            <Search className="pointer-events-none ml-5 size-[19px] shrink-0 text-fg-2 md:ml-4" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder="Marca ou modelo" aria-label="Buscar impressora por marca ou modelo" className="h-full min-w-0 flex-1 rounded-full bg-transparent px-3 text-[16px] text-ink outline-none placeholder:text-fg-2" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label="Limpar busca" className="grid size-11 shrink-0 place-items-center text-fg-2">
                <X className="size-[18px]" />
              </button>
            )}
          </div>
        }
      >
        {!typed && <GlassTabs label="Tipo de impressora" kind="radio" value={kind} onSelect={(k) => setKind(k as typeof kind)} items={[...KINDS]} />}
        <p className="sr-only" role="status">
          {typed ? `${here.length} conectam neste aparelho, ${away.length} em outro aparelho e ${not.length} não são compatíveis` : ""}
        </p>
        {(
          [
            [support.host === "android" ? "Conectam neste aparelho" : "Compatíveis", here],
            [support.host === "none" ? "Compatíveis" : "Só no computador", away],
          ] as const
        ).map(
          ([title, models]) =>
            models.length > 0 && (
              <Group key={title} title={title} count={models.length}>
                <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
                  {models.map((m) => (
                    <Tile key={m.id} model={m} support={support} onClick={() => setOpen(m)} />
                  ))}
                </ul>
              </Group>
            ),
        )}
        {not.length > 0 && (
          <Group title="Não compatíveis" count={not.length}>
            <ul className="grid gap-x-3 divide-y divide-line overflow-hidden rounded-[24px] bg-card px-3 shadow-float md:grid-cols-2 md:divide-y-0">
              {not.map((m) => (
                <Off key={m.id} model={m} phone={phone} />
              ))}
            </ul>
          </Group>
        )}
        <Missing q={found.length ? "" : q} phone={phone} onTry={support.host === "none" ? undefined : () => setOpen("other")} />
      </GlassWindow>
      {open && <Connect model={open === "other" ? null : open} support={support} phone={phone} config={config} busy={busy} closed={closed} onConnect={connect} onSwap={() => setClosed(false)} onBack={() => (setClosed(false), setOpen(null))} onExit={onClose} />}
    </>
  );
}

const Group = ({ title, count, children }: { title: string; count: number; children: ReactNode }) => (
  <section aria-label={title} className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-3">
    <h3 className="flex items-baseline gap-2 px-1 text-[17px] font-semibold tracking-[-0.01em] text-ink">
      {title} <span className="text-[13.5px] font-medium tabular-nums text-fg-3">{count}</span>
    </h3>
    {children}
  </section>
);

/** O que ela precisa para conectar neste aparelho */
function Where({ model, support }: { model: PrinterModel; support: PrinterSupport }) {
  if (fitFor(model, support.host) === "elsewhere") return <><Monitor aria-hidden /> {model.ok === "pc" && !model.usb ? "No computador" : "Android ou computador"}</>;
  const way = waysFor(model, support.host, support.system)[0];
  if (way === "usb" || way === "windows" || way === "system") return <><Usb aria-hidden /> Cabo USB</>;
  return model.link === "com" ? <><Cable aria-hidden /> Porta serial</> : <><Bluetooth aria-hidden /> Bluetooth</>;
}

function Tile({ model: m, support, onClick }: { model: PrinterModel; support: PrinterSupport; onClick: () => void }) {
  return (
    <li className="[contain-intrinsic-size:auto_250px] [content-visibility:auto]">
      <button type="button" onClick={onClick} className="group/tile flex h-full w-full flex-col overflow-hidden rounded-[24px] bg-card p-1.5 text-left shadow-float transition-transform duration-200 active:scale-[.98] focus-visible:![outline-offset:-3px]">
        <span className="pr-tile relative block w-full overflow-hidden rounded-[19px]">
          <Image src={imageOf(m)} alt="" width={384} height={384} loading="lazy" unoptimized className="mx-auto aspect-square w-[82%] object-contain pb-3 transition-transform duration-300 ease-soft group-hover/tile:scale-[1.05]" />
          <span className="pr-chip absolute bottom-2 left-2 inline-flex h-6 max-w-[calc(100%-16px)] items-center gap-1 truncate rounded-full px-2 text-[11.5px] font-semibold text-ink [&_svg]:size-3 [&_svg]:shrink-0">
            <Where model={m} support={support} />
          </span>
        </span>
        <span className="block px-2 pb-2 pt-2.5">
          <span className="block text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{fullName(m)}</span>
          <span className="mt-1 block text-[12.5px] leading-snug text-fg-2">{m.about}</span>
          {(m.only || m.untested) && <span className="mt-1.5 block text-[12px] font-medium leading-snug text-amber-deep">{[m.only, m.untested && "Ainda não testada"].filter(Boolean).join(" · ")}</span>}
        </span>
      </button>
    </li>
  );
}

/** Não conecta: apagada, com o motivo e o caminho para o suporte */
function Off({ model: m, phone }: { model: PrinterModel; phone: string }) {
  const href = whatsappLink(phone, devMessage(m));
  return (
    <li className="flex items-start gap-3 py-3">
      <PrinterPhoto model={m} dim className="size-[72px]" />
      <div className="min-w-0 flex-1">
        <p className="text-[15.5px] font-semibold leading-tight text-fg-3 [overflow-wrap:anywhere]">{fullName(m)}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-fg-3">{m.about}</p>
        <p className="mt-1.5 text-[13px] leading-snug text-fg-2">
          <b className="font-semibold">Não compatível.</b> {m.why}
        </p>
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Falar com o dev sobre a ${fullName(m)}`} className="-mb-1.5 -ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-[13.5px] font-semibold text-ink underline decoration-line-2 underline-offset-4">
            <WhatsAppIcon className="size-4 text-[#25D366]" /> Fale com o dev
          </a>
        )}
      </div>
    </li>
  );
}

function Missing({ q, phone, onTry }: { q: string; phone: string; onTry?: () => void }) {
  const href = whatsappLink(phone, devMessage(q));
  if (!onTry && !href && !q.trim()) return null;
  return (
    <section className="grid gap-3.5 rounded-[24px] bg-card p-5 shadow-float">
      <div>
        <h3 className="text-[15.5px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{q.trim() ? `Não achamos “${q.trim().slice(0, 40)}”` : "Não achou a sua?"}</h3>
        <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{onTry ? "Se ela tem Bluetooth ou cabo USB e imprime cupom ou etiqueta, pode funcionar mesmo fora da lista." : href ? "Mande a marca e o modelo para a gente conferir." : "Confira a marca e o modelo na etiqueta embaixo dela."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {onTry && (
          <button type="button" onClick={onTry} className={cn(glassButton, "h-11 !px-4 !text-[14px]")}>
            Tentar conectar
          </button>
        )}
        {href && (
          <a href={href} target="_blank" rel="noopener noreferrer" className={cn(glassButton, "h-11 !px-4 !text-[14px]")}>
            <WhatsAppIcon className="text-[#25D366]" /> Falar com o dev
          </a>
        )}
      </div>
    </section>
  );
}

/** Passo a passo do modelo escolhido (null = um que não está na lista) e o botão que abre a lista do navegador */
function Connect({ model: m, support, phone, config, busy, closed, onConnect, onSwap, onBack, onExit }: { model: PrinterModel | null; support: PrinterSupport; phone: string; config: PrinterConfig; busy: boolean; closed: boolean; onConnect: (m: PrinterModel | null, via: PrinterVia, fit: Fit, target?: { id: string; name: string }) => void; /** trocou de caminho: o aviso do outro não vale mais */ onSwap: () => void; onBack: () => void; /** fecha tudo, e não só este modelo */ onExit: () => void }) {
  const away = m ? fitFor(m, support.host) === "elsewhere" : support.host === "none";
  const ways = waysFor(m, support.host, support.system);
  const [picked, setPicked] = useState<PrinterVia | null>(null);
  // a que está fora da lista começa pelo que este navegador tem
  const main: PrinterVia = picked ?? (m ? ways[0] : ways.find((w) => support[w])) ?? "serial";
  const ble = main === "ble";
  const cable = main === "usb" || main === "system" || main === "windows";
  const wired = cable || m?.link === "com";
  // Chrome antigo no Android: ainda não conecta no Bluetooth comum
  const old = !away && !support[main];
  const rest = away ? [] : ways.filter((w) => w !== main && support[w]);
  // do cabo se volta para um caminho só: o outro Bluetooth aparece lá. O jeito manual do Windows só aparece na tela de instalar
  const others = (cable ? rest.slice(0, 1) : rest).filter((w) => w !== "system");
  const pair = support.host === "android" ? "No celular, abra Configurações › Bluetooth e pareie com ela. Se pedir senha, tente 0000 ou 1234." : m?.link === "com" ? "Ligue o cabo dela no computador." : "No computador, abra as configurações de Bluetooth e pareie com ela. Se pedir senha, tente 0000 ou 1234.";
  const steps = main === "system" ? [
    "Ligue o cabo USB dela no computador e coloque o papel.",
    "Instale no Windows o driver da impressora (vem com ela ou no site da marca).",
    "No Windows, abra Impressoras e scanners, desligue “Permitir que o Windows gerencie minha impressora padrão” e deixe ela como padrão.",
    "Toque em Conectar. Se abrir a janela de impressão, confira se é ela e toque em Imprimir.",
  ] : main === "usb" ? [
    "Ligue a impressora e coloque o papel.",
    support.host === "android" ? "Encaixe um adaptador OTG no celular e ligue nele o cabo USB da impressora." : "Ligue o cabo USB dela no computador.",
    `Toque em Conectar e escolha a impressora na lista.${support.host === "android" ? " Se o Android pedir permissão, aceite." : ""}`,
  ] : ["Ligue a impressora e coloque o papel.", ...(ble ? ["Deixe o Bluetooth do aparelho ligado. Não precisa parear antes."] : [pair]), ...(m?.setup ? [m.setup] : []), "Toque em Conectar e escolha a impressora na lista que o navegador abre."];
  const list = useRef<HTMLDivElement>(null);
  // o botão tocado some: quem usa leitor de tela ou teclado segue pelos passos novos
  const change = (via: PrinterVia) => {
    onSwap();
    flushSync(() => setPicked(via));
    list.current?.focus();
  };
  // etiqueta e impressora fora da lista: só a loja sabe o papel que está nela
  const sizes = m?.kind === "label" ? labelSizes(m) : [];
  const mine = config.kind === "label" ? sizes.findIndex(([w, h]) => w === config.width && h === config.height) : -1;
  const [paper, setPaper] = useState(mine);
  const papers = m ? sizes.map(([w, h]) => `${w} × ${h}`) : OTHER_PAPERS.map((p) => p.label);
  const fit: Fit = (c) => (m ? configFor(c, m, sizes[paper]) : configForOther(c, OTHER_PAPERS[paper] ?? OTHER_PAPERS[0]));
  const field = useRef<HTMLFieldSetElement>(null);
  /** falta o papel: avisa e leva até a escolha, que pode estar fora da vista */
  const papered = () => {
    if (!papers.length || paper >= 0) return true;
    toast.error(m ? "Escolha o tamanho da etiqueta." : "Escolha o que ela imprime.");
    field.current?.scrollIntoView({ block: "center" });
    field.current?.querySelector("button")?.focus({ preventScroll: true });
    return false;
  };
  const go = (via: PrinterVia) => papered() && onConnect(m, via, fit);
  const paperField = !away && (!old || others.length > 0) && papers.length > 0 && (
    <fieldset ref={field} className="grid gap-3 rounded-[24px] bg-card p-4 shadow-float">
      <legend className="float-left text-[15px] font-semibold text-ink">{m ? "Tamanho da etiqueta (mm)" : "O que ela imprime?"}</legend>
      <div className="flex flex-wrap gap-2">
        {papers.map((t, i) => (
          <button key={t} type="button" aria-pressed={paper === i} onClick={() => setPaper(i)} className={cn("inline-flex h-11 items-center rounded-full px-4 text-[14px] font-semibold tabular-nums transition-colors", paper === i ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-hover")}>
            {t}
          </button>
        ))}
      </div>
    </fieldset>
  );
  const help = whatsappLink(phone, m ? `Olá! Estou tentando conectar a impressora ${fullName(m)} no Vitraa e preciso de ajuda.` : devMessage(""));
  if (main === "windows" && !away) {
    const other = ways.find((w) => (w === "serial" || w === "ble") && support[w]);
    return (
      <WindowsSetup
        model={m}
        paper={paperField}
        ready={papered}
        help={help}
        busy={busy}
        onPick={(p) => onConnect(m, "windows", fit, p)}
        onManual={() => setPicked("system")}
        onOther={other && { label: m?.link === "com" ? "Ligar pela porta serial" : "Ligar pelo Bluetooth", go: () => setPicked(other), wired: m?.link === "com" }}
        onBack={onBack}
        onExit={onExit}
      />
    );
  }
  const phonePlug = main === "usb" && support.host === "android";
  return (
    <GlassWindow
      over
      title={m ? fullName(m) : "Outra impressora"}
      note={m ? m.about : "Precisa ter Bluetooth ou cabo USB e imprimir cupom ou etiqueta."}
      onClose={onBack}
      onBack={onBack}
      backLabel="Voltar para a lista"
      onExit={onExit}
      busy={busy}
      step={main}
      stage={
        <Stage tone={away || old ? "off" : "brand"} steps={!away && !old && <StepBar steps={["Conectar", "Testar"]} at={0} />}>
          <OnStage model={m} search={busy} dim={away} />
        </Stage>
      }
      footer={
        away || old ? (
          <button type="button" onClick={onBack} className={cn(dark, "flex-1")}>
            Ver outras impressoras
          </button>
        ) : (
          <button type="button" onClick={() => go(main)} disabled={busy} className={cn(dark, "flex-1")}>
            {busy ? <Loader2 className="animate-spin" /> : wired ? <Printer /> : <Bluetooth />} Conectar
          </button>
        )
      }
    >
      {closed && !away && (
        <div role="status" className="pr-in grid gap-1.5 rounded-[22px] bg-amber-soft p-4 text-[14px] leading-snug text-amber-deep">
          <b className="font-semibold">Ela não apareceu na lista?</b>
          <ul className="grid list-disc gap-1 pl-4">
            <li>Veja se ela está ligada{main === "usb" ? " e com o cabo bem encaixado dos dois lados" : main === "serial" && (m?.link === "com" ? " e com o cabo no computador" : " e pareada no Bluetooth do aparelho")}.</li>
            {phonePlug && <li>O adaptador precisa ser OTG: o de carregar não serve.</li>}
            {main === "serial" && !wired && <li>Desconecte dela o outro celular que estiver usando.</li>}
            {support.host === "android" && !wired && <li>Lista vazia? Ligue o Bluetooth, feche o Chrome de vez e abra de novo.</li>}
          </ul>
        </div>
      )}
      {m?.only && <p className="rounded-[22px] bg-amber-soft p-4 text-[14px] font-medium leading-snug text-amber-deep">{m.only}.{!["com", "usb"].includes(m.link ?? "") && " Confira na etiqueta embaixo dela ou na nota fiscal."}</p>}
      {paperField}
      {away ? (
        <p className="px-1 text-[15px] leading-snug text-fg-2">
          <b className="font-semibold text-ink">{m?.ok === "pc" && !m.usb ? "Esta conecta só pelo computador." : "Este navegador não conecta em impressora."}</b> {m?.ok === "pc" && !m.usb ? "Abra o painel no Chrome ou no Edge do computador, em Loja › Impressora." : "Abra o painel no Chrome de um celular ou tablet Android, ou de um computador. No iPhone não é possível."}
        </p>
      ) : old ? (
        <p className="px-1 text-[15px] leading-snug text-fg-2">
          <b className="font-semibold text-ink">Abra o painel no Chrome, na versão 138 ou mais nova.</b> Se já está nele, atualize na Play Store.
        </p>
      ) : (
        <>
          <div ref={list} key={main} tabIndex={-1} role="group" aria-label="Passo a passo" className="pr-in outline-none">
            <Steps list={steps} />
          </div>
          <p className="px-1 text-[13.5px] leading-snug text-fg-2">Ao conectar, sai um teste pequeno. Você diz como ficou e o app se ajusta sozinho.{main === "system" && " Depois ele mostra como fazer os pedidos saírem sem abrir janela."}</p>
        </>
      )}
      {(others.length > 0 || help || (!away && !old && (main === "usb" || m?.untested))) && (
        <Rows>
          {!away && !old && main === "usb" && (
            <Tip icon={<PlugZap />} title="Desligou ou tirou o cabo?">
              Algumas impressoras precisam de um toque em Reconectar depois disso.
            </Tip>
          )}
          {!old && phonePlug && (
            <Tip icon={<BatteryCharging />} title="Vai ficar ligado o dia todo?">
              Use um adaptador OTG com entrada para o carregador, senão a bateria do celular acaba.
            </Tip>
          )}
          {!old && phonePlug && (
            <Tip icon={<Monitor />} title="Vai ligar num computador com Windows?">
              Abra esta mesma tela nele, pelo Chrome ou pelo Edge: lá tem um botão que instala tudo.
            </Tip>
          )}
          {!away && !old && m?.untested && (
            <Tip icon={<FlaskConical />} title="Ainda não testada com o Vitraa">
              Pela ficha do fabricante ela conecta, mas ninguém testou ainda.{help && " Se não sair certo, fale com o dev."}
            </Tip>
          )}
          {others.map((w) => {
            // pelo cabo os passos são outros: mostra antes de abrir a lista
            const swap = w === "usb" || w === "windows" || cable || m?.link === "com";
            return (
              <RowLink key={w} icon={w === "usb" || w === "windows" ? <Usb /> : m?.link === "com" ? <Cable /> : <Bluetooth />} onClick={() => (swap ? change(w) : go(w))} disabled={busy}>
                {main === "system" && w === "windows" ? "Instalar no Windows, sem driver" : w === "usb" || w === "windows" ? "Ligar pelo cabo USB" : m?.link === "com" ? "Ligar pela porta serial" : cable ? "Ligar pelo Bluetooth" : old ? "Procurar de outro jeito" : "Ela não aparece na lista: procurar de outro jeito"}
              </RowLink>
            );
          })}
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
