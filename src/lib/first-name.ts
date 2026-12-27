/**
 * Primeiro nome para abrir uma mensagem que sai em nome do Vitraa ("Oi, Ana!"). O nome é texto livre de quem
 * cadastrou: só entra se parecer nome de gente (letras, hífen, apóstrofo). Senão null, e o texto sai sem nome.
 */
export function firstName(name: string): string | null {
  const first = name.normalize("NFC").trim().split(/[\s\p{Z}\p{C}]+/u)[0] ?? "";
  return first.length <= 20 && /^\p{L}[\p{L}\p{M}'’-]*$/u.test(first) ? first : null;
}

/** "Oi, Ana!" ou "Oi!" */
export function helloName(name: string): string {
  const first = firstName(name);
  return first ? `Oi, ${first}!` : "Oi!";
}
