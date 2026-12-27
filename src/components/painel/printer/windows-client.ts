"use client";

import { WINDOWS_APP, browserName, readState, type WindowsAppState } from "@/lib/printer/windows-app";

/**
 * Conversa com o Vitraa Impressora, dentro do próprio computador. A primeira chamada faz o navegador perguntar se o
 * Vitraa pode acessar programas do computador: por isso ela sempre vem de um toque, com a tela explicando antes.
 */

type Permission = "granted" | "denied" | "prompt" | "unknown";
/** O nome da permissão mudou entre as versões do Chrome */
export async function appPermission(): Promise<Permission> {
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      return (await navigator.permissions.query({ name: name as PermissionName })).state;
    } catch {
      /* este navegador não conhece o nome */
    }
  }
  return "unknown";
}

const base = (port: number) => `http://127.0.0.1:${port}`;
const ask = (port: number, path: string, init: RequestInit = {}, ms = 20_000) =>
  fetch(base(port) + path, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", ...init, signal: AbortSignal.timeout(ms), targetAddressSpace: "loopback" } as RequestInit);

let port: number | null = null;
let run = "";

/** Dá para procurar o programa sem ninguém ter tocado em nada? Só quando o navegador não vai perguntar */
export const askQuietly = async () => port !== null || ["granted", "unknown"].includes(await appPermission());

/** `asked`: o navegador ainda espera um "Permitir" (a pergunta pode ter sido fechada sem resposta) */
export type Found = { ok: true; app: WindowsAppState } | { ok: false; why: "off" | "denied"; asked: boolean };

/** sem a lista de impressoras, que é a parte demorada */
const LIGHT = "?lista=0";
async function stateAt(p: number, ms: number, query = ""): Promise<WindowsAppState> {
  const r = await ask(p, `/estado${query}`, {}, ms);
  const app = r.ok ? readState(await r.json()) : null;
  if (!app) throw new Error("outro programa");
  port = p;
  run = app.run;
  return app;
}

/** Procura o programa. Com a pergunta do navegador na tela, espera a pessoa responder */
export async function findWindowsApp(): Promise<Found> {
  const before = await appPermission();
  if (before === "denied") return { ok: false, why: "denied", asked: false };
  const ms = before === "granted" ? 8_000 : 90_000;
  try {
    if (port !== null)
      try {
        return { ok: true, app: await stateAt(port, ms) };
      } catch {
        port = null;
      }
    return { ok: true, app: await Promise.any(WINDOWS_APP.ports.map((p) => stateAt(p, ms))) };
  } catch {
    const after = await appPermission();
    return { ok: false, why: after === "denied" ? "denied" : "off", asked: after === "prompt" };
  }
}

export type Sent = { /** palavra de APP_ERRORS. null = saiu */ error: string | null; partial: boolean; queued: boolean; talks: boolean };
const failed = (error: string, partial = false): Sent => ({ error, partial, queued: false, talks: false });

const post = (path: string, body: Uint8Array | null, ms: number) => ask(port!, path, { method: "POST", ...(body ? { body: body as BodyInit, headers: { "Content-Type": "application/octet-stream" } } : {}) }, ms);

/** `check`: pergunta à impressora se tem papel antes de mandar */
export async function printOnWindows(printer: string, bytes: Uint8Array, check: boolean): Promise<Sent> {
  // o mesmo envio repetido sai uma vez só: quem confere é o programa
  const path = `/imprimir?impressora=${encodeURIComponent(printer)}&envio=${crypto.randomUUID()}${check ? "&confere=1" : ""}`;
  if (bytes.length > WINDOWS_APP.maxBytes) return failed("grande");
  // o programa pode ter fechado desde o último pedido: descobre antes de enviar, enquanto se tem certeza de que nada saiu
  if (port !== null)
    try {
      await stateAt(port, 8_000, LIGHT);
    } catch {
      port = null;
    }
  for (let attempt = 0; ; attempt++) {
    if (port === null) {
      const found = await findWindowsApp();
      if (!found.ok) return failed(found.why === "denied" ? "permissao" : "fechado");
    }
    const at = run;
    try {
      const r = await post(path, bytes, 180_000);
      const j = (await r.json()) as { erro?: unknown; parcial?: unknown; naFila?: unknown; responde?: unknown };
      return { error: typeof j.erro === "string" ? j.erro : r.ok ? null : "interno", partial: j.parcial === true, queued: j.naFila === true, talks: j.responde === true };
    } catch (e) {
      port = null;
      // ficou sem resposta com o envio já feito: só a loja sabe se saiu
      if (e instanceof DOMException && e.name === "TimeoutError") return failed("parada", true);
      const found = await findWindowsApp();
      // já tinha sido enviado: pode ter saído antes de o programa fechar
      if (!found.ok) return failed(found.why === "denied" ? "permissao" : "fechado", true);
      // o programa fechou e abriu de novo no meio: não lembra mais o que já tinha saído
      if (at && found.app.run !== at) return failed("parada", true);
      if (attempt > 0) return failed("interno", true);
    }
  }
}

/** Cria a fila do Windows para a impressora: ele pede a autorização de administrador. null = deu certo */
export async function prepareOnWindows(printer: string): Promise<string | null> {
  if (port === null) {
    const found = await findWindowsApp();
    if (!found.ok) return found.why === "denied" ? "permissao" : "fechado";
  }
  try {
    const j = (await (await post(`/preparar?impressora=${encodeURIComponent(printer)}`, null, 150_000)).json()) as { erro?: unknown };
    return typeof j.erro === "string" ? j.erro : null;
  } catch {
    port = null;
    return "fechado";
  }
}

/** Abrir os pedidos quando o computador liga. false = não deu para guardar */
export async function setWindowsStartup(on: boolean, path: string): Promise<boolean> {
  try {
    if (port === null && !(await findWindowsApp()).ok) return false;
    return (await post(`/abrir?ligado=${on ? 1 : 0}&caminho=${encodeURIComponent(path)}&navegador=${browserName(navigator.userAgent, (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands)}`, null, 10_000)).ok;
  } catch {
    port = null;
    return false;
  }
}

/**
 * Quantos pedidos estão parados na fila do Windows (null = não deu para saber). `awake`: painel aberto com a automática
 * ligada, e o computador não dorme nos próximos minutos. Nunca abre a pergunta do navegador
 */
export async function checkWindows(awake: boolean): Promise<number | null> {
  if (!(await askQuietly())) return null;
  try {
    if (port === null) await findWindowsApp();
    return port === null ? null : (await stateAt(port, 8_000, LIGHT + (awake ? "&acordado=1" : ""))).waiting;
  } catch {
    port = null;
    return null;
  }
}
