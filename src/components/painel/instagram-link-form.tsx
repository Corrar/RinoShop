"use client";

import { useEffect, useRef } from "react";
import { Plus } from "lucide-react";
import { addInstagramLink } from "@/app/painel/instagram/actions";
import { parseInstagramPost } from "@/lib/instagram/links";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useActionForm } from "./fields";

/** Campo "Cole o link do post" + Adicionar. Limpa o campo quando o post entra; no erro, o link fica para corrigir. */
export function InstagramLinkForm({ disabled }: { disabled: boolean }) {
  const { state, pending, onSubmit } = useActionForm(addInstagramLink);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state?.ok && input.current) input.current.value = "";
  }, [state]);

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <label htmlFor="ig-link" className="text-[14px] font-semibold text-ink">
        Link do post ou do Reels
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={input}
          id="ig-link"
          name="link"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          required
          disabled={disabled}
          placeholder="https://www.instagram.com/p/…"
          aria-invalid={state && !state.ok ? true : undefined}
          aria-describedby="ig-link-msg"
          onPaste={(e) => {
            // colou e o link é válido: já adiciona, sem precisar tocar no botão
            const text = e.clipboardData.getData("text");
            if (parseInstagramPost(text).ok) {
              e.preventDefault();
              e.currentTarget.value = text.trim();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          className="h-12 w-full min-w-0 rounded-[14px] sm:flex-1 border border-line bg-bg px-4 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink disabled:opacity-60"
        />
        <Button type="submit" variant="ink" size="lg" disabled={disabled || pending} className="shrink-0">
          <Plus />
          {pending ? "Adicionando…" : "Adicionar"}
        </Button>
      </div>
      <p id="ig-link-msg" role="status" className={cn("min-h-5 text-[13.5px]", state ? (state.ok ? "text-mint" : "text-danger") : "text-fg-2")}>
        {state?.message ?? "Colou um link válido? Ele entra sozinho."}
      </p>
    </form>
  );
}
