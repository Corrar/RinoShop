import { renderEmail } from "./email-template";
import { helloName } from "./first-name";
import type { Provider } from "./oauth";
import { withProvider } from "./password-off";

/** O mesmo aviso por e-mail, para quem não leu na hora ou não reconhece a entrada */
export function passwordOffEmail(o: { name: string; provider: Provider; platformName: string; support: string; base: string }): { subject: string; html: string; text: string } {
  const mail = renderEmail({
    title: "Sua senha antiga foi desligada",
    intro: `${helloName(o.name)} Você entrou no ${o.platformName} com ${withProvider[o.provider]}. Por segurança, a senha antiga foi desligada e os outros aparelhos saíram da conta e pararam de receber avisos. Entre de novo neles com ${withProvider[o.provider]}.`,
    button: "Criar uma senha",
    url: `${o.base}/esqueci-senha`,
    outro: "Só crie uma senha se também quiser entrar com e-mail e senha. Se não foi você que entrou, fale com o suporte.",
    eyebrow: "Sua conta",
    preheader: `Agora você entra com ${withProvider[o.provider]}.`,
    support: o.support,
  });
  return { subject: `Sua senha antiga foi desligada · ${o.platformName}`, ...mail };
}
