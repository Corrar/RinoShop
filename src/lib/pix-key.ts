/**
 * Chave PIX no formato que os bancos aceitam no BR Code:
 * e-mail em minúsculas, CPF/CNPJ só com números, telefone como +55DDDNÚMERO
 * e chave aleatória (EVP) em minúsculas. O admin digita do jeito que quiser.
 */
import { validCnpj, validCpf } from "./document";

export type PixKeyResult = { ok: true; key: string; type: "email" | "cpf" | "cnpj" | "phone" | "evp" } | { ok: false; error: string };

const EVP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const phone = (national: string): PixKeyResult =>
  /^[1-9]{2}9?\d{8}$/.test(national)
    ? { ok: true, key: `+55${national}`, type: "phone" }
    : { ok: false, error: "Telefone inválido para chave PIX. Use DDD + número, ex.: (18) 99999-9999." };

export function normalizePixKey(raw: string): PixKeyResult {
  const v = raw.trim();
  if (!v) return { ok: false, error: "Informe a chave PIX." };
  if (v.includes("@")) {
    const email = v.toLowerCase();
    if (!EMAIL.test(email) || email.length > 77) return { ok: false, error: "E-mail inválido para chave PIX." };
    return { ok: true, key: email, type: "email" };
  }
  if (EVP.test(v)) return { ok: true, key: v.toLowerCase(), type: "evp" };
  if (!/^[\d\s().+\-/]+$/.test(v)) return { ok: false, error: "Chave PIX inválida. Use e-mail, CPF, CNPJ, telefone ou a chave aleatória." };
  const digits = v.replace(/\D/g, "");
  if (v.startsWith("+")) {
    if (!digits.startsWith("55")) return { ok: false, error: "Use um telefone do Brasil (+55)." };
    return phone(digits.slice(2));
  }
  if (digits.length === 14) return validCnpj(digits) ? { ok: true, key: digits, type: "cnpj" } : { ok: false, error: "CNPJ inválido." };
  if (digits.length === 11) {
    // 11 dígitos pode ser CPF ou celular com DDD: parêntese indica telefone; senão vale o CPF se os dígitos batem
    if (!/[()]/.test(v) && validCpf(digits)) return { ok: true, key: digits, type: "cpf" };
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(v)) return { ok: false, error: "CPF inválido." };
    return phone(digits);
  }
  if (digits.length === 10) return phone(digits);
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return phone(digits.slice(2));
  return { ok: false, error: "Chave PIX inválida. Use e-mail, CPF, CNPJ, telefone ou a chave aleatória." };
}

/** Para gerar o código: normaliza se der; senão usa como está (chave antiga gravada antes da validação) */
export const pixKeyForPayload = (raw: string) => {
  const r = normalizePixKey(raw);
  return r.ok ? r.key : raw.trim();
};
