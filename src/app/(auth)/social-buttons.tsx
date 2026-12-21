import { FormMessage } from "@/components/ui/misc";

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

/** Aviso quando o login social volta com erro (/entrar?erro=…). `dark`: na tela de boas-vindas (vermelha) */
export function SocialError({ code, dark = false }: { code?: string | string[]; dark?: boolean }) {
  const key = typeof code === "string" ? code : undefined;
  const message = key ? ERRORS[key] : undefined;
  if (!message) return null;
  if (dark) {
    return (
      <p role="alert" className="mb-5 flex gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-[14px] leading-snug text-on-ink">
        <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rounded-full bg-white" />
        {message}
      </p>
    );
  }
  return (
    <div className="mb-4">
      <FormMessage state={{ ok: false, message }} />
    </div>
  );
}
