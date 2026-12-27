/**
 * CPF e CNPJ: confere os dígitos verificadores (pega número digitado errado ou inventado).
 * Não consulta a Receita: isso fica com a verificação da loja (store-verification).
 */

export function validCpf(d: string) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function validCnpj(d: string) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = w.reduce((s, x, i) => s + x * Number(d[i]), 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

export type DocumentKind = "CPF" | "CNPJ";

export const documentKind = (digits: string): DocumentKind | null =>
  digits.length === 14 ? "CNPJ" : digits.length === 11 ? "CPF" : null;

/** Mensagem de erro do campo CNPJ/CPF (só dígitos); null = vazio ou válido */
export function documentError(digits: string): string | null {
  if (!digits) return null;
  if (digits.length !== 11 && digits.length !== 14) return "CPF tem 11 dígitos e CNPJ tem 14.";
  if (digits.length === 14 && !validCnpj(digits)) return "Este CNPJ não existe. Confira os números.";
  if (digits.length === 11 && !validCpf(digits)) return "Este CPF não existe. Confira os números.";
  return null;
}

/** CNPJ da loja para sair no papel; CPF (loja de pessoa física) ou número errado = null */
export function publicCnpj(document: string | null | undefined): string | null {
  const digits = (document ?? "").replace(/\D/g, "");
  return validCnpj(digits) ? formatDocument(digits) : null;
}

/** 12.345.678/0001-90 · 123.456.789-09 */
export function formatDocument(digits: string) {
  if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return digits;
}
