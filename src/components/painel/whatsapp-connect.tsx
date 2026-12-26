"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { connectWhatsApp } from "@/app/painel/whatsapp/actions";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button } from "@/components/ui/button";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { loadFacebookSdk } from "./facebook-sdk";
import { readSignupMessage, type SignupSession } from "@/lib/whatsapp/signup-message";

/* ==========================================================================
   Botão do Cadastro Incorporado da Meta (WhatsApp Business, com coexistência: o lojista
   continua usando o app dele no celular). O SDK do Facebook abre a janela da Meta; no fim
   chegam o código (pelo FB.login) e os ids do número (por postMessage). Com os dois em mãos,
   o servidor troca o código pelo token. O script entra pelo 'strict-dynamic' do CSP do painel.
   ========================================================================== */

export function WhatsAppConnect({
  appId,
  configId,
  graphVersion,
  label = "Conectar WhatsApp",
  variant = "ink",
}: {
  appId: string;
  configId: string;
  graphVersion: string;
  label?: string;
  variant?: "ink" | "secondary";
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, start] = useTransition();
  const code = useRef<string | null>(null);
  const session = useRef<SignupSession | null>(null);

  // `attempt`: cada "Tentar de novo" carrega o SDK outra vez
  useEffect(
    () =>
      loadFacebookSdk({
        onReady: () => {
          window.FB?.init({ appId, autoLogAppEvents: true, xfbml: false, version: graphVersion });
          setFailed(false);
          setReady(true);
        },
        onFail: () => setFailed(true),
      }),
    [appId, graphVersion, attempt],
  );
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  const finish = () => {
    if (!code.current || !session.current) return;
    const payload = { code: code.current, ...session.current };
    code.current = null;
    session.current = null;
    start(async () => {
      const r = await runAction(() => connectWhatsApp(payload));
      setOpen(false);
      if (!r) return;
      setResult(r);
      if (r.ok) router.refresh();
    });
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const m = readSignupMessage(e.origin, e.data);
      if (!m) return;
      if ("cancelled" in m || "noNumber" in m) {
        code.current = null;
        setOpen(false);
        setResult({
          ok: false,
          message: "cancelled" in m ? "Cadastro cancelado. Nada foi alterado." : "O cadastro terminou sem escolher o número da loja. Toque em Conectar e escolha o número.",
        });
        return;
      }
      session.current = m.done;
      finish();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // finish só lê refs e funções estáveis
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = () => {
    if (!window.FB) return;
    setResult(null);
    setOpen(true);
    code.current = null;
    session.current = null;
    window.FB.login(
      (r) => {
        const c = r.authResponse?.code;
        if (!c) {
          setOpen(false);
          // sem código e sem aviso de fim: a janela foi fechada antes de terminar
          if (!session.current) setResult({ ok: false, message: "A janela da Meta foi fechada antes do fim. Toque em Conectar para tentar de novo." });
          return;
        }
        code.current = c;
        finish();
        // o código chegou mas a Meta não mandou os dados do número: não deixa o botão preso
        if (!session.current)
          setTimeout(() => {
            if (code.current !== c) return;
            code.current = null;
            setOpen(false);
            setResult({ ok: false, message: "Não recebemos o número escolhido na janela da Meta. Toque em Conectar para tentar de novo." });
          }, 15_000);
      },
      { config_id: configId, response_type: "code", override_default_response_type: true, extras: { version: "v5" } },
    );
  };

  const busy = open || saving;
  return (
    <div className="grid gap-2">
      <Button type="button" variant={variant} size="lg" onClick={failed ? retry : connect} disabled={!failed && (!ready || busy)} className="w-full sm:w-auto">
        {busy ? <Loader2 className="animate-spin" /> : <WhatsAppIcon className="size-[18px]" />}
        {failed ? "Tentar de novo" : saving ? "Conectando…" : open ? "Termine na janela da Meta…" : ready ? label : "Carregando…"}
      </Button>
      <p role="status" className={cn("min-h-5 text-[13.5px]", result?.ok ? "text-mint" : failed || result ? "text-danger" : "text-fg-2")}>
        {failed ? "Não conseguimos abrir a janela da Meta. Desligue o bloqueador de anúncios ou confira a internet." : (result?.message ?? "")}
      </p>
    </div>
  );
}
