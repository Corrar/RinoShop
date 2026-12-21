import { createHmac, timingSafeEqual } from "node:crypto";

/** Aviso da Meta é legítimo: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(chave do app, corpo cru) */
export function validSignature(rawBody: string, header: string | null | undefined, secret: string): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}
