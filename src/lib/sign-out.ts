import "server-only";
import { destroySession, getCurrentUser } from "./auth";
import { stopShare } from "./track";

/** Apaga no servidor a posição que a pessoa ainda compartilha: sem a sessão, o aparelho não consegue mais pedir isso. Nunca lança */
export async function stopShareQuietly(): Promise<void> {
  try {
    const user = await getCurrentUser();
    if (user) await stopShare(user.id);
  } catch {
    // sair não pode depender disto; a posição ainda some com o fim da entrega
    console.error("sair da conta: não deu para apagar a posição");
  }
}

export async function signOut(): Promise<void> {
  await stopShareQuietly();
  await destroySession();
}
