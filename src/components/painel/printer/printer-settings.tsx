"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Minus, Plus, Printer } from "lucide-react";
import type { BoardOrder } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { GlassTabs } from "@/components/ui/glass";
import { Input, Switch } from "@/components/ui/field";
import { useLocalStore } from "@/components/site/cart/local-store";
import {
  COPIES_MAX,
  FOOTER_MAX,
  LABEL_PRESETS,
  LIMITS,
  ROLL_PRESETS,
  cleanConfig,
  paperDots,
  paperLabel,
  withPaper,
  type CopyKind,
  type PrinterConfig,
  type ShowKey,
  type TextSize,
} from "@/lib/printer/config";
import { hasCopies, type TicketOrder, type TicketStore } from "@/lib/printer/ticket";
import { pollOutcome, toastSignedOut } from "../poll-outcome";
import { SectionHead, SURFACE } from "../surface";
import { configFor, fullName, imageOf, modelById, type PrinterModel } from "@/lib/printer/models";
import { printerMood } from "@/lib/printer/mood";
import { BAUDS, choosePrinter, forgetPrinter, printerSupport, sendToPrinter, setPrinterBaud, usePrinter, noList, type PrinterSupport } from "./device";
import { glassButton } from "./glass-window";
import { PrinterPicker, type Fit } from "./printer-picker";
import { PrinterTest } from "./printer-test";
import { drawPage, orderPages, type Page } from "./render";
import { OnStage, Stage } from "./stage";
import { orderJob, printerStores } from "./state";
import { AppFix, needsFix } from "./windows-setup";
import { askQuietly, findWindowsApp, setWindowsStartup } from "./windows-client";

const KINDS: { key: CopyKind; label: string; short: string; hint: string }[] = [
  { key: "full", label: "Pedido completo", short: "Completo", hint: "Itens, valores, cliente e endereço" },
  { key: "kitchen", label: "Cozinha ou produção", short: "Cozinha", hint: "Só os itens, com letra grande e sem preço" },
  { key: "delivery", label: "Entregador", short: "Entrega", hint: "Endereço, telefone e quanto receber. Só em pedido de entrega" },
  { key: "item", label: "Etiqueta por item", short: "Por item", hint: "Uma para cada unidade, para colar no pacote" },
];
const SHOW: { key: ShowKey; label: string }[] = [
  { key: "logo", label: "Logo" },
  { key: "store", label: "Nome da loja" },
  { key: "cnpj", label: "CNPJ" },
  { key: "date", label: "Data e hora" },
  { key: "prices", label: "Preços e total" },
  { key: "payment", label: "Forma de pagamento" },
  { key: "phone", label: "Telefone do cliente" },
  { key: "address", label: "Endereço" },
];
const TEXTS: { key: TextSize; label: string }[] = [
  { key: "S", label: "Pequena" },
  { key: "M", label: "Média" },
  { key: "L", label: "Grande" },
];

/** Pedido de exemplo, com produtos da própria loja: tem seção, adicional cobrado e observação, para a prévia mostrar tudo */
function sampleOrder(products: SampleProduct[], tz: BoardOrder["tz"]): TicketOrder {
  const [a, b] = [products[0] ?? { name: "Produto da loja", price: 2500 }, products[1] ?? { name: "Outro produto", price: 1200 }];
  const extra = 400;
  const subtotal = (a.price + extra) * 2 + b.price;
  // loja que ainda não separou o cardápio em seções
  const section = (p: SampleProduct) => (p.section && !/^destaques$/i.test(p.section.trim()) ? p.section : "Seção do cardápio");
  return {
    number: 128,
    status: "ACCEPTED",
    items: [
      { productId: "a", name: a.name, qty: 2, unitPrice: a.price + extra, section: section(a), note: "Observação do cliente sai assim, em destaque", options: [{ id: "x", group: "Adicionais", name: "Adicional de exemplo", price: extra }] },
      { productId: "b", name: b.name, qty: 1, unitPrice: b.price, section: section(b), note: "", options: [] },
    ],
    subtotal,
    discount: 0,
    deliveryCharged: 500,
    total: subtotal + 500,
    mode: "DELIVERY",
    couponCode: null,
    gift: null,
    loyaltyDiscount: 0,
    customerName: "Cliente de exemplo",
    customerPhone: "18999990000",
    customerOrders: 2,
    address: "Rua de Exemplo, 100, Centro",
    reference: "Portão azul",
    payment: "CASH",
    changeFor: Math.ceil((subtotal + 500) / 5000) * 5000,
    pix: null,
    preferredSlot: null,
    slotMinutes: null,
    professionalName: null,
    createdAt: "2026-01-10T21:30:12.000Z",
    acceptedAt: "2026-01-10T21:32:00.000Z",
    etaMinutes: 40,
    courier: null,
    tz,
  };
}

type SampleProduct = { name: string; price: number; section?: string | null };

export function PrinterSettings({
  slug,
  storeName,
  service,
  logoUrl,
  cnpj,
  tz,
  products,
  support = "",
  team,
}: {
  slug: string;
  storeName: string;
  service: boolean;
  logoUrl?: string | null;
  cnpj?: string | null;
  tz: BoardOrder["tz"];
  products: SampleProduct[];
  /** WhatsApp do suporte, para "Fale com o dev" */
  support?: string;
  team?: string;
}) {
  const stores = printerStores(slug);
  const config = useLocalStore(stores.config);
  const auto = useLocalStore(stores.auto);
  const save = (next: Partial<PrinterConfig>) => stores.config.set((c) => cleanConfig({ ...c, ...next }));
  const [order] = useState(() => sampleOrder(products, tz));
  const store: TicketStore = { name: storeName, service, logoUrl, cnpj };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:gap-6">
      <div className="contents lg:grid lg:gap-5">
        <Connection
          slug={slug}
          board={team ? `/equipe/${team}` : "/painel/pedidos"}
          phone={support}
          config={config}
          onFit={(fit) => stores.config.set(fit)}
          onTest={async () => {
            const job = await orderJob(order, config, store);
            if (!job) throw new Error("Escolha pelo menos uma via em “O que imprimir”.");
            await sendToPrinter(job);
          }}
          auto={auto.on}
          onAuto={() => turnOn(slug, team)}
        />
        <Auto slug={slug} team={team} config={config} on={auto.on} awake={auto.awake} onWhen={(when) => save({ when })} />
        <Paper config={config} onChange={(c) => stores.config.set(c)} onText={(text) => save({ text })} />
        <Preview order={order} config={config} store={store} className="lg:hidden" />
        <Contents config={config} save={save} />
        <Advanced config={config} save={save} />
      </div>
      <Preview order={order} config={config} store={store} className="sticky top-6 max-lg:hidden" />
    </div>
  );
}

const Card = ({ children, className }: { children: ReactNode; className?: string }) => <section className={cn(SURFACE, "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-6", className)}>{children}</section>;

/* -------------------------------- conexão -------------------------------- */

function Connection({ slug, board, phone, config, onFit, onTest, auto, onAuto }: { slug: string; /** onde o atalho do Windows abre */ board: string; phone: string; config: PrinterConfig; onFit: (fit: Fit) => void; /** imprime o pedido de exemplo */ onTest: () => Promise<void>; auto: boolean; onAuto: () => Promise<boolean> }) {
  const printer = usePrinter();
  const [busy, setBusy] = useState<"choose" | null>(null);
  /** new: acabou de conectar */
  const [testing, setTesting] = useState<"new" | "again" | null>(null);
  const [picking, setPicking] = useState(false);
  const [support, setSupport] = useState<PrinterSupport | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setSupport(printerSupport()), 0);
    return () => window.clearTimeout(id);
  }, []);
  const none = support?.host === "none";
  const connected = printer.state !== "none" && printer.state !== "lost";
  const model = modelById(printer.model);

  /** A permissão do navegador caiu: abre direto a lista dele, com o mesmo modelo */
  const reconnect = async () => {
    setBusy("choose");
    try {
      if (await choosePrinter(printer.via ?? "serial")) toast.success("Impressora de volta.");
    } catch {
      toast.error(noList(printer.via));
    } finally {
      setBusy(null);
    }
  };
  const { tone, label } = printerMood(printer);
  const main = "inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-transform active:scale-[.98] disabled:opacity-50 max-sm:basis-full";
  const quiet = cn(glassButton, "!px-4 !text-[14px] max-sm:flex-1");

  return (
    <Card>
      <Stage card tone={tone}>
        {printer.state === "none" ? <Trio /> : <OnStage model={model} dim={tone === "off"} className="!size-[212px]" />}
        {label && (
          <span className="glass !absolute left-4 top-4 inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13.5px] font-semibold text-ink">
            <i aria-hidden className={cn("size-2 rounded-full", tone === "ok" ? "bg-mint" : tone === "off" ? "bg-coral" : "bg-amber", printer.state === "printing" && "animate-pulse")} />
            {label}
          </span>
        )}
      </Stage>
      <div className="grid gap-4">
        <div className="min-w-0 flex-1" aria-live="polite">
          <h2 className="truncate text-[22px] font-bold leading-tight tracking-[-0.025em] text-ink">{printer.state === "none" ? (none ? "Nenhuma impressora" : "Conecte sua impressora") : model ? fullName(model) : printer.name}</h2>
          <p className={cn("mt-1 text-[14.5px] leading-snug", printer.state === "error" ? "text-danger" : "text-fg-2")}>
            {printer.state === "none"
              ? none ? "Dá para ver aqui quais são compatíveis." : "Cupom ou etiqueta, por Bluetooth ou cabo USB. É uma vez só: depois o aparelho lembra dela."
              : printer.state === "lost"
                ? "O aparelho pediu para escolher de novo."
                : printer.state === "printing"
                  ? "Imprimindo…"
                  : (printer.error ?? (printer.queued ? "O último pedido está na fila do Windows e sai quando a impressora voltar. Veja o papel e a tampa." : printer.low ? "O papel está acabando." : !printer.alone && printer.ok ? "Conectada, mas ainda abre uma janela a cada pedido." : printer.ok ? "Pronta neste aparelho." : "Conectada. Falta conferir o teste no papel."))}
          </p>
        </div>
      </div>

      {printer.state === "error" && needsFix(printer.code) && <AppFix code={printer.code} inset />}
      {model && config.model !== model.id && (
        <div className="grid justify-items-start gap-2.5 rounded-[18px] bg-amber-soft p-4 text-[13.5px] leading-snug text-amber-deep">
          <p>O papel desta loja ainda não está ajustado para esta impressora.</p>
          <button type="button" onClick={() => onFit((c) => configFor(c, model))} className="h-11 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink">
            Ajustar agora
          </button>
        </div>
      )}
      {none && (
        <p className="rounded-[18px] bg-bg p-4 text-[13.5px] leading-snug text-fg-2">
          <b className="font-semibold text-ink">Este navegador não conecta em impressora.</b> Abra o painel no Chrome atualizado de um celular ou tablet Android, ou de um computador. No iPhone não é possível.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {none ? (
          <button type="button" onClick={() => setPicking(true)} className={main}>
            <Printer className="size-4" /> Ver impressoras compatíveis
          </button>
        ) : connected ? (
          <button type="button" onClick={() => setTesting("again")} disabled={busy !== null || printer.state === "printing"} className={main}>
            <Printer className="size-4" /> Imprimir teste
          </button>
        ) : (
          <button type="button" onClick={() => (printer.state === "lost" ? void reconnect() : setPicking(true))} disabled={busy !== null || !support} className={main}>
            <Printer className="size-4" /> {printer.state === "lost" ? "Reconectar" : "Conectar impressora"}
          </button>
        )}
        {!none && printer.state !== "none" && (
          <>
            <button type="button" onClick={() => setPicking(true)} disabled={busy !== null || !support || printer.state === "printing"} className={quiet}>
              Trocar
            </button>
            <button type="button" onClick={() => void forgetPrinter().then(() => toast.success("Impressora removida."))} disabled={busy !== null || printer.state === "printing"} className={quiet}>
              Remover
            </button>
          </>
        )}
      </div>
      {picking && support && (
        <PrinterPicker
          support={support}
          phone={phone}
          config={config}
          onFit={onFit}
          onDone={() => setTesting("new")}
          onClose={() => setPicking(false)}
        />
      )}
      {testing && <PrinterTest slug={slug} board={board} model={model} phone={phone} config={config} onConfig={(c) => onFit(() => c)} onSample={onTest} auto={auto} onAuto={onAuto} fresh={testing === "new"} onClose={() => setTesting(null)} />}
    </Card>
  );
}

/** Ninguém conectado ainda: os três tipos que servem (cupom de mesa, portátil e etiqueta) */
function Trio() {
  const photo = (m: PrinterModel | null, className: string) => m && <Image src={imageOf(m)} alt="" width={384} height={384} unoptimized className={cn("absolute h-auto object-contain", className)} />;
  return (
    <div aria-hidden className="relative h-full w-full max-w-[360px]">
      {photo(modelById("goojprt-pt-210"), "bottom-[12%] left-0 w-[37%]")}
      {photo(modelById("elgin-l42-pro"), "bottom-[12%] right-0 w-[40%]")}
      {photo(modelById("elgin-i9"), "bottom-0 left-1/2 w-[54%] -translate-x-1/2")}
    </div>
  );
}

/* ------------------------------- automática ------------------------------- */

/** Liga a impressão automática a partir de agora. false = não deu, e a pessoa já foi avisada */
async function turnOn(slug: string, team?: string): Promise<boolean> {
  try {
    // vale a hora do servidor: relógio errado no celular não pode pular (nem repetir) pedido
    const r = await fetch(`/api/painel/pedidos${team ? `?equipe=${encodeURIComponent(team)}` : ""}`, { cache: "no-store" });
    const outcome = pollOutcome(r.status);
    if (outcome === "signed-out") return (toastSignedOut("ligar a impressão", team ? `/equipe/${team}/impressora` : "/painel/impressora"), false);
    if (outcome === "no-access") return (toast.error("Você não tem mais acesso a esta loja."), false);
    if (outcome === "retry") throw new Error();
    const { at } = (await r.json()) as { at: number };
    printerStores(slug).auto.set((a) => ({ ...a, on: true, since: new Date(at).toISOString() }));
    return true;
  } catch {
    toast.error("Sem conexão agora. Tente de novo em instantes.");
    return false;
  }
}

function Auto({ slug, team, config, on, awake, onWhen }: { slug: string; team?: string; config: PrinterConfig; on: boolean; awake: boolean; onWhen: (w: PrinterConfig["when"]) => void }) {
  const printer = usePrinter();
  const [busy, setBusy] = useState(false);
  const store = printerStores(slug).auto;

  const toggle = async () => {
    if (on) return store.set((a) => ({ ...a, on: false }));
    setBusy(true);
    await turnOn(slug, team);
    setBusy(false);
  };

  return (
    <Card>
      <Switch
        className="[&>span:first-child>span:first-child]:text-[18px] [&>span:first-child>span:first-child]:font-semibold [&>span:first-child>span:first-child]:tracking-[-0.01em] [&>span:first-child>span:last-child]:text-[13.5px] [&>span:first-child>span:last-child]:leading-snug [&>span:first-child>span:last-child]:text-fg-2"
        label="Imprimir sozinho"
        description={printer.state === "none" ? (on ? "Ligado. Volta a imprimir quando você conectar uma impressora." : "Conecte a impressora para ligar.") : !printer.alone ? "Deste jeito, cada pedido abre uma janela. Toque em Trocar e escolha Instalar no Windows: aí sai sozinho." : !on && !printer.ok ? "Faça antes o teste da impressora, para nenhum pedido sair errado." : "Cada pedido novo sai uma vez, sem tocar em nada."}
        checked={on}
        disabled={busy || (!on && (printer.state === "none" || !printer.alone))}
        onChange={() => void toggle()}
      />
      {on && (
        <>
          <GlassTabs
            label="Quando imprimir"
            kind="radio"
            fill
            value={config.when}
            onSelect={(k) => onWhen(k as PrinterConfig["when"])}
            items={[
              { key: "new", label: "Quando chega" },
              { key: "accepted", label: "Quando eu aceito" },
            ]}
          />
          {printer.via === "windows" && <Startup board={team ? `/equipe/${team}` : "/painel/pedidos"} />}
          <Switch label={printer.via === "windows" ? "Não deixar o computador dormir" : "Manter a tela acesa"} description={printer.via === "windows" ? "Enquanto o painel estiver aberto. A tela pode apagar." : "Com a tela apagada, o Android para o painel e nada imprime."} checked={awake} onChange={() => store.set((a) => ({ ...a, awake: !awake }))} />
          <p className="rounded-[18px] bg-bg p-4 text-[13.5px] leading-snug text-fg-2">
            <b className="font-semibold text-ink">Deixe o painel aberto neste aparelho</b>, de preferência na tomada. {printer.via === "system" ? "Se a impressora estiver desligada, o pedido fica na fila do Windows e sai quando ela ligar: não precisa mandar de novo." : printer.via === "usb" ? "Se a impressora desligar ou o cabo sair, o pedido espera. Quando ela voltar, pode ser preciso tocar em Reconectar." : "Se a impressora desligar, o pedido espera e sai quando ela voltar."}
          </p>
          {!hasCopies(config) && <p className="text-[13.5px] font-medium text-danger">Nenhuma via escolhida: nada vai sair. Escolha em “O que imprimir”.</p>}
        </>
      )}
    </Card>
  );
}

/** Fica guardado no Vitraa Impressora, neste computador */
function Startup({ board }: { board: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let stop = false;
    // só pergunta ao programa o que o navegador já deixou: abrir a tela não pode disparar a pergunta dele
    void askQuietly()
      .then((ok) => (ok ? findWindowsApp() : null))
      .then(async (r) => {
        if (stop || !r?.ok) return;
        // a automática está ligada e a loja nunca mexeu nisto: já fica ligado, para o dia seguinte começar sozinho
        setOn(r.app.startup || (!r.app.chosen && (await setWindowsStartup(true, board))));
      });
    return () => {
      stop = true;
    };
  }, [board]);
  if (on === null) return null;
  const change = async () => {
    setOn(!on);
    if (await setWindowsStartup(!on, board)) return;
    setOn(on);
    toast.error("Não deu para guardar. Veja se o Vitraa Impressora está aberto neste computador.");
  };
  return <Switch label="Abrir os pedidos ao ligar o computador" description="O painel abre sozinho, já pronto para imprimir." checked={on} onChange={() => void change()} />;
}

/* ---------------------------------- papel ---------------------------------- */

const chip = (on: boolean) =>
  cn("inline-flex h-11 items-center justify-center rounded-full px-4 text-[14px] font-semibold tabular-nums transition-colors", on ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-hover");

function Paper({ config, onChange, onText }: { config: PrinterConfig; onChange: (c: PrinterConfig) => void; onText: (t: TextSize) => void }) {
  const roll = config.kind === "roll";
  const known = roll ? (ROLL_PRESETS as readonly number[]).includes(config.width) : LABEL_PRESETS.some(([w, h]) => w === config.width && h === config.height);
  const [custom, setCustom] = useState(false);
  const other = custom || !known;
  const pick = (width: number, height?: number) => {
    setCustom(false);
    onChange(withPaper(config, config.kind, width, height));
  };
  return (
    <Card>
      <SectionHead title="Papel" caption="O pedido se ajusta sozinho à medida escolhida." />
      <GlassTabs
        label="Tipo de papel"
        kind="radio"
        fill
        value={config.kind}
        onSelect={(k) => {
          if (k === config.kind) return;
          setCustom(false);
          onChange(k === "roll" ? withPaper(config, "roll", 58) : withPaper(config, "label", 60, 40));
        }}
        items={[
          { key: "roll", label: "Rolo contínuo" },
          { key: "label", label: "Etiqueta adesiva" },
        ]}
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Medida do papel">
        {roll
          ? ROLL_PRESETS.map((w) => (
              <button key={w} type="button" aria-pressed={!other && config.width === w} onClick={() => pick(w)} className={chip(!other && config.width === w)}>
                {w} mm
              </button>
            ))
          : LABEL_PRESETS.map(([w, h]) => (
              <button key={`${w}x${h}`} type="button" aria-pressed={!other && config.width === w && config.height === h} onClick={() => pick(w, h)} className={chip(!other && config.width === w && config.height === h)}>
                {w} × {h}
              </button>
            ))}
        <button type="button" aria-pressed={other} onClick={() => setCustom(true)} className={chip(other)}>
          Outra medida
        </button>
      </div>
      {other && (
        <div className="grid grid-cols-2 gap-3">
          <Mm label="Largura do papel" value={config.width} limits={LIMITS.width} onSave={(v) => onChange(withPaper(config, config.kind, v))} />
          {!roll && <Mm label="Altura da etiqueta" value={config.height} limits={LIMITS.height} onSave={(v) => onChange(withPaper(config, config.kind, config.width, v))} />}
        </div>
      )}
      <div className="grid gap-2">
        <p className="text-[13px] font-medium text-fg-2">Tamanho da letra</p>
        <GlassTabs label="Tamanho da letra" kind="radio" fill value={config.text} onSelect={(k) => onText(k as TextSize)} items={TEXTS} />
      </div>
    </Card>
  );
}

/** Campo de medida: aceita vírgula e só vale quando a pessoa termina de digitar */
function Mm({ label, value, limits, onSave, unit = "mm" }: { label: string; value: number; limits: readonly [number, number]; onSave: (v: number) => void; unit?: string }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const n = Number((text ?? "").replace(",", "."));
    if (text?.trim() && Number.isFinite(n)) onSave(Math.min(limits[1], Math.max(limits[0], n)));
    setText(null);
  };
  return (
    <label className="grid gap-1.5">
      <span className="text-[13px] font-medium text-fg-2">{label}</span>
      <span className="relative">
        <Input
          inputMode="decimal"
          value={text ?? String(value).replace(".", ",")}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="pr-12 tabular-nums"
        />
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[14px] text-fg-3">{unit}</span>
      </span>
      <span className="text-[12px] text-fg-3">
        De {limits[0]} a {limits[1]} {unit}
      </span>
    </label>
  );
}

/* ------------------------------- o que imprimir ------------------------------- */

function Contents({ config, save }: { config: PrinterConfig; save: (c: Partial<PrinterConfig>) => void }) {
  const [footer, setFooter] = useState<string | null>(null);
  const set = (k: CopyKind, n: number) => save({ copies: { ...config.copies, [k]: Math.min(COPIES_MAX, Math.max(0, n)) } });
  const round = "grid size-10 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-hover disabled:opacity-35 [&_svg]:size-4";
  return (
    <Card>
      <SectionHead title="O que imprimir" caption="Quantas de cada, por pedido." />
      <ul className="grid divide-y divide-line">
        {KINDS.map((k) => (
          <li key={k.key} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-semibold text-ink">{k.label}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{k.hint}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label={k.label}>
              <button type="button" className={round} disabled={config.copies[k.key] === 0} onClick={() => set(k.key, config.copies[k.key] - 1)} aria-label={`Menos: ${k.label}`}>
                <Minus />
              </button>
              <span className="w-6 text-center text-[16px] font-semibold tabular-nums text-ink" aria-live="polite">
                {config.copies[k.key]}
              </span>
              <button type="button" className={round} disabled={config.copies[k.key] === COPIES_MAX} onClick={() => set(k.key, config.copies[k.key] + 1)} aria-label={`Mais: ${k.label}`}>
                <Plus />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!hasCopies(config) && <p className="text-[13.5px] font-medium text-danger">Escolha pelo menos uma.</p>}
      <div className="grid gap-2 border-t border-line pt-4">
        <p className="text-[13px] font-medium text-fg-2">Mostrar no pedido completo</p>
        <div className="flex flex-wrap gap-2">
          {SHOW.map((s) => {
            const on = config.show[s.key];
            return (
              <button key={s.key} type="button" aria-pressed={on} onClick={() => save({ show: { ...config.show, [s.key]: !on } })} className={cn(chip(on), "gap-1.5 !px-3.5 !text-[13.5px]")}>
                {on && <Check className="size-3.5" strokeWidth={2.6} />}
                {s.label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="grid gap-1.5">
        <span className="text-[13px] font-medium text-fg-2">Recado no fim (opcional)</span>
        <Input
          maxLength={FOOTER_MAX}
          placeholder="Ex.: Obrigado pela preferência!"
          value={footer ?? config.footer}
          onChange={(e) => {
            setFooter(e.currentTarget.value);
            save({ footer: e.currentTarget.value });
          }}
          onBlur={() => setFooter(null)}
        />
      </label>
    </Card>
  );
}

/* --------------------------------- avançado --------------------------------- */

function Advanced({ config, save }: { config: PrinterConfig; save: (c: Partial<PrinterConfig>) => void }) {
  const roll = config.kind === "roll";
  const printer = usePrinter();
  // quem fala com ela é o driver: comando, avanço e corte se escolhem no Windows
  const system = printer.via === "system";
  return (
    <details className={cn(SURFACE, "group min-w-0 p-5 sm:p-6")}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">Saiu torto, cortado ou com símbolos?</span>
          <span className="mt-1 block text-[13.5px] leading-snug text-fg-2">Ajustes finos da impressora</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-fg-3 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-5 grid gap-5">
        {!system && <div className="grid gap-2">
          <p className="text-[13px] font-medium text-fg-2">Tipo de impressora</p>
          <GlassTabs
            label="Tipo de impressora"
            kind="radio"
            fill
            value={config.lang}
            onSelect={(k) => save({ lang: k as PrinterConfig["lang"] })}
            items={[
              { key: "escpos", label: "Cupom (ESC/POS)" },
              { key: "tspl", label: "Etiqueta (TSPL)" },
            ]}
          />
          <p className="text-[12.5px] leading-snug text-fg-3">Se saírem letras e símbolos sem sentido, troque aqui.</p>
        </div>}
        <div className="grid grid-cols-2 gap-3">
          <Mm label="Margem de cada lado" value={config.margin} limits={LIMITS.margin} onSave={(margin) => save({ margin })} />
          {system ? null : roll ? (
            <Mm label="Papel em branco no fim" value={config.feed} limits={LIMITS.feed} onSave={(feed) => save({ feed })} />
          ) : (
            <Mm label="Espaço entre etiquetas" value={config.gap} limits={LIMITS.gap} onSave={(gap) => save({ gap })} />
          )}
        </div>
        <div className="grid gap-2">
          <p className="text-[13px] font-medium text-fg-2">Resolução</p>
          <GlassTabs label="Resolução" kind="radio" fill value={String(config.dpi)} onSelect={(k) => save({ dpi: k === "300" ? 300 : 203 })} items={[{ key: "203", label: "203 dpi (comum)" }, { key: "300", label: "300 dpi" }]} />
          <p className="text-[12.5px] leading-snug text-fg-3">Se o pedido sair pequeno demais, ocupando só parte do papel, tente 300.</p>
        </div>
        {printer.via === "serial" && (
          <div className="grid gap-2">
            <p className="text-[13px] font-medium text-fg-2">Velocidade da porta serial</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Velocidade da porta serial">
              {BAUDS.map((b) => (
                <button key={b} type="button" aria-pressed={printer.baud === b} disabled={printer.state === "printing"} onClick={() => void setPrinterBaud(b)} className={chip(printer.baud === b)}>
                  {b}
                </button>
              ))}
            </div>
            <p className="text-[12.5px] leading-snug text-fg-3">Só muda algo com cabo serial. O número certo sai no autoteste: ligue a impressora segurando o botão de avanço.</p>
          </div>
        )}
        {system ? <p className="text-[12.5px] leading-snug text-fg-3">Corte e papel em branco no fim se escolhem no Windows, nas preferências da impressora.</p> : roll && <Switch label="Cortar o papel no fim" description="Só para impressora com guilhotina." checked={config.cut} onChange={() => save({ cut: !config.cut })} />}
      </div>
    </details>
  );
}

/* ---------------------------------- prévia ---------------------------------- */

/** altura (px) da prévia fechada no celular */
const PREVIEW_MAX = 560;

function Preview({ order, config, store, className }: { order: TicketOrder; config: PrinterConfig; store: TicketStore; className?: string }) {
  const main = KINDS.find((k) => config.copies[k.key] > 0)?.key ?? "full";
  const [picked, setPicked] = useState<CopyKind | null>(null);
  const kind = picked ?? main;
  const [pages, setPages] = useState<Page[]>([]);
  const { name, service, logoUrl, cnpj } = store;
  useEffect(() => {
    let stop = false;
    void orderPages(order, config, { name, service, logoUrl, cnpj }, kind).then((p) => {
      if (!stop) setPages(p);
    });
    return () => {
      stop = true;
    };
  }, [order, config, name, service, logoUrl, cnpj, kind]);
  const shown = pages.slice(0, 4);
  const [open, setOpen] = useState(false);
  // no celular a prévia começa pela metade; a altura sai da medida do papel, na mesma escala do desenho
  const scale = Math.min(5, 300 / config.width) / paperDots(config).mm;
  const long = shown.reduce((n, p) => n + p.height * scale + 36, 0) > PREVIEW_MAX;
  return (
    <section className={cn(SURFACE, "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-6", className)} aria-label="Prévia da impressão">
      <SectionHead title="Prévia" caption={`Papel de ${paperLabel(config)}, com um pedido de exemplo.`} />
      <GlassTabs label="Via" kind="radio" size="sm" fill value={kind} onSelect={(k) => setPicked(k as CopyKind)} items={KINDS.map((k) => ({ key: k.key, label: k.short }))} />
      <div className="relative overflow-hidden rounded-[20px] bg-sunken">
        <div className={cn("grid justify-items-center gap-3 p-4", long && "lg:max-h-[max(560px,calc(100dvh-260px))] lg:overflow-y-auto lg:pb-16", long && !open && "max-lg:max-h-[560px] max-lg:overflow-hidden")}>
          {shown.map((p, i) => (
            <Sheet key={i} page={p} config={config} />
          ))}
        </div>
        {long && <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-sunken to-transparent", open && "max-lg:hidden", !open && "max-lg:h-28")} />}
        {long && !open && (
          <button type="button" onClick={() => setOpen(true)} className="absolute bottom-4 left-1/2 inline-flex h-11 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink shadow-float lg:hidden">
            Ver comanda inteira <ChevronDown className="size-4" />
          </button>
        )}
      </div>
      {config.copies[kind] === 0 && <p className="text-[13px] leading-snug text-fg-2">Esta via está desligada em “O que imprimir”.</p>}
      {pages.length > shown.length && <p className="text-[13px] text-fg-2">E mais {pages.length - shown.length}.</p>}
    </section>
  );
}

function Sheet({ page, config }: { page: Page; config: PrinterConfig }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const p = paperDots(config);
  useEffect(() => {
    if (ref.current) drawPage(ref.current, page, p.mm);
  }, [page, p.mm]);
  const label = config.kind === "label";
  // papel desenhado na proporção real, sem passar da largura da tela
  const px = Math.min(5, 300 / config.width);
  const pct = (dots: number) => `${(dots / (config.width * p.mm)) * 100}%`;
  return (
    <div className={cn("max-w-full bg-white shadow-[0_2px_10px_rgb(0_0_0/.14)]", label ? "rounded-[6px]" : "rounded-[2px]")} style={{ width: config.width * px, padding: label ? `${pct(p.top)} ${pct(p.left)}` : `${pct(4 * p.mm)} ${pct(p.left)}` }}>
      <canvas ref={ref} width={page.width} height={page.height} className="block h-auto w-full" />
    </div>
  );
}
