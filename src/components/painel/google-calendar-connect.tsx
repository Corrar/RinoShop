"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck } from "lucide-react";
import { GoogleLogo } from "@/app/(auth)/social-links";
import { cn } from "@/lib/utils";

/** resultado da volta do Google (?agenda=…) em texto para o lojista */
const RESULT: Record<string, { ok: boolean; text: string }> = {
  conectada: { ok: true, text: "Google Agenda conectado. Os atendimentos que você aceitar aparecem lá na hora." },
  cancelado: { ok: false, text: "Você cancelou a conexão na tela do Google. Nada foi alterado." },
  "sem-permissao": { ok: false, text: "Faltou deixar marcada a permissão da agenda na tela do Google. Tente de novo e mantenha a caixinha marcada." },
  indisponivel: { ok: false, text: "A conexão com o Google Agenda ainda não está liberada. Tente mais tarde." },
  "muitas-tentativas": { ok: false, text: "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo." },
  erro: { ok: false, text: "Não deu para conectar ao Google Agenda agora. Tente de novo em instantes." },
};

/**
 * "Conectar Google Agenda": um toque, o lojista escolhe a conta e o Vitraa cria a agenda
 * "Vitraa · <loja>" lá, com cada atendimento aceito. É um link comum (GET) para o servidor,
 * que leva à tela de permissão do Google.
 */
export function GoogleCalendarConnect({
  status,
  result,
  connectHref,
  disconnectAction,
}: {
  /**
   * rota de servidor que leva à tela de permissão do Google (navegação completa, não é página do app).
   * null = recurso pausado no servidor: só dá para ver a conexão e desconectar
   */
  connectHref: string | null;
  /** conta conectada (null = não conectado) */
  status: { email: string; needsReconnect: boolean; failing: boolean } | null;
  /** valor de ?agenda= na volta do Google */
  result?: string;
  disconnectAction: () => Promise<{ ok: boolean; message: string }>;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const back = result && Object.hasOwn(RESULT, result) ? RESULT[result] : undefined;
  const button =
    "inline-flex h-12 items-center justify-center gap-2.5 rounded-full border-[1.5px] border-line-2 bg-white px-5 text-[14.5px] font-semibold text-ink transition-colors hover:border-ink";

  return (
    <div className="grid gap-3 rounded-[20px] border-[1.5px] border-line-2 p-4">
      <div>
        <p className="text-[14.5px] font-semibold text-ink">Google Agenda</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">
          Conecte uma vez e cada atendimento aceito entra sozinho na agenda &ldquo;Vitraa&rdquo; da sua conta Google. Pedido cancelado sai de lá.
        </p>
      </div>

      {back && !message && (
        <p
          role="status"
          className={cn("flex items-start gap-2 rounded-[14px] px-3 py-2 text-[13px] leading-snug", back.ok ? "bg-mint-soft text-[#2e7d4f]" : "bg-amber/15 text-fg")}
        >
          {back.ok ? <CircleCheck className="mt-px size-4 shrink-0" /> : <CircleAlert className="mt-px size-4 shrink-0" />}
          {back.text}
        </p>
      )}

      {status ? (
        <>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-ink">
            <GoogleLogo className="size-[18px]" />
            <span className="min-w-0 break-all">
              Conectado como <b className="font-semibold">{status.email || "sua conta Google"}</b>
            </span>
          </p>
          {status.needsReconnect && (
            <p className="rounded-[14px] bg-amber/15 px-3 py-2 text-[13px] leading-snug text-fg">
              O Google parou de aceitar a conexão (o acesso foi removido na sua conta). Conecte de novo para os atendimentos voltarem a aparecer.
            </p>
          )}
          {status.failing && (
            <p className="rounded-[14px] bg-amber/15 px-3 py-2 text-[13px] leading-snug text-fg">
              O último envio para o Google Agenda falhou. O Vitraa tenta de novo no próximo pedido e reenvia o que ficou para trás. Confira seus
              atendimentos no painel de pedidos.
            </p>
          )}
          {!connectHref && (
            <p className="rounded-[14px] bg-sunken px-3 py-2 text-[13px] leading-snug text-fg-2">
              A conexão com o Google Agenda está pausada no momento: novos atendimentos não estão sendo enviados.
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {status.needsReconnect && connectHref && (
              <a href={connectHref} className={button}>
                <GoogleLogo className="size-[18px]" /> Conectar de novo
              </a>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  try {
                    const r = await disconnectAction();
                    setMessage(r.message);
                    router.refresh();
                  } catch {
                    setMessage("Não deu para falar com o servidor. Confira a internet e tente de novo.");
                  }
                })
              }
              className="inline-flex h-10 items-center rounded-full px-4 text-[13.5px] font-semibold text-fg-2 underline-offset-4 transition-colors hover:text-ink hover:underline disabled:opacity-40"
            >
              {pending ? "Desconectando…" : "Desconectar"}
            </button>
          </div>
        </>
      ) : !connectHref ? null : (
        <>
          <a href={connectHref} className={cn(button, "justify-self-start")}>
            <GoogleLogo className="size-[18px]" /> Conectar Google Agenda
          </a>
          <p className="text-[12.5px] leading-snug text-fg-2">
            O Vitraa só cria e atualiza a agenda &ldquo;Vitraa&rdquo;. Ele não vê nem mexe nos seus outros compromissos. Salve as alterações da loja antes de
            conectar.
          </p>
        </>
      )}
      {message && (
        <p role="status" className="text-[12.5px] text-fg-2">
          {message}
        </p>
      )}
    </div>
  );
}
