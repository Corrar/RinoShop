import { enabledProviders } from "@/lib/oauth";
import { SocialLinks } from "./social-links";
import { FormMessage } from "@/components/ui/misc";

/**
 * "Continuar com a Apple" / "Continuar com o Google" das telas de login e cadastro.
 * Só aparecem os provedores com chaves neste servidor.
 */
export function SocialButtons({ next }: { next?: string }) {
  return <SocialLinks providers={enabledProviders()} next={next} />;
}

const ERRORS: Record<string, string> = {
  cancelado: "Login cancelado. Tente de novo quando quiser.",
  expirou: "A tentativa de login expirou. Toque no botão de novo.",
  indisponivel: "Esse jeito de entrar não está disponível agora. Use seu e-mail e senha.",
  "muitas-tentativas": "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
  desativada: "Esta conta está desativada. Fale com o suporte do Vitraa.",
  "sem-email": "Não recebemos seu e-mail do provedor. Permita compartilhar o e-mail ou entre com e-mail e senha.",
  "nao-confirmado": "O e-mail dessa conta ainda não foi confirmado no provedor. Entre com e-mail e senha.",
  social: "Não conseguimos concluir o login agora. Tente de novo em instantes.",
};

/** Aviso quando o login social volta com erro (/entrar?erro=…) */
export function SocialError({ code }: { code?: string | string[] }) {
  const key = typeof code === "string" ? code : undefined;
  const message = key ? ERRORS[key] : undefined;
  if (!message) return null;
  return (
    <div className="mb-4">
      <FormMessage state={{ ok: false, message }} />
    </div>
  );
}
