"use client";

import { useState, useTransition } from "react";
import { Copy, Eye, Loader2 } from "lucide-react";
import { showCpf } from "@/app/admin/motoboys/actions";
import { toast } from "@/components/ui/toast";
import { reportActionFailure } from "@/lib/safe-action";

/** Texto que se copia para o site oficial */
export function CopyText({ text, label }: { text: string; label: string }) {
  return (
    <button
      type="button"
      className="press inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold tabular-nums text-ink"
      aria-label={`Copiar ${label}: ${text}`}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(
          () => toast.success(`${label[0].toUpperCase()}${label.slice(1)}: copiado.`),
          () => toast("Não deu para copiar. Segure o dedo no texto.", "error"),
        )
      }
    >
      {text} <Copy className="size-3.5 text-fg-3" aria-hidden />
    </button>
  );
}

/** O CPF só vem do servidor quando o dono toca, e cada abertura fica registrada */
export function ShowCpf({ profileId }: { profileId: string }) {
  const [cpf, setCpf] = useState("");
  const [pending, start] = useTransition();
  if (cpf) return <CopyText text={cpf} label="CPF" />;
  return (
    <button
      type="button"
      disabled={pending}
      className="press inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-coral"
      onClick={() =>
        start(async () => {
          try {
            const r = await showCpf(profileId);
            if (r.ok) setCpf(r.cpf);
            else toast.error(r.message);
          } catch (e) {
            reportActionFailure(e);
          }
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Eye className="size-4" aria-hidden />} Ver CPF
    </button>
  );
}
