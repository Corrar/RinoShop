"use client";

import { useSyncExternalStore } from "react";
import { createLocalStore } from "@/components/site/cart/local-store";
import type { Sheets } from "@/lib/printer/encode";
import type { PrinterHost, PrinterVia } from "@/lib/printer/models";
import { ASK_TSPL, PROBLEM_TEXT, askEscpos, readEscpos, readTspl, type Status } from "@/lib/printer/status";
import { APP_ERRORS, isPrinterWarning } from "@/lib/printer/windows-app";
import { printSheets } from "./system-print";
import { checkWindows, printOnWindows } from "./windows-client";

/**
 * Conexão com a impressora, uma por aparelho.
 * - Bluetooth comum (quase toda impressora térmica): Web Serial, no Chrome do Android 138+ e no computador;
 * - Bluetooth de baixa energia (BLE): Web Bluetooth;
 * - cabo USB: WebUSB, no Android (com adaptador OTG), no Mac e no ChromeOS. No Windows ele não deixa;
 * - Vitraa Impressora (windows-client.ts): no Windows, o nosso programa recebe os comandos e fala com o cabo;
 * - impressora do computador: a janela de impressão do sistema, que não aparece quando o painel abre pelo atalho.
 * A primeira escolha precisa de um toque do lojista; depois o navegador lembra a permissão.
 * A porta abre para imprimir e fecha sozinha: muita impressora barata derruba conexão parada.
 */

/* o TypeScript ainda não traz estes tipos */
type SerialPortLike = {
  writable: WritableStream<Uint8Array> | null;
  readable?: ReadableStream<Uint8Array> | null;
  getInfo?(): { bluetoothServiceClassId?: string | number };
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
};
type SerialLike = { requestPort(o?: object): Promise<SerialPortLike>; getPorts(): Promise<SerialPortLike[]> };
type GattChar = {
  uuid?: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithResponse(v: Uint8Array): Promise<void>;
  writeValueWithoutResponse(v: Uint8Array): Promise<void>;
};
type BleDevice = {
  name?: string;
  gatt?: { connected: boolean; connect(): Promise<{ getPrimaryServices(): Promise<{ getCharacteristics(): Promise<GattChar[]> }[]> }>; disconnect(): void };
  forget?(): Promise<void>;
};
type BluetoothLike = { requestDevice(o: object): Promise<BleDevice>; getDevices?(): Promise<BleDevice[]> };

type UsbAlternate = { alternateSetting: number; interfaceClass: number; interfaceProtocol?: number; endpoints: { endpointNumber: number; direction: "in" | "out"; type: string }[] };
type UsbDevice = {
  productName?: string;
  opened: boolean;
  configuration: { interfaces: { interfaceNumber: number; alternates: UsbAlternate[] }[] } | null;
  open(): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
  selectConfiguration(n: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  selectAlternateInterface(n: number, alternate: number): Promise<void>;
  clearHalt?(direction: "in" | "out", endpoint: number): Promise<void>;
  transferOut(endpoint: number, data: Uint8Array): Promise<{ status: string }>;
  transferIn(endpoint: number, length: number): Promise<{ status: string; data?: DataView }>;
};
type UsbLike = EventTarget & { requestDevice(o: object): Promise<UsbDevice>; getDevices(): Promise<UsbDevice[]> };

const nav = () => navigator as Navigator & { serial?: SerialLike; bluetooth?: BluetoothLike; usb?: UsbLike };
const serial = () => (typeof navigator === "undefined" ? undefined : nav().serial);
const bluetooth = () => (typeof navigator === "undefined" ? undefined : nav().bluetooth);
const usbApi = () => (typeof navigator === "undefined" ? undefined : nav().usb);

/** serviços de impressão das marcas mais comuns: o navegador só mostra o que for pedido antes */
const BLE_SERVICES = [0x18f0, 0xff00, 0xffe0, 0xfee7, 0xffb0, "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "0000ae30-0000-1000-8000-00805f9b34fb"];

/** Classe de impressora do USB; algumas das mais baratas se apresentam com a do fabricante */
const USB_PRINTER = 0x07;
const USB_VENDOR = 0xff;
export type { PrinterVia };
const VIAS: readonly unknown[] = ["serial", "ble", "usb", "windows", "system"] satisfies PrinterVia[];
const NAMELESS: Record<PrinterVia, string> = { serial: "Impressora Bluetooth", ble: "Impressora Bluetooth", usb: "Impressora USB", windows: "Impressora do computador", system: "Impressora do computador" };
/** O navegador não abriu a lista dele */
export const noList = (via: PrinterVia | null) => (via === "system" || via === "windows" ? "Não deu para conectar. Tente de novo." : `Não deu para abrir a lista de impressoras. ${via === "usb" ? "Confira o cabo USB" : "Ligue o Bluetooth do aparelho"} e tente de novo.`);
/** Só importa no cabo serial de verdade: Bluetooth e porta virtual aceitam qualquer uma */
export const BAUDS = [9600, 19200, 38400, 57600, 115200] as const;
const BAUD = 9600;
/** Bluetooth comum de impressora (SPP). Pedir por ele faz o Chrome conferir se o Bluetooth está ligado e permitido */
const SPP = "00001101-0000-1000-8000-00805f9b34fb";
const SPP_ONLY = { filters: [{ bluetoothServiceClassId: SPP }], allowedBluetoothServiceClassIds: [SPP] };

/** `name`: como o navegador chama o aparelho (é por ele que o BLE volta) · `model`: o que a loja escolheu na lista */
type Saved = { via: PrinterVia; name: string; model?: string; /** no Windows: qual das impressoras do computador */ target?: string; /** velocidade da porta serial, quando não é a comum */ baud?: number; /** muda a cada troca: é o que avisa as outras abas quando a nova é igual à antiga */ mark?: number } | null;

const savedStore = createLocalStore<Saved>("vitraa:impressora:aparelho", null, (v) => {
  const r = v as { via?: unknown; name?: unknown; model?: unknown; target?: unknown; baud?: unknown } | null;
  if (r?.via === "windows" && !(typeof r.target === "string" && r.target)) return null;
  return r && VIAS.includes(r.via) ? { via: r.via as PrinterVia, name: typeof r.name === "string" && r.name ? r.name.slice(0, 60) : NAMELESS[r.via as PrinterVia], ...(typeof r.model === "string" && r.model ? { model: r.model.slice(0, 60) } : {}), ...(typeof r.target === "string" && r.target ? { target: r.target.slice(0, 300) } : {}), ...((BAUDS as readonly unknown[]).includes(r.baud) && r.baud !== BAUD ? { baud: r.baud as number } : {}) } : null;
});

/**
 * O que se descobriu dela com o uso. `talks`: já respondeu direito como está, dá para perguntar antes de cada pedido ·
 * `ok`: a loja viu o teste no papel e disse que saiu certo · `silent`: na impressora do computador, sai sem abrir janela. Fica fora de `savedStore` porque gravar lá avisa as outras
 * abas de que a impressora mudou, e a que estivesse imprimindo cortaria o pedido no meio.
 */
type Known = { talks?: boolean; ok?: boolean; silent?: boolean };
const knownStore = createLocalStore<Known>("vitraa:impressora:conferida", {}, (v) => {
  const r = v as { talks?: unknown; ok?: unknown; silent?: unknown } | null;
  return { ...(r?.talks === true ? { talks: true } : {}), ...(r?.ok === true ? { ok: true } : {}), ...(r?.silent === true ? { silent: true } : {}) };
});

export type PrinterStatus = {
  /** none: nunca conectou · ready: pronta · lost: já conectou, mas precisa de um toque para voltar · printing · error */
  state: "none" | "ready" | "lost" | "printing" | "error";
  name: string | null;
  error: string | null;
  /** como ela foi conectada: reconectar abre a mesma lista */
  via: PrinterVia | null;
  /** modelo escolhido na lista (id em lib/printer/models); null = conectou sem escolher */
  model: string | null;
  baud: number;
  /** porta com fio: só nela a velocidade conta */
  cable: boolean;
  /** a loja conferiu o teste no papel */
  ok: boolean;
  /** imprime sem ninguém tocar em nada. Só a do computador, aberta sem o atalho, não faz isso: abre uma janela por pedido */
  alone: boolean;
  /** ela mesma avisou o que tem (sem papel, tampa aberta): nada foi enviado */
  blocked: boolean;
  /** o papel está acabando */
  low: boolean;
  /** o último ficou na fila do Windows: sai quando a impressora voltar, sem mandar de novo */
  queued: boolean;
  /** o que o Vitraa Impressora respondeu (palavra de APP_ERRORS) */
  code: string | null;
  /** no Windows: qual das impressoras do computador */
  target: string | null;
};
const NONE: PrinterStatus = { state: "none", name: null, error: null, via: null, model: null, baud: BAUD, cable: false, ok: false, alone: true, blocked: false, low: false, queued: false, code: null, target: null };
let status: PrinterStatus = NONE;
let port: SerialPortLike | null = null;
let device: BleDevice | null = null;
let usb: UsbDevice | null = null;
/** tem por onde imprimir agora */
const linked = () => Boolean(port || device || usb) || ["system", "windows"].includes(savedStore.get()?.via ?? "");
let low = false;
let queued = false;
let restoring: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(state: PrinterStatus["state"], error: string | null = null, blocked = false, code: string | null = null) {
  const saved = savedStore.get();
  status = saved ? { state, name: saved.name, error, via: saved.via, model: saved.model ?? null, baud: saved.baud ?? BAUD, cable: Boolean(port?.getInfo) && !port?.getInfo?.().bluetoothServiceClassId, ok: knownStore.get().ok === true, alone: saved.via !== "system" || knownStore.get().silent === true, blocked, low, queued, code, target: saved.target ?? null } : { ...NONE, error };
  listeners.forEach((l) => l());
}

/** tablet com "site para computador" ligado não diz Android no nome do navegador, mas o processador entrega */
const onAndroid = () => /android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 0 && /linux (arm|aarch)/i.test(navigator.platform));
export type PrinterSupport = { serial: boolean; ble: boolean; usb: boolean; /** Windows: pelo Vitraa Impressora, que a loja instala daqui */ windows: boolean; /** Windows: pelo driver, na janela do sistema */ system: boolean; host: PrinterHost };
export const printerSupport = (): PrinterSupport => {
  const has = { serial: Boolean(serial()), ble: Boolean(bluetooth()), usb: Boolean(usbApi()) };
  const none = !has.serial && !has.ble && !has.usb;
  const windows = !none && /windows/i.test(navigator.userAgent);
  return { ...has, windows, system: windows, host: none ? "none" : onAndroid() ? "android" : "pc" };
};

/**
 * Recupera a impressora já permitida (sem perguntar nada). Não achou agora, tenta de novo na próxima
 * chamada: o Bluetooth pode ter ligado depois de a página abrir.
 */
export function restorePrinter(): Promise<void> {
  if (port || device || usb) return Promise.resolve();
  return (restoring ??= (async () => {
    const saved = savedStore.get();
    if (!saved) return;
    try {
      if (saved.via === "serial") port = (await serial()?.getPorts())?.at(-1) ?? null;
      else if (saved.via === "usb") {
        const allowed = (await usbApi()?.getDevices()) ?? [];
        usb = allowed.find((d) => d.productName === saved.name) ?? allowed.at(-1) ?? null;
      } else if (saved.via === "ble") device = (await bluetooth()?.getDevices?.())?.find((d) => d.name === saved.name) ?? null;
    } catch {
      /* permissão retirada: cai no "toque para reconectar" */
    }
    if (linked()) {
      if (status.state === "none" || status.state === "lost") set("ready");
    } else if (status.state !== "lost") set("lost");
  })().finally(() => {
    restoring = null;
  }));
}

/** trocaram ou tiraram a impressora em outra aba: a conexão desta não vale mais */
function changedElsewhere() {
  turn++;
  dropOpening?.();
  port = device = usb = null;
  low = queued = false;
  status = NONE;
  void closeNow().then(() => {
    if (savedStore.get()) return restorePrinter();
    set("none");
  });
}

/** Cabo de volta: quem tem número de série volta sozinha; as outras, o Chrome pede para escolher de novo */
const plugged = () => {
  if (savedStore.get()?.via === "usb" && !usb) void restorePrinter();
};
const unplugged = (e: Event) => {
  if (!usb || (e as Event & { device?: unknown }).device !== usb) return;
  usb = null;
  void closeNow(false).then(restorePrinter);
};

let offStorage: (() => void) | null = null;
export const watchPrinter = (l: () => void) => {
  listeners.add(l);
  if (!offStorage) {
    const onStorage = (e: StorageEvent) => {
      if (e.key === savedStore.key) changedElsewhere();
      else if (e.key === knownStore.key) set(status.state, status.error, status.blocked);
    };
    window.addEventListener("storage", onStorage);
    const api = usbApi();
    api?.addEventListener?.("connect", plugged);
    api?.addEventListener?.("disconnect", unplugged);
    offStorage = () => {
      window.removeEventListener("storage", onStorage);
      api?.removeEventListener?.("connect", plugged);
      api?.removeEventListener?.("disconnect", unplugged);
    };
  }
  void restorePrinter();
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    offStorage?.();
    offStorage = null;
  };
};
export const printerNow = () => status;
const onServer = () => NONE;
export const usePrinter = (): PrinterStatus => useSyncExternalStore(watchPrinter, printerNow, onServer);

/** Muda quando a impressora muda: comanda montada para a antiga não vai para a nova */
let turn = 0;
export const printerTurn = () => turn;
const SWAPPED = "A impressora foi trocada. Imprima de novo.";
let dropOpening: (() => void) | null = null;

/** Espera acabar o que está na fila desta aba: papel saindo ou troca de impressora */
export const printerSettled = (): Promise<unknown> => queue;

/** Roda quando não há papel saindo, nesta aba nem nas outras deste aparelho */
function quiet(f: () => Promise<void>): Promise<void> {
  const job = queue.then(() => (navigator.locks ? navigator.locks.request(LOCK, f) : f()) as Promise<void>);
  queue = job.catch(() => {});
  return job;
}

/**
 * Abre a lista de aparelhos do navegador. Precisa vir de um toque. false = a pessoa fechou a lista.
 * `pick`: o modelo escolhido (null = um que não está na lista). Sem ele é só reconectar: o modelo continua o mesmo.
 * `target`: no Windows, a impressora escolhida entre as que o programa achou (não há lista do navegador).
 * `apply` acerta o papel da impressora nova; roda junto da troca, para nenhum pedido sair com o papel da antiga.
 */
export async function choosePrinter(via: PrinterVia, pick?: string | null, apply?: () => void, target?: { id: string; name: string }): Promise<boolean> {
  let nextPort: SerialPortLike | null = null;
  let nextDevice: BleDevice | null = null;
  let nextUsb: UsbDevice | null = null;
  try {
    if (via === "serial") nextPort = await serial()!.requestPort(...(onAndroid() ? [SPP_ONLY] : []));
    else if (via === "usb") nextUsb = await usbApi()!.requestDevice({ filters: [{ classCode: USB_PRINTER }, ...(onAndroid() ? [{ classCode: USB_VENDOR }] : [])] });
    else if (via === "ble") nextDevice = await bluetooth()!.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
  } catch (e) {
    if (e instanceof DOMException && (e.name === "NotFoundError" || e.name === "AbortError")) return false;
    throw e;
  }
  if (via === "windows" && !target) return true;
  const changed = port !== nextPort || device !== nextDevice || usb !== nextUsb || savedStore.get()?.via !== via || savedStore.get()?.target !== target?.id;
  // quem esperava a antiga voltar desiste já; quem está com papel saindo termina antes
  turn++;
  if (changed) dropOpening?.();
  await quiet(async () => {
    await closeNow();
    // uma impressora por aparelho: a permissão das antigas sai, para a volta não escolher a errada
    const ports = (await serial()?.getPorts().catch(() => [])) ?? [];
    const devices = (await bluetooth()?.getDevices?.().catch(() => [])) ?? [];
    for (const p of new Set([...ports, port])) if (p && p !== nextPort) await p.forget?.().catch(() => {});
    for (const d of new Set([...devices, device])) if (d && d !== nextDevice) await d.forget?.().catch(() => {});
    for (const u of new Set([...((await usbApi()?.getDevices().catch(() => [])) ?? []), usb])) if (u && u !== nextUsb) await u.forget?.().catch(() => {});
    // a imagem cortada ficou na outra impressora
    if (changed && (port || device || usb)) cutShort.set(false);
    port = nextPort;
    device = nextDevice;
    usb = nextUsb;
    if (changed) low = queued = false;
    apply?.();
    const old = savedStore.get();
    const model = pick === undefined ? old?.model : pick;
    const baud = pick === undefined ? old?.baud : undefined;
    // só reconectou: o que se sabe dela continua valendo
    if (pick !== undefined) knownStore.set({});
    savedStore.set({ via, name: target?.name || nextDevice?.name || nextUsb?.productName || NAMELESS[via], ...(target ? { target: target.id } : {}), ...(model ? { model } : {}), ...(baud ? { baud } : {}), mark: Math.random() });
    turn++;
    set("ready");
  });
  return true;
}

/** Velocidade da porta serial: vale na próxima abertura */
export const setPrinterBaud = (baud: number) =>
  quiet(async () => {
    const saved = savedStore.get();
    if (!saved) return;
    await closeNow();
    savedStore.set({ ...saved, baud });
    set(status.state === "error" ? "ready" : status.state);
  });

/**
 * A loja olhou o papel do teste e disse que saiu certo (ou que não). `forced`: saiu certo com ela dizendo que estava
 * sem papel ou aberta. O aviso é falso: para de perguntar, senão todo pedido ficaria preso nele.
 */
export function printerChecked(ok: boolean, forced = false) {
  const known = knownStore.get();
  if (!savedStore.get() || (Boolean(known.ok) === ok && !(forced && known.talks))) return;
  knownStore.set({ ...(known.talks && !forced ? { talks: true } : {}), ...(ok ? { ok: true } : {}), ...(known.silent ? { silent: true } : {}) });
  set(status.state, status.error, status.blocked);
}

/** Impressora do computador: a loja viu se o teste saiu direto ou se abriu uma janela */
export function printerSilent(yes: boolean) {
  if (savedStore.get()?.via !== "system") return;
  knownStore.set((k) => ({ ...(k.ok ? { ok: true } : {}), ...(yes ? { silent: true } : {}) }));
  set(status.state, status.error, status.blocked);
}

export async function forgetPrinter() {
  turn++;
  dropOpening?.();
  const [oldPort, oldDevice, oldUsb] = [port, device, usb];
  port = device = usb = null;
  savedStore.remove();
  knownStore.remove();
  set("none");
  await closeNow();
  await oldPort?.forget?.().catch(() => {});
  await oldDevice?.forget?.().catch(() => {});
  await oldUsb?.forget?.().catch(() => {});
}

/* -------------------------------- impressão -------------------------------- */

export class PrinterError extends Error {
  /** parte do pedido já tinha ido para a impressora: repetir sozinho poderia imprimir em dobro */
  constructor(
    message: string,
    readonly partial = false,
    /** trocaram a impressora antes de sair: a comanda precisa ser montada de novo */
    readonly swapped = false,
    /** a própria impressora avisou o problema, e nada foi enviado */
    readonly blocked = false,
    /** depende da pessoa: tentar de novo em seguida não muda nada */
    readonly final = false,
    /** o que o Vitraa Impressora respondeu */
    readonly code: string | null = null,
  ) {
    super(message);
  }
}
const RECONNECT = "Toque em Reconectar para a impressora voltar.";
const OFFLINE = "A impressora não respondeu. Veja se ela está ligada, com papel, perto do aparelho e sem outro celular conectado nela.";
const OFFLINE_USB = "A impressora não respondeu. Veja se ela está ligada, com papel e com o cabo USB bem encaixado dos dois lados.";
const USB_TAKEN = "Outro programa ou outra aba está usando a impressora. Feche, tire o cabo USB e ligue de novo.";
const USB_PERMIT = "O Android não deu permissão para usar a impressora. Tente de novo e toque em Permitir.";
const OFFLINE_SYSTEM = "O navegador não conseguiu imprimir. No Windows, veja se a impressora está ligada e como padrão, e tente de novo.";
const offline = () => ({ usb: OFFLINE_USB, windows: APP_ERRORS.interno, system: OFFLINE_SYSTEM, serial: OFFLINE, ble: OFFLINE })[savedStore.get()?.via ?? "serial"];
const BUSY = "A impressora ainda está presa na impressão anterior. Veja se tem papel. Se ela não voltar, desligue e ligue.";

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((ok, fail) => {
    const id = window.setTimeout(() => fail(new PrinterError(offline())), ms);
    p.then(ok, fail).finally(() => window.clearTimeout(id));
  });
}

/** Canal de impressão dos módulos mais comuns. A impressora costuma ter outros que aceitam o envio e não imprimem nada */
const BLE_PRINTS = ["00002af1-", "49535343-8841-", "bef8d6c9-", "0000ff02-"];
const bleRank = (c: GattChar) => {
  const i = BLE_PRINTS.findIndex((u) => c.uuid?.startsWith(u));
  return i < 0 ? BLE_PRINTS.length : i;
};

/** `flush`: espera sair o que já foi enviado; sem ele (falha), descarta e fecha */
type Open = {
  write: (part: Uint8Array) => Promise<void>;
  size: number;
  /** uma parte que não terminou pode ter entrado em pedaços: só a impressora sabe quanto */
  cuts?: boolean;
  close: (flush: boolean) => Promise<void>;
  /** espera o navegador entregar o fim do pedido: até aqui ele só está na memória dele */
  flush?: () => Promise<void>;
  /** pergunta e espera um byte. null = não respondeu */
  ask?: (question: Uint8Array) => Promise<number | null>;
};
let open: Open | null = null;
/** velocidade com que a conexão foi aberta */
let openBaud = BAUD;
let idle: number | undefined;
/** o que já foi enviado ainda está saindo no papel: espera antes de desligar */
const IDLE_MS = 20_000;

/** fechamento em andamento: abrir a mesma porta antes de ele acabar daria erro */
let closing: Promise<void> = Promise.resolve();

function closeNow(flush = true): Promise<void> {
  window.clearTimeout(idle);
  const o = open;
  open = null;
  if (o) closing = o.close(flush).catch(() => {});
  return closing;
}

/* Outra aba deste aparelho pode estar segurando a conexão: pede para ela soltar */
let channel: BroadcastChannel | null = null;
function askToRelease() {
  if (typeof BroadcastChannel === "undefined") return;
  if (!channel) {
    channel = new BroadcastChannel("vitraa-impressora");
    channel.onmessage = () => void closeNow();
  }
  channel.postMessage("solta");
}

const ANSWER_MS = 1500;

/**
 * Ouve as respostas da impressora, uma leitura só por conexão. Não respondeu uma vez, não se pergunta mais até
 * reconectar: a resposta atrasada de uma pergunta passaria por resposta da seguinte.
 */
type Reader = { read(): Promise<{ value?: Uint8Array; done: boolean }>; cancel(): Promise<void>; releaseLock(): void };
function listen(getReader: () => Reader | null) {
  let reader: Reader | null = null;
  let mute = false;
  let got: ((b: number | null) => void) | null = null;
  const start = () => {
    try {
      reader = getReader();
    } catch {
      /* outra leitura aberta: segue sem ouvir */
    }
    const mine = reader;
    if (!mine) return false;
    void (async () => {
      try {
        for (;;) {
          const { value, done } = await mine.read();
          if (done) break;
          // o que chega sem pergunta (desenho que parece um comando) não interessa
          if (value?.length) got?.(value[0]);
        }
      } catch {
        /* a conexão caiu: quem escreve descobre */
      }
      mute = true;
      got?.(null);
    })();
    return true;
  };
  return {
    ready: () => !mute && (reader !== null || start()),
    /** já está ouvindo quando a pergunta sai: a resposta pode chegar antes de o envio terminar */
    after: async (send: () => Promise<void>) => {
      let id: number | undefined;
      const answer = new Promise<number | null>((ok) => {
        got = (b) => {
          window.clearTimeout(id);
          got = null;
          ok(b);
        };
      });
      await send();
      if (got)
        id = window.setTimeout(() => {
          mute = true;
          got?.(null);
        }, ANSWER_MS);
      return answer;
    },
    stop: async () => {
      mute = true;
      if (!reader) return;
      await Promise.race([reader.cancel().catch(() => {}), wait(1000)]);
      try {
        reader.releaseLock();
      } catch {
        /* leitura ainda pendurada: a porta fecha do mesmo jeito */
      }
    },
  };
}

/** Como ela está agora. null = não sei. A segunda pergunta só vai para quem respondeu a primeira */
async function askStatus(o: Open, escpos: boolean): Promise<Status | null> {
  if (!o.ask) return null;
  const ask = (q: Uint8Array) => within(o.ask!(q), 15_000);
  if (!escpos) return readTspl(await ask(ASK_TSPL));
  const general = await ask(askEscpos(1));
  return readEscpos(general, null, null) && readEscpos(general, await ask(askEscpos(2)), await ask(askEscpos(4)));
}

async function openSerial(p: SerialPortLike, baud: number): Promise<Open> {
  // sobrou aberta sem dono (uma tentativa que demorou demais): fecha antes de abrir de novo
  if (p.writable) await p.close().catch(() => {});
  const opening = p.open({ baudRate: baud });
  try {
    await within(opening, 20_000);
  } catch (e) {
    opening.then(() => p.close()).catch(() => {});
    throw e;
  }
  let writer = p.writable?.getWriter();
  if (!writer) {
    await p.close().catch(() => {});
    throw new PrinterError(OFFLINE);
  }
  const ear = listen(() => (p.readable?.getReader() as Reader | undefined) ?? null);
  return {
    size: 1024,
    write: (part) => writer!.write(part),
    flush: async () => {
      await writer!.close();
      const next = p.writable?.getWriter();
      if (!next) throw new PrinterError(OFFLINE);
      writer = next;
    },
    ask: async (question) => {
      if (!ear.ready()) return null;
      return ear.after(() => writer!.write(question));
    },
    close: async (flush) => {
      await ear.stop();
      // impressora sumida: a escrita presa não pode segurar o fechamento
      if (flush) await Promise.race([writer!.close().catch(() => {}), wait(3000)]);
      else await Promise.race([writer!.abort().catch(() => {}), wait(1500)]);
      writer!.releaseLock();
      await Promise.race([p.close().catch(() => {}), wait(3000)]);
    },
  };
}

/** Por onde a impressora recebe (e, se houver, responde). A classe de impressora vem antes da do fabricante */
function usbPath(d: UsbDevice) {
  const paths = (d.configuration?.interfaces ?? []).flatMap((i) =>
    i.alternates.flatMap((a) => {
      const end = (direction: "in" | "out") => a.endpoints.find((e) => e.type === "bulk" && e.direction === direction)?.endpointNumber;
      const out = end("out");
      const rank = a.interfaceClass === USB_PRINTER ? (a.interfaceProtocol === 4 ? 2 : 0) : a.interfaceClass === USB_VENDOR ? 1 : 3;
      return out === undefined || rank === 3 ? [] : [{ number: i.interfaceNumber, alternate: a.alternateSetting, out, back: end("in"), rank }];
    }),
  );
  return paths.sort((a, b) => a.rank - b.rank || a.alternate - b.alternate)[0] ?? null;
}

/** A janela de permissão do Android que ainda não teve resposta */
let asking: { device: UsbDevice; opening: Promise<void> } | null = null;

async function openUsb(d: UsbDevice): Promise<Open> {
  // sobrou aberta sem dono (uma tentativa que demorou demais)
  if (d.opened) await d.close().catch(() => {});
  // na primeira vez o Android pergunta se o Chrome pode usar a impressora: a pessoa precisa de tempo para ler.
  // Ninguém respondeu? A pergunta continua na tela, e a próxima tentativa espera por ela em vez de abrir outra
  const opening = asking?.device === d ? asking.opening : d.open();
  const mine = (asking = { device: d, opening });
  let answered = false;
  opening
    .catch(() => {})
    .then(() => {
      answered = true;
      if (asking === mine) asking = null;
    });
  const phone = /Android/i.test(navigator.userAgent);
  try {
    await within(opening, 45_000).catch((e: unknown) => {
      if (phone && (!answered || (e instanceof DOMException && e.name === "SecurityError"))) throw new PrinterError(USB_PERMIT, false, false, false, true);
      throw e;
    });
    if (!d.configuration) await within(d.selectConfiguration(1), 10_000);
    const path = usbPath(d);
    if (!path) throw new PrinterError("Este aparelho não aceita impressão pelo cabo. Confira se escolheu a impressora na lista.");
    await within(d.claimInterface(path.number), 10_000);
    if (path.alternate) await within(d.selectAlternateInterface(path.number, path.alternate), 10_000);
    const { out, back } = path;
    const ear = listen(() =>
      back === undefined
        ? null
        : {
            read: async () => {
              const r = await d.transferIn(back, 64);
              if (r.status !== "ok" || !r.data) return { done: true };
              const value = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
              // tem impressora que responde vazio sem parar
              if (!value.length) await wait(100);
              return { value, done: false };
            },
            cancel: async () => {},
            releaseLock: () => {},
          },
    );
    // só termina quando a impressora recebeu: sem papel, fica esperando, e o prazo de quem chama corta
    const write = async (part: Uint8Array) => {
      const { status } = await d.transferOut(out, part);
      if (status === "ok") return;
      if (status === "stall") await d.clearHalt?.("out", out).catch(() => {});
      throw new PrinterError(OFFLINE_USB);
    };
    return {
      // pequenas: a que parou no meio não conta como enviada, e pouco papel sai sem se saber
      size: 1024,
      cuts: true,
      write,
      ask: async (question) => (ear.ready() ? ear.after(() => write(question)) : null),
      close: async () => {
        await ear.stop();
        await Promise.race([d.close().catch(() => {}), wait(3000)]);
      },
    };
  } catch (e) {
    // abriu depois de ninguém mais querer (a não ser que outra tentativa já esteja esperando por ela)
    opening.then(() => (asking && asking !== mine ? undefined : d.close())).catch(() => {});
    throw e instanceof DOMException && (e.name === "SecurityError" || e.name === "NetworkError" || e.name === "InvalidStateError") ? new PrinterError(USB_TAKEN) : e;
  }
}

async function openBle(d: BleDevice): Promise<Open> {
  if (!d.gatt) throw new PrinterError(OFFLINE);
  const server = await within(d.gatt.connect(), 20_000);
  const found: GattChar[] = [];
  for (const s of await within(server.getPrimaryServices(), 15_000)) found.push(...(await s.getCharacteristics().catch(() => [])).filter((c) => c.properties.write || c.properties.writeWithoutResponse));
  const c = found.sort((a, b) => bleRank(a) - bleRank(b))[0];
  if (c)
    return {
      size: 180,
      write: async (part) => {
        if (c.properties.write) return c.writeValueWithResponse(part);
        await c.writeValueWithoutResponse(part);
        await wait(8); // sem confirmação: dá tempo de a impressora esvaziar a memória
      },
      close: async () => d.gatt?.disconnect(),
    };
  d.gatt.disconnect();
  throw new PrinterError("Este aparelho não aceita impressão pelo navegador. Confira se escolheu a impressora na lista.");
}

const connect = (baud: number) => (port ? openSerial(port, baud) : device ? openBle(device) : usb ? openUsb(usb) : Promise.reject(new PrinterError("Toque em Reconectar para escolher a impressora de novo.")));

/**
 * Parou no meio de uma imagem: a impressora ainda espera o resto dela antes do próximo comando.
 * Fica no aparelho porque recarregar ou fechar a página também corta.
 */
const cutShort = createLocalStore<boolean>("vitraa:impressora:cortou", false, (v) => v === true);
const ESC = 0x1b;
/** cabe uma faixa inteira da imagem (encode.ts) na impressora mais larga; zero é papel em branco */
const FILL = new Uint8Array(128 * 156);

/** conecta, a não ser que troquem de impressora no meio: a velha, desligada, não segura a troca */
async function connectNow(baud: number): Promise<Open> {
  const opening = connect(baud);
  try {
    return await Promise.race([opening, new Promise<never>((_, fail) => (dropOpening = () => fail(new PrinterError(SWAPPED, false, true))))]);
  } catch (e) {
    // abriu depois de ninguém mais querer
    opening.then((o) => o.close(false)).catch(() => {});
    throw e;
  } finally {
    dropOpening = null;
  }
}

async function send(bytes: Uint8Array, at: number, { begin, probe, force, baud = savedStore.get()?.baud ?? BAUD }: Pick<SendOptions, "begin" | "probe" | "force" | "baud">) {
  window.clearTimeout(idle);
  // ficou aberta na velocidade de um teste (ou na de antes dele)
  if (port && open && openBaud !== baud) void closeNow();
  await closing;
  if (!open) askToRelease();
  let sent = 0;
  for (let attempt = 0; ; attempt++) {
    let started = false;
    let cuts = false;
    try {
      if (!open) {
        open = await connectNow(baud);
        openBaud = baud;
      }
      if (at !== turn) throw new PrinterError(SWAPPED, false, true);
      const escpos = bytes[0] === ESC;
      if (cutShort.get() && escpos) await write(open, FILL);
      const asks = !force && (probe ?? knownStore.get().talks === true);
      if (asks) {
        const now = await askStatus(open, escpos);
        low = now?.low ?? false;
        if (now?.problem) throw new PrinterError(PROBLEM_TEXT[now.problem], false, false, true);
        if (now && !knownStore.get().talks) knownStore.set((k) => ({ ...k, talks: true }));
        if (at !== turn) throw new PrinterError(SWAPPED, false, true);
      }
      started = true;
      cuts = open.cuts ?? false;
      begin?.();
      cutShort.set(true);
      await write(open, bytes, (n) => (sent = n));
      if (open.flush) await within(open.flush(), 15_000);
      cutShort.set(false);
      // o rolo pode ter acabado no meio, e só ela sabe
      if (asks && knownStore.get().talks) {
        const after = await askStatus(open, escpos).catch(() => null);
        low = after?.low ?? low;
        if (after?.problem === "paper") throw new PrinterError("Acabou o papel durante a impressão.", true);
      }
      idle = window.setTimeout(() => void closeNow(), IDLE_MS);
      return;
    } catch (e) {
      if (e instanceof PrinterError && e.blocked) {
        // a conexão está boa; quem está sem papel é ela
        idle = window.setTimeout(() => void closeNow(), IDLE_MS);
        throw e;
      }
      await closeNow(false);
      if (sent > 0) throw new PrinterError("A impressão parou no meio. Veja se acabou o papel.", true);
      // pelo cabo USB a impressora fica com o que coube da parte que não terminou: pode estar no meio da imagem
      if (started && !cuts) cutShort.set(false);
      if (e instanceof PrinterError && e.final) throw e;
      // conexão guardada que caiu, ou ainda presa em outra aba: mais uma chance. Com papel já saindo, não
      if (attempt > 0 || at !== turn) throw e instanceof DOMException && e.name === "InvalidStateError" ? new PrinterError(BUSY) : e;
      await wait(1200);
      if (at !== turn) throw new PrinterError(SWAPPED, false, true);
      // desligou e ligou de novo, ou outra aba trocou: o navegador passa a dar outra porta, e a que estava aqui não abre mais
      if (port) {
        port = null;
        await restorePrinter();
        if (!port) throw new PrinterError(RECONNECT);
      }
      if (savedStore.get()?.via === "usb") {
        usb = null;
        await restorePrinter();
        if (!usb) throw new PrinterError(RECONNECT);
      }
    }
  }
}

/** No Windows: o programa recebe tudo de uma vez, imprime e responde como foi */
async function sendWindows(bytes: Uint8Array, { begin, probe, force }: Pick<SendOptions, "begin" | "probe" | "force">) {
  begin?.();
  const r = await printOnWindows(savedStore.get()?.target ?? "", bytes, !force && (probe ?? knownStore.get().talks === true));
  queued = r.queued;
  if (r.error !== null) throw new PrinterError(APP_ERRORS[r.error] ?? APP_ERRORS.interno, r.partial, false, isPrinterWarning(r.error), false, r.error);
  if (r.talks && !knownStore.get().talks) knownStore.set((k) => ({ ...k, talks: true }));
}

/** A fila do Windows andou ou parou: o aviso acompanha. `awake` segura o computador acordado */
export async function refreshWindows(awake: boolean) {
  const n = await checkWindows(awake);
  if (n === null || savedStore.get()?.via !== "windows" || queued === n > 0) return;
  queued = n > 0;
  set(status.state, status.error, status.blocked, status.code);
}

async function write(o: Open, bytes: Uint8Array, onSent?: (n: number) => void) {
  for (let at = 0; at < bytes.length; at += o.size) {
    await within(o.write(bytes.slice(at, at + o.size)), 15_000);
    onSent?.(Math.min(bytes.length, at + o.size));
  }
}

let queue: Promise<unknown> = Promise.resolve();
const LOCK = "vitraa-impressora";

/** Espera a impressora ficar livre, nesta aba e nas outras deste aparelho (a que fechou no meio também solta) */
export const whenFree = (f: () => void): Promise<unknown> => (navigator.locks ? navigator.locks.request(LOCK, { mode: "shared" }, () => f()) : queue.then(f));

/**
 * Entra na fila (um de cada vez, também entre abas abertas no mesmo aparelho). `skip` é perguntado
 * na hora de enviar: outra aba pode ter impresso enquanto este esperava. false = foi pulado.
 * `turn`: de quando a comanda foi montada (printerTurn). Trocaram a impressora depois? Não sai: é papel e comando da outra.
 * `begin` roda logo antes do primeiro byte: dali em diante pode ter saído papel.
 */
export type SendOptions = {
  turn?: number;
  skip?: () => boolean;
  begin?: () => void;
  done?: () => void;
  /** true: teste, com a pessoa olhando, descobre se ela responde como está · false: não pergunta nada */
  probe?: boolean;
  /** só neste envio: a velocidade em teste não vale para os pedidos */
  baud?: number;
  /** a loja viu o aviso da impressora e quer imprimir assim mesmo */
  force?: boolean;
};
/** O que vai para a impressora: comandos, ou as folhas prontas quando quem imprime é o sistema do computador */
export type Job = Uint8Array | Sheets;
export function sendToPrinter(what: Job, { skip, begin, done, probe, force, baud, turn: at = turn }: SendOptions = {}): Promise<boolean> {
  const job = queue.then(async () => {
    await restorePrinter();
    if (!linked()) {
      const known = savedStore.get() !== null;
      set(known ? "lost" : "none");
      throw new PrinterError(known ? RECONNECT : "Nenhuma impressora conectada.");
    }
    const print = async () => {
      if (at !== turn) throw new PrinterError(SWAPPED, false, true);
      if (skip?.()) return false;
      set("printing");
      const system = savedStore.get()?.via === "system";
      // montado para o outro tipo de impressora: quem chamou monta de novo
      if (system === what instanceof Uint8Array) throw new PrinterError(SWAPPED, false, true);
      if (what instanceof Uint8Array && savedStore.get()?.via === "windows") await sendWindows(what, { begin, probe, force });
      else if (what instanceof Uint8Array) await send(what, at, { begin, probe, force, baud });
      else {
        begin?.();
        await printSheets(what);
      }
      done?.();
      return true;
    };
    try {
      const sent = await (navigator.locks ? navigator.locks.request(LOCK, print) : print());
      set("ready");
      return sent;
    } catch (e) {
      const error = e instanceof PrinterError ? e : new PrinterError(offline());
      // o recado é da impressora que saiu: a nova está pronta
      if (at !== turn || !linked()) set(linked() ? "ready" : savedStore.get() ? "lost" : "none");
      else set("error", error.message, error.blocked, error.code);
      throw error;
    }
  });
  queue = job.catch(() => {});
  return job;
}
