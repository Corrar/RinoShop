// Funções de token puras (sem next/headers) — usadas também no proxy.ts
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./constants";

export const SESSION_COOKIE = "rs_session";
export const SESSION_DAYS = 30;

export type SessionPayload = { uid: string; role: Role; name: string; sv?: number };

let derived: Promise<Uint8Array> | null = null;

/**
 * Sem AUTH_SECRET em produção, deriva a chave (HMAC-SHA256) da senha do banco:
 * ela já é o segredo-mestre do deploy e nunca vai para o navegador. Definir
 * AUTH_SECRET continua sendo o recomendado (e tem prioridade).
 */
function deriveFromDatabaseUrl(): Promise<Uint8Array> | null {
  const raw = process.env.DATABASE_URL;
  if (!raw) return null;
  let material: string;
  try {
    const u = new URL(raw);
    if (!u.password || u.password.length < 8) return null;
    material = `${u.username}:${u.password}`;
  } catch {
    return null;
  }
  derived ??= (async () => {
    const enc = new TextEncoder();
    const k = await crypto.subtle.importKey("raw", enc.encode(material), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode("rinoshop/auth-secret/v1")));
  })();
  return derived;
}

async function key(): Promise<Uint8Array> {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return new TextEncoder().encode(secret);
  if (process.env.NODE_ENV === "production") {
    const fromDb = deriveFromDatabaseUrl();
    if (fromDb) return fromDb;
    throw new Error("AUTH_SECRET ausente ou curto demais");
  }
  return new TextEncoder().encode("dev-only-insecure-secret-rinoshop");
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(await key());
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, await key());
    if (typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
    return {
      uid: payload.uid,
      role: payload.role as Role,
      name: String(payload.name ?? ""),
      sv: typeof payload.sv === "number" ? payload.sv : 0,
    };
  } catch {
    return null;
  }
}
