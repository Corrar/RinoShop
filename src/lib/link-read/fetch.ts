import "server-only";
import { lookup } from "node:dns/promises";
import http, { type IncomingHttpHeaders } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { addAbortSignal, pipeline, type Readable } from "node:stream";
import { constants, createBrotliDecompress, createGunzip } from "node:zlib";
import { siteUrl } from "@/lib/site";
import type { LinkFail } from "./types";

/**
 * Porta segura: a única saída do servidor para endereço que uma pessoa digitou. Cada salto passa por tudo de novo:
 * esquema, porta, nome, e o endereço da máquina, que é resolvido uma vez, conferido e usado na conexão (trocar o DNS no
 * meio não adianta). Nada aqui desliga a conferência: os testes trocam só quem resolve e quem conecta.
 */

const USER_AGENT = "Vitraa/1.0 (marketplace local)";
const MAX_REDIRECTS = 4;
const MAX_URL = 2000;

type Address = { address: string; family: 4 | 6 };
type Reply = { status: number; headers: IncomingHttpHeaders; body: Readable };
export type Gate = {
  resolve: (host: string) => Promise<Address[]>;
  /** conecta exatamente em `to`, sem resolver o nome de novo */
  dial: (url: URL, to: Address, headers: Record<string, string>, signal: AbortSignal) => Promise<Reply>;
};
export type Fetched = { url: URL; type: string; bytes: Buffer };

const fail = (code: LinkFail["code"], error: string): LinkFail => ({ code, error });
export const BAD = fail("BAD", "Esse endereço não serve. Confira e cole de novo.");
export const BLOCKED = fail("BLOCKED", "Esse site não deixou abrir. Mande prints ou cole o texto.");
/** a mesma resposta para nome que não existe, máquina fora do ar e endereço interno: não conta o que há na rede */
export const DOWN = fail("DOWN", "Não consegui abrir essa página. Confira o link, mande prints ou cole o texto.");
/** o site respondeu, mas a página não existe ou deu erro */
const GONE = { ...DOWN };
const HEAVY = fail("DOWN", "Essa página é pesada demais para abrir. Mande prints ou cole o texto.");
const OURS = fail("BAD", "Esse link já é do Vitraa. Cole o do seu outro cardápio ou site.");

/* ------------------------------ endereço da máquina ------------------------------ */

const closed4 = new BlockList();
for (const range of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
  "192.31.196.0/24", "192.52.193.0/24", "192.88.99.0/24", "192.168.0.0/16", "192.175.48.0/24", "198.18.0.0/15", "198.51.100.0/24",
  "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
  // parece público, mas é o serviço interno das máquinas da Azure
  "168.63.129.16/32",
]) closed4.addSubnet(range.split("/")[0], Number(range.split("/")[1]), "ipv4");
// em IPv6 só a faixa da internet vale: local, interno, multicast, NAT64 e IPv4 embutido ficam todos fora dela
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
/** Teredo, ORCHID, testes, exemplos e 6to4 (leva um IPv4 dentro) */
const closed6 = new BlockList();
for (const range of ["2001::/23", "2001:db8::/32", "2002::/16", "2620:4f:8000::/48", "3fff::/20"]) closed6.addSubnet(range.split("/")[0], Number(range.split("/")[1]), "ipv6");

/** Endereço da internet de verdade, fora de toda faixa reservada */
export function isPublicAddress(address: string): boolean {
  // "%eth0" só existe em endereço local
  if (address.includes("%")) return false;
  const family = isIP(address);
  if (family === 4) return !closed4.check(address, "ipv4");
  return family === 6 && open6.check(address, "ipv6") && !closed6.check(address, "ipv6");
}

/* ------------------------------ endereço da página ------------------------------ */

const inside = (host: string, names: readonly string[]) => names.some((n) => host === n || host.endsWith(`.${n}`));
/** nomes que só existem dentro de uma rede ou não existem na internet */
const INNER = ["localhost", "localdomain", "local", "internal", "intranet", "private", "corp", "home", "lan", "arpa", "test", "example", "invalid", "onion"];
/** redes que só mostram o conteúdo para quem está logado nelas */
const SOCIAL: [string, string[]][] = [
  ["O Instagram", ["instagram.com", "instagr.am", "ig.me"]],
  ["O Facebook", ["facebook.com", "fb.com", "fb.me", "fb.watch", "m.me"]],
  ["O WhatsApp", ["whatsapp.com", "wa.me", "wa.link"]],
  ["O TikTok", ["tiktok.com"]],
];

function ownHosts(env: Record<string, string | undefined> = process.env): string[] {
  const all = [siteUrl(), ...[env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean).map((h) => `https://${h}`)];
  return all.flatMap((u) => (URL.canParse(u) ? [new URL(u).hostname.replace(/^www\./, "")] : []));
}

/** O endereço conferido, sem ponto no fim do nome nem "#parte", ou a recusa */
export function checkUrl(raw: string, base?: URL): URL | LinkFail {
  if (raw.length > MAX_URL || !URL.canParse(raw, base)) return BAD;
  // o leitor de URL já escreve por extenso 0x7f.1, 2130706433 e 0177.0.0.1
  const url = new URL(raw, base);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return BAD;
  // "" é a porta do próprio esquema
  if (!["", "80", "443"].includes(url.port)) return BAD;
  const host = url.hostname.replace(/\.+$/, "");
  // site de loja tem nome: número de máquina, nome sem ponto e nome de rede interna ficam fora
  if (!host.includes(".") || host.startsWith("[") || isIP(host) || inside(host, INNER)) return BAD;
  if (inside(host, ownHosts())) return OURS;
  const social = SOCIAL.find(([, names]) => inside(host, names));
  if (social) return fail("BAD", `${social[0]} só mostra para quem entra na conta. Mande prints ou cole o texto.`);
  url.hostname = host;
  url.hash = "";
  return url;
}

/* ------------------------------ conexão ------------------------------ */

export const gate: Gate = {
  resolve: async (host) => (await lookup(host, { all: true })) as Address[],
  dial: (url, to, headers, signal) =>
    new Promise((ok, no) => {
      // o nome não é resolvido de novo: a resposta é sempre o endereço conferido
      const pinned: LookupFunction = (_host, options, done) => (options.all ? done(null, [to]) : done(null, to.address, to.family));
      const secure = url.protocol === "https:";
      const options = { method: "GET", headers, lookup: pinned, signal, autoSelectFamily: false };
      // conexão própria, sem reaproveitar outra nem passar por proxy; o certificado é sempre conferido
      const req = secure
        ? https.request(url, { ...options, agent: new https.Agent({ keepAlive: false }), rejectUnauthorized: true })
        : http.request(url, { ...options, agent: new http.Agent({ keepAlive: false }) });
      req.on("response", (res) => ok({ status: res.statusCode ?? 0, headers: res.headers, body: res }));
      req.on("error", no);
      req.end();
    }),
};

/** o que não sabe parar sozinho (o DNS) para de ser esperado */
function orAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((ok, no) => {
    const stop = () => no(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(ok, no).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** O corpo já descompactado, contado enquanto chega; null = passou do tamanho */
async function readBody({ headers, body }: Reply, max: number, signal: AbortSignal): Promise<Buffer | null> {
  if (Number(headers["content-length"]) > max) return null;
  const packed = headers["content-encoding"]?.trim().toLowerCase() || "identity";
  const open = { gzip: () => createGunzip({ finishFlush: constants.Z_SYNC_FLUSH }), "x-gzip": () => createGunzip({ finishFlush: constants.Z_SYNC_FLUSH }), br: () => createBrotliDecompress() }[packed];
  if (!open && packed !== "identity") throw new Error("compactação que não foi pedida");
  // o erro de um lado fecha o outro; quem lê recebe pelo laço
  const out = open ? pipeline(body, open(), () => {}) : body;
  addAbortSignal(signal, out);
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of out) {
    size += (part as Buffer).length;
    if (size > max) return null;
    parts.push(part as Buffer);
  }
  return Buffer.concat(parts);
}

const CHALLENGE = /<title>\s{0,5}(just a moment|um momento|attention required|access denied|acesso negado|checking your browser|verifying you are human|are you a robot)/i;

/**
 * Baixa um endereço público, seguindo até 4 redirecionamentos. `max` = bytes, já descompactados; `signal` = prazo de tudo.
 * Site que recusa é respeitado: nenhuma tentativa de passar por outro navegador.
 */
export async function fetchPublic(raw: string, { accept, max, signal, via = gate }: { accept: string; max: number; signal: AbortSignal; via?: Gate }): Promise<Fetched | LinkFail> {
  let url = checkUrl(raw);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if ("code" in url) return url;
      const all = await orAbort(via.resolve(url.hostname), signal);
      // um endereço interno no meio dos públicos já recusa o nome inteiro
      if (!all.length || !all.every((a) => isPublicAddress(a.address))) return DOWN;
      const to = all.find((a) => a.family === 4) ?? all[0];
      const reply = await orAbort(via.dial(url, to, { accept, "accept-encoding": "gzip, br", "accept-language": "pt-BR,pt;q=0.9", "user-agent": USER_AGENT }, signal), signal);
      const { status, headers } = reply;
      if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
        reply.body.destroy();
        url = checkUrl(headers.location, url);
        continue;
      }
      const refused = [401, 403, 407, 429, 451].includes(status) || headers["cf-mitigated"] != null;
      if (refused || status < 200 || status > 299) {
        reply.body.destroy();
        return refused ? BLOCKED : GONE;
      }
      const bytes = await readBody(reply, max, signal).finally(() => reply.body.destroy());
      if (!bytes) return HEAVY;
      // desafio de robô que responde como página comum
      if (CHALLENGE.test(bytes.toString("latin1", 0, 3000))) return BLOCKED;
      return { url, type: headers["content-type"]?.toLowerCase() ?? "", bytes };
    }
    return DOWN;
  } catch {
    return DOWN;
  }
}
