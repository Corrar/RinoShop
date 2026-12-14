import { enabledProviders, type Provider } from "@/lib/oauth";
import { FormMessage } from "@/components/ui/misc";

/**
 * "Continuar com a Apple" / "Continuar com o Google". Só aparecem os provedores com
 * chaves neste servidor. Seguem o padrão visual de cada empresa (exigência das lojas
 * de apps): Apple preto com a maçã branca; Google branco com o "G" colorido.
 * São links comuns (GET) para a rota que inicia o login.
 */
export function SocialButtons({ next }: { next?: string }) {
  const providers = enabledProviders();
  if (providers.length === 0) return null;
  const href = (p: Provider) => `/api/auth/${p}${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="grid gap-2.5">
      {providers.includes("apple") && (
        <a
          href={href("apple")}
          className="press flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-black text-[15.5px] font-semibold text-white transition-opacity hover:opacity-90"
        >
          <AppleLogo className="size-[19px] -translate-y-px" />
          Continuar com a Apple
        </a>
      )}
      {providers.includes("google") && (
        <a
          href={href("google")}
          className="press flex h-[52px] items-center justify-center gap-2.5 rounded-full border-[1.5px] border-[#dadce0] bg-white text-[15.5px] font-semibold text-[#1f1f1f] transition-colors hover:bg-[#f8f9fa]"
        >
          <GoogleLogo className="size-[18px]" />
          Continuar com o Google
        </a>
      )}
      <div className="my-3 flex items-center gap-3 text-[12.5px] font-medium text-fg-3" aria-hidden="true">
        <span className="h-px flex-1 bg-line-2" />
        ou com e-mail
        <span className="h-px flex-1 bg-line-2" />
      </div>
    </div>
  );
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

function AppleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 17 20" className={className} aria-hidden="true" fill="currentColor">
      <path d="M14.04 10.62c-.02-2.13 1.74-3.15 1.82-3.2-1-1.45-2.54-1.65-3.08-1.67-1.31-.13-2.56.77-3.22.77-.67 0-1.69-.75-2.78-.73-1.43.02-2.75.83-3.48 2.11-1.49 2.58-.38 6.4 1.07 8.49.71 1.02 1.55 2.17 2.65 2.13 1.07-.04 1.47-.69 2.76-.69 1.28 0 1.65.69 2.77.67 1.15-.02 1.87-1.04 2.57-2.07.81-1.18 1.14-2.33 1.16-2.39-.03-.01-2.22-.85-2.24-3.42ZM11.93 4.37c.59-.71.98-1.7.87-2.69-.84.03-1.86.56-2.47 1.27-.54.62-1.02 1.63-.89 2.6.94.07 1.9-.48 2.49-1.18Z" />
    </svg>
  );
}

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
