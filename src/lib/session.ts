// Funções de token puras (sem next/headers) — usadas também no proxy.ts
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./constants";

export const SESSION_COOKIE = "rs_session";
export const SESSION_DAYS = 30;

export type SessionPayload = { uid: string; role: Role; name: string; sv?: number; /** quando foi emitida (segundos) */ iat?: number };

export const sessionCookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
});

/** Em uso e já na segunda metade da validade: hora de renovar (o painel do balcão fica aberto por semanas) */
export function shouldRenew(iat: number | undefined, now = Date.now()): boolean {
  return iat !== undefined && now - iat * 1000 > (SESSION_DAYS * 24 * 60 * 60 * 1000) / 2;
}

export const AUTH_SECRET_MIN = 32;

/** Motivo de o AUTH_SECRET não servir (ou null se está ok). Sem plano B: sem ele não há sessão. */
export function authSecretProblem(secret = process.env.AUTH_SECRET): string | null {
  const v = secret?.trim() ?? "";
  if (!v) return "AUTH_SECRET não definido. Gere um com: openssl rand -base64 48";
  if (v.length < AUTH_SECRET_MIN) return `AUTH_SECRET curto demais (${v.length} caracteres; o mínimo é ${AUTH_SECRET_MIN}).`;
  return null;
}

let cachedKey: Uint8Array | null = null;

function key(): Uint8Array {
  if (cachedKey) return cachedKey;
  const problem = authSecretProblem();
  if (problem) throw new Error(problem);
  return (cachedKey = new TextEncoder().encode(process.env.AUTH_SECRET!)); // sem trim: a chave das sessões atuais não muda
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    if (typeof payload.uid !== "string" || typeof payload.role !== "string") return null;
    return {
      uid: payload.uid,
      role: payload.role as Role,
      name: String(payload.name ?? ""),
      sv: typeof payload.sv === "number" ? payload.sv : 0,
      iat: payload.iat,
    };
  } catch {
    return null;
  }
}
