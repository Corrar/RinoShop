/**
 * Senhas fáceis de adivinhar, recusadas no cadastro e na troca de senha
 * (antes, "12345678" passava e ainda aparecia como "Boa senha").
 * Puro: roda igual no formulário e no servidor.
 */
import { z } from "zod";

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
const COMMON = new Set([
  "password", "password1", "passw0rd", "senha123", "senha1234", "senha12345", "minhasenha", "mudar123",
  "qwerty12", "qwerty123", "qwertyui", "asdfghjk", "asdf1234", "abc12345", "abcd1234", "iloveyou",
  "brasil123", "vitraa123", "rinopolis", "piacatu123", "admin123", "teste123", "12qwaszx", "1q2w3e4r",
  "1q2w3e4r5t", "q1w2e3r4", "aa123456", "a1b2c3d4", "flamengo", "corinthians", "palmeiras",
]);

/** cada caractere é o anterior +1 (ou -1): 12345678, abcdefgh, 87654321 */
function sequential(s: string) {
  if (s.length < 4) return false;
  const step = s.charCodeAt(1) - s.charCodeAt(0);
  if (step !== 1 && step !== -1) return false;
  for (let i = 2; i < s.length; i++) if (s.charCodeAt(i) - s.charCodeAt(i - 1) !== step) return false;
  return true;
}

/** um pedaço curto repetido: 11111111, 12121212, abcabcab */
function repeated(s: string) {
  for (let p = 1; p <= 3; p++) {
    if (s.length < p * 2) break;
    let ok = true;
    for (let i = p; i < s.length && ok; i++) ok = s[i] === s[i - p];
    if (ok) return true;
  }
  return false;
}

export const WEAK_PASSWORD_MESSAGE = "Essa senha é fácil de adivinhar. Misture palavras, números ou símbolos.";

/** motivo para recusar, ou null se a senha serve */
export function weakPassword(pw: string): string | null {
  const s = pw.toLowerCase();
  if (!s) return null;
  if (COMMON.has(s) || repeated(s) || sequential(s))
    return WEAK_PASSWORD_MESSAGE;
  return null;
}

/** senha nova (cadastro de cliente e de lojista, troca e redefinição): tamanho e não ser fácil de adivinhar */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`)
  .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres.`)
  .refine((v) => !weakPassword(v), { message: WEAK_PASSWORD_MESSAGE });
