/**
 * Chave PIX no formato que os bancos aceitam no BR Code:
 * e-mail em minúsculas, CPF/CNPJ só com números, telefone como +55DDDNÚMERO
 * e chave aleatória (EVP) em minúsculas. O admin digita do jeito que quiser.
 */
export type PixKeyResult = { ok: true; key: string; type: "email" | "cpf" | "cnpj" | "phone" | "evp" } | { ok: false; error: string };

const EVP = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validCpf(d: string) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

function validCnpj(d: string) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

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
