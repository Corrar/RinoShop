"use client";

import { useState, useTransition } from "react";
import { CalendarDays, Check, Copy, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

type Result = { ok: boolean; url: string | null; message: string };

/**
 * Link secreto da agenda da loja: o lojista cola uma vez no Google Agenda (ou no iPhone,
 * no Outlook) e os atendimentos aceitos aparecem lá. Quem tem o link vê os pedidos,
 * então dá para trocar ou desativar.
 */
export function CalendarLink({
  initialUrl,
  action,
  alternative = false,
}: {
  /** há o botão "Conectar Google Agenda" acima: este vira a opção para outras agendas */
  alternative?: boolean;
  initialUrl: string | null;
  action: (a: "create" | "rotate" | "disable") => Promise<Result>;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const run = (a: "create" | "rotate" | "disable") =>
    start(async () => {
      // falha de rede não pode jogar o lojista para a tela de erro no meio da edição da loja
      try {
        const r = await action(a);
        setUrl(r.url);
        setMessage(r.message);
      } catch {
        setMessage("Não deu para falar com o servidor. Confira a internet e tente de novo.");
      }
      setCopied(false);
    });
  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setMessage("Não deu para copiar. Toque no link e copie na mão.");
    }
  }
  const pill = "inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-40";

  return (
    <div className="grid gap-3 rounded-[20px] border-[1.5px] border-line-2 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[18px]">
          <CalendarDays />
        </span>
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold text-ink">{alternative ? "Outras agendas (iPhone, Outlook)" : "Ver os atendimentos no Google Agenda"}</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">
            {alternative
              ? "Não usa Google? Assine este link na agenda do iPhone ou no Outlook e veja os pedidos aceitos lá."
              : "Os pedidos que você aceitar, com dia e período, aparecem na sua agenda. Funciona também na agenda do iPhone e no Outlook."}
          </p>
        </div>
      </div>

      {url ? (
        <>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <input
              readOnly
              value={url}
              aria-label="Link da agenda"
              onFocus={(e) => e.currentTarget.select()}
              className="h-11 min-w-0 rounded-[14px] bg-sunken px-3 text-[13px] text-ink outline-none focus:ring-[1.5px] focus:ring-ink"
            />
            <button type="button" onClick={copy} className={cn(pill, "justify-center bg-ink text-on-ink")}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copiado" : "Copiar link"}
            </button>
          </div>
          <ol className="grid list-decimal gap-1 pl-5 text-[12.5px] leading-snug text-fg-2">
            <li>Copie o link acima.</li>
            <li>
              No computador, abra o Google Agenda e clique no <b className="font-semibold text-ink">+</b> ao lado de &ldquo;Outras agendas&rdquo;.
            </li>
            <li>
              Escolha <b className="font-semibold text-ink">Do URL</b>, cole o link e confirme. A agenda aparece também no celular.
            </li>
          </ol>
          <p className="text-[12.5px] leading-snug text-fg-2">
            O Google atualiza agendas assinadas de tempos em tempos, e pode levar algumas horas. Para um pedido aparecer na hora, use o botão
            &ldquo;Adicionar ao Google Agenda&rdquo; dentro do pedido.
          </p>
          <p className="rounded-[14px] bg-amber/15 px-3 py-2 text-[12.5px] leading-snug text-fg">
            Quem tiver este link vê seus atendimentos: nome, WhatsApp, endereço e respostas dos clientes. Não compartilhe. Se ele vazar, gere um novo.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" disabled={pending} onClick={() => run("rotate")} className={cn(pill, "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink")}>
              <RefreshCw className="size-4" /> Gerar link novo
            </button>
            <button type="button" disabled={pending} onClick={() => run("disable")} className={cn(pill, "text-fg-2 underline-offset-4 hover:text-ink hover:underline")}>
              Desativar
            </button>
          </div>
        </>
      ) : (
        <button type="button" disabled={pending} onClick={() => run("create")} className={cn(pill, "justify-self-start border-[1.5px] border-ink text-ink hover:bg-ink hover:text-on-ink")}>
          <CalendarDays className="size-4" /> {pending ? "Criando…" : "Criar link da agenda"}
        </button>
      )}
      {message && (
        <p role="status" className="text-[12.5px] text-fg-2">
          {message}
        </p>
      )}
    </div>
  );
}
