"use client";

import { useState } from "react";
import { MessageSquareReply, Pencil } from "lucide-react";
import { Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/misc";
import type { ActionState } from "./action-state";
import { PendingButton, useActionForm } from "./fields";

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
  const [editing, setEditing] = useState(!reply);
  const [text, setText] = useState(reply ?? "");
  const saved = state?.ok ? text.trim() || null : reply;

  if (!editing && saved) {
    return (
      <div className="grid gap-1.5 rounded-2xl border-l-2 border-coral bg-sunken px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-fg-2">Resposta de {storeName}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs text-fg-3 hover:bg-hover hover:text-fg"
          >
            <Pencil className="size-3" /> Editar
          </button>
        </div>
        <p className="text-[13.5px] text-fg-2">{saved}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        onSubmit(e);
        if (text.trim()) setEditing(false);
      }}
      className="grid gap-2"
    >
      <Textarea
        name="reply"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        maxLength={600}
        placeholder="Escreva uma resposta pública. Clientes adoram ser respondidos!"
        aria-invalid={Boolean(err("reply"))}
      />
      {!text && (
        <div className="flex flex-wrap gap-1.5">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setText(q)}
              className="rounded-full border-[.5px] border-dashed border-line-2 px-2.5 py-1 text-left text-xs text-fg-3 hover:border-fg-3 hover:text-fg"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <FormMessage state={state?.ok ? null : state} />
        {reply && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        )}
        <PendingButton pending={pending} size="sm" disabled={!text.trim() && !reply}>
          <MessageSquareReply className="size-3.5" /> {text.trim() ? "Publicar resposta" : "Remover resposta"}
        </PendingButton>
      </div>
    </form>
  );
}
