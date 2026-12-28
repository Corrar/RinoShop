import "server-only";
import { sendEmail } from "./email";

/** o Resend aceita poucos envios por segundo */
const EMAIL_GAP_MS = 600;

/** Vários avisos ao mesmo tempo, os e-mails um de cada vez */
export function queuedMailer(attempts = 1): typeof sendEmail {
  const mailer = pacedMailer(attempts);
  let last: Promise<unknown> = Promise.resolve();
  return (...mail) => {
    const mine = last.then(() => mailer(...mail));
    last = mine.catch(() => {});
    return mine;
  };
}

/**
 * `sendEmail` para quem manda vários seguidos: espera a folga entre um e outro. Chame um por vez.
 * `attempts`: tentativas por e-mail, para quem não tem outra rodada depois (use com a chave de repetição).
 */
export function pacedMailer(attempts = 1): typeof sendEmail {
  let last = 0;
  return async (...mail) => {
    for (let n = 1; ; n++) {
      const wait = last + EMAIL_GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const ok = await sendEmail(...mail);
      last = Date.now();
      if (ok || n >= attempts) return ok;
    }
  };
}
