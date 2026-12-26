import type { Provider } from "./oauth";

/* Entrar com Google/Apple pela primeira vez numa conta que tinha senha desliga a senha (social-login.ts): aqui, como a pessoa fica sabendo */

/** a volta do provedor deixa o provedor neste cookie, e a próxima tela mostra o aviso uma vez */
export const PASSWORD_OFF_COOKIE = "rs_senha_desligada";

export const withProvider: Record<Provider, string> = { google: "o Google", apple: "a Apple" };

/** Lê e apaga o cookie: o texto do aviso, ou null quando não há o que dizer */
export function takePasswordOff(page: { cookie: string }): string | null {
  const found = page.cookie.split("; ").find((c) => c.startsWith(`${PASSWORD_OFF_COOKIE}=`));
  if (!found) return null;
  page.cookie = `${PASSWORD_OFF_COOKIE}=; path=/; max-age=0`;
  const by = found.slice(PASSWORD_OFF_COOKIE.length + 1);
  if (!Object.hasOwn(withProvider, by)) return null;
  return `Agora você entra com ${withProvider[by as Provider]}. A senha antiga foi desligada e os outros aparelhos saíram da conta.`;
}
