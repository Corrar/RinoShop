import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Cofre: cifra o que não pode ser lido no banco. A chave sai do COURIER_SECRET, uma para cada `scope` e uso,
 * então o que é da rede de motoboys não abre com a chave das fichas de pacientes, e vice-versa.
 * Não é o AUTH_SECRET, que pode ser trocado a qualquer hora: trocar ou perder ESTE deixa tudo o que foi
 * guardado ilegível para sempre.
 *
 * `field` é o nome do lugar onde o valor mora. Ele entra na conferência: um valor copiado para outro
 * lugar não abre. Nenhum erro daqui repete o que foi mandado cifrar.
 */
const MIN_LENGTH = 32;
const VERSION = 1;
const IV = 12;
const TAG = 16;

const secret = () => process.env.COURIER_SECRET?.trim() ?? "";

/** Vazio, curto ou igual ao AUTH_SECRET não serve */
export const vaultReady = (): boolean => secret().length >= MIN_LENGTH && secret() !== process.env.AUTH_SECRET?.trim();

export function makeVault(scope: "vitraa-courier" | "vitraa-health") {
  function key(use: string): Buffer {
    if (!vaultReady()) throw new Error("COURIER_SECRET vazio, curto (menos de 32 caracteres) ou igual ao AUTH_SECRET.");
    return Buffer.from(hkdfSync("sha256", secret(), "", `${scope}:${use}`, 32));
  }

  function lock(plain: Uint8Array, use: string, field: string) {
    const iv = randomBytes(IV);
    const c = createCipheriv("aes-256-gcm", key(use), iv);
    c.setAAD(Buffer.from(field, "utf8"));
    const data = Buffer.concat([c.update(plain), c.final()]);
    return { iv, tag: c.getAuthTag(), data };
  }

  /** null = adulterado, de outro campo, de outro segredo ou sem segredo */
  function unlock(iv: Uint8Array, tag: Uint8Array, data: Uint8Array, use: string, field: string): Buffer | null {
    if (iv.length !== IV || tag.length !== TAG || !vaultReady()) return null;
    try {
      const d = createDecipheriv("aes-256-gcm", key(use), iv, { authTagLength: TAG });
      d.setAAD(Buffer.from(field, "utf8"));
      d.setAuthTag(tag);
      return Buffer.concat([d.update(data), d.final()]);
    } catch {
      return null;
    }
  }

  return {
    /** Texto cifrado: "v1.iv.conferência.dados" */
    seal(plain: string, field: string): string {
      const { iv, tag, data } = lock(Buffer.from(plain, "utf8"), "text", field);
      return [`v${VERSION}`, ...[iv, tag, data].map((b) => b.toString("base64url"))].join(".");
    },
    open(sealed: string | null | undefined, field: string): string | null {
      const parts = sealed?.split(".") ?? [];
      if (parts.length !== 4 || parts[0] !== `v${VERSION}`) return null;
      const [iv, tag, data] = parts.slice(1).map((p) => Buffer.from(p, "base64url"));
      // base64 aceita a mesma informação escrita de dois jeitos: só vale o que seal() escreveria
      if ([iv, tag, data].some((b, i) => b.toString("base64url") !== parts[i + 1])) return null;
      return unlock(iv, tag, data, "text", field)?.toString("utf8") ?? null;
    },
    /** Arquivo cifrado: um byte de versão, iv, conferência e dados */
    sealBytes(b: Uint8Array, field: string): Uint8Array<ArrayBuffer> {
      const { iv, tag, data } = lock(b, "file", field);
      return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, tag, data]));
    },
    openBytes(b: Uint8Array, field: string): Uint8Array<ArrayBuffer> | null {
      if (b[0] !== VERSION || b.length < 1 + IV + TAG) return null;
      const out = unlock(b.subarray(1, 1 + IV), b.subarray(1 + IV, 1 + IV + TAG), b.subarray(1 + IV + TAG), "file", field);
      return out && new Uint8Array(out);
    },
    /** Código de um texto, para achar igual sem guardar o texto */
    code: (use: string, text: string): string => createHmac("sha256", key(use)).update(text).digest("hex"),
  };
}
