"use client";

import { useState } from "react";
import { Loader2, MessageSquareReply, Pencil } from "lucide-react";
import { FormMessage } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { useActionForm } from "./fields";

const QUICK = [
  "Muito obrigado pela avaliação! Volte sempre 😊",
  "Que bom que gostou! Esperamos você de novo.",
  "Obrigado pelo retorno — vamos melhorar nesse ponto.",
];

export function ReplyForm({
  reply,
  storeName,
  action,
}: {
  reply: string | null;
  storeName: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(reply ?? "");
  // texto enviado e o último publicado de verdade: o que está sendo digitado não conta como resposta
  const [sent, setSent] = useState("");
  const [published, setPublished] = useState<string | null | undefined>(undefined);
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    // só fecha quando publicou; na falha o texto e o erro continuam na tela
    if (state?.ok) {
      setPublished(sent.trim() || null);
      setText(sent);
      setEditing(false);
    }
  }
  const saved = published === undefined ? reply : published;

  if (!editing && saved) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5 rounded-[20px] bg-sunken/70 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-ink">
            <MessageSquareReply className="size-4 shrink-0 text-fg-3" />
            <span className="truncate">Resposta de {storeName}</span>
          </span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border-[1.5px] border-line-2 px-3 text-[12.5px] font-semibold text-ink transition-colors hover:border-ink"
          >
            <Pencil className="size-3" /> Editar
          </button>
        </div>
        <p className="whitespace-pre-line text-[14px] leading-relaxed text-fg">{saved}</p>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="flex">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
        >
          <MessageSquareReply className="size-4" /> Responder
        </button>
      </div>
    );
  }

  const invalid = Boolean(err("reply"));
  return (
    <form
      onSubmit={(e) => {
        setSent(text);
        onSubmit(e);
      }}
      className="grid gap-2.5"
    >
      <textarea
        name="reply"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        readOnly={pending}
        autoFocus
        maxLength={600}
        placeholder="Escreva uma resposta pública. Clientes adoram ser respondidos!"
        aria-label="Sua resposta"
        aria-invalid={invalid}
        className={cn(
          "min-h-24 w-full resize-y rounded-[20px] border-[1.5px] bg-card px-4 py-3 text-[14.5px] leading-relaxed text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink",
          invalid ? "border-danger" : "border-line-2",
        )}
      />
      {!text && !pending && (
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 sm:flex-wrap">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setText(q)}
              className="h-8 shrink-0 whitespace-nowrap rounded-full border-[1.5px] border-line-2 px-3 text-[12.5px] font-medium text-fg-2 transition-colors hover:border-ink hover:text-ink"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <FormMessage state={state?.ok ? null : state} />
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setEditing(false);
            setText(saved ?? "");
          }}
          className="inline-flex h-10 items-center rounded-full px-4 text-[13.5px] font-semibold text-fg-2 hover:bg-hover disabled:opacity-40"
          >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={pending || (!text.trim() && !saved)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-40"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <MessageSquareReply className="size-4" />}
          {text.trim() || !saved ? "Publicar resposta" : "Remover resposta"}
        </button>
      </div>
    </form>
  );
}
