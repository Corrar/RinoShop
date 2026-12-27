import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Segredo da rede de motoboys (COURIER_SECRET): cifra CPF, chave Pix, contrato e arquivos.
 * Não é o AUTH_SECRET, que pode ser trocado a qualquer hora: trocar ou perder ESTE deixa os CPFs e
 * contratos guardados ilegíveis para sempre. Cada uso tem a própria chave, tirada do segredo.
 *
 * `field` é o nome do lugar onde o valor mora ("cpf", "pix", "contract"…). Ele entra na conferência: um
 * valor copiado para outro campo não abre. Nenhum erro daqui repete o que foi mandado cifrar.
 */
const MIN_LENGTH = 32;
const VERSION = 1;
const IV = 12;
const TAG = 16;

type Use = "cpf" | "text" | "file" | "code";

const secret = () => process.env.COURIER_SECRET?.trim() ?? "";

/** Dá para ligar a rede? Vazio, curto ou igual ao AUTH_SECRET não serve */
export const courierSecretReady = (): boolean => secret().length >= MIN_LENGTH && secret() !== process.env.AUTH_SECRET?.trim();

function key(use: Use): Buffer {
  if (!courierSecretReady()) throw new Error("COURIER_SECRET vazio, curto (menos de 32 caracteres) ou igual ao AUTH_SECRET.");
  return Buffer.from(hkdfSync("sha256", secret(), "", `vitraa-courier:${use}`, 32));
}

function lock(plain: Uint8Array, use: Use, field: string) {
  const iv = randomBytes(IV);
  const c = createCipheriv("aes-256-gcm", key(use), iv);
  c.setAAD(Buffer.from(field, "utf8"));
  const data = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), data };
}

/** null = adulterado, de outro campo, de outro segredo ou sem segredo */
function unlock(iv: Uint8Array, tag: Uint8Array, data: Uint8Array, use: Use, field: string): Buffer | null {
  if (iv.length !== IV || tag.length !== TAG || !courierSecretReady()) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(use), iv, { authTagLength: TAG });
    d.setAAD(Buffer.from(field, "utf8"));
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]);
  } catch {
    return null;
  }
}

/** Texto cifrado: "v1.iv.conferência.dados" */
export function seal(plain: string, field: string): string {
  const { iv, tag, data } = lock(Buffer.from(plain, "utf8"), "text", field);
  return [`v${VERSION}`, ...[iv, tag, data].map((b) => b.toString("base64url"))].join(".");
}

export function open(sealed: string | null | undefined, field: string): string | null {
  const parts = sealed?.split(".") ?? [];
  if (parts.length !== 4 || parts[0] !== `v${VERSION}`) return null;
  const [iv, tag, data] = parts.slice(1).map((p) => Buffer.from(p, "base64url"));
  // base64 aceita a mesma informação escrita de dois jeitos: só vale o que seal() escreveria
  if ([iv, tag, data].some((b, i) => b.toString("base64url") !== parts[i + 1])) return null;
  return unlock(iv, tag, data, "text", field)?.toString("utf8") ?? null;
}

/** Arquivo cifrado: um byte de versão, iv, conferência e dados */
export function sealBytes(b: Uint8Array, field: string): Uint8Array<ArrayBuffer> {
  const { iv, tag, data } = lock(b, "file", field);
  return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, tag, data]));
}

export function openBytes(b: Uint8Array, field: string): Uint8Array<ArrayBuffer> | null {
  if (b[0] !== VERSION || b.length < 1 + IV + TAG) return null;
  const out = unlock(b.subarray(1, 1 + IV), b.subarray(1 + IV, 1 + IV + TAG), b.subarray(1 + IV + TAG), "file", field);
  return out && new Uint8Array(out);
}

const code = (use: Use, text: string) => createHmac("sha256", key(use)).update(text).digest("hex");

/** Código do CPF, para achar repetido sem abrir nenhum. Só com os 11 números: com pontuação daria outro código */
export function cpfHash(cpfDigits: string): string {
  if (!/^\d{11}$/.test(cpfDigits)) throw new Error("cpfHash espera os 11 números do CPF.");
  return code("cpf", cpfDigits);
}

/** Código de 6 números do e-mail. Leva a conta junto: duas pessoas com o mesmo número não se cruzam */
export const emailCodeHash = (userId: string, emailCode: string): string => code("code", `${userId}:${emailCode}`);
