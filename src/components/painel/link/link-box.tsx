"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { ClipboardPaste } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cleanLink } from "@/lib/link-read/client";
import { Box } from "../addons/items-sheet";

/** O que a pessoa colou e confirmou. Fica com a tela, para voltar igual depois de uma tentativa */
export type LinkDraft = { url: string; mine: boolean };
export const emptyLink: LinkDraft = { url: "", mine: false };

const never = () => () => {};
const canPaste = () => typeof navigator.clipboard?.readText === "function";

/** Campo do link, a confirmação de que o conteúdo é da pessoa e o botão. Serve aos itens e aos trabalhos */
export function LinkBox({ title, example, confirm, action, draft, onDraft, onGo }: { title: string; example: string; confirm: string; action: string; draft: LinkDraft; onDraft: (d: LinkDraft) => void; onGo: (url: string) => void }) {
  const id = useId();
  const [wrong, setWrong] = useState<"url" | "mine" | null>(null);
  const [noPaste, setNoPaste] = useState(false);
  // no servidor não dá para saber: o botão aparece depois de montar. Com o link no campo ele só taparia o endereço
  const paste = useSyncExternalStore(never, canPaste, () => false) && !noPaste && !draft.url;
  const set = (d: Partial<LinkDraft>) => (setWrong(null), onDraft({ ...draft, ...d }));

  const go = () => {
    const url = cleanLink(draft.url);
    if (!url) return setWrong("url");
    if (!draft.mine) return setWrong("mine");
    onGo(url);
  };
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-4"
    >
      <div className="grid gap-2">
        <label htmlFor={id} className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </label>
        <div className="relative">
          <Input
            id={id}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
            value={draft.url}
            maxLength={5000}
            placeholder="Cole o link aqui"
            aria-invalid={wrong === "url" || undefined}
            aria-describedby={`${id}-nota`}
            onChange={(e) => set({ url: e.target.value })}
            className={`h-14! rounded-[18px]! text-[16px]! ${paste ? "pr-[104px]!" : ""}`}
          />
          {paste && (
            <button
              type="button"
              onClick={async () => {
                try {
                  const text = (await navigator.clipboard.readText()).trim();
                  if (text) set({ url: cleanLink(text) ?? text.slice(0, 500) });
                } catch {
                  // a pessoa não deixou, ou o navegador não deixa: cola com o dedo
                  setNoPaste(true);
                }
              }}
              className="absolute right-1.5 top-1.5 inline-flex h-11 items-center gap-1.5 rounded-[14px] bg-sunken px-3.5 text-[14px] font-semibold text-ink"
            >
              <ClipboardPaste className="size-4" aria-hidden /> Colar
            </button>
          )}
        </div>
        <p id={`${id}-nota`} role={wrong === "url" ? "alert" : undefined} className={wrong === "url" ? "text-[13.5px] font-medium text-danger-deep" : "text-[13.5px] text-fg-2"}>
          {wrong === "url" ? "Esse link não parece certo. Copie de novo, inteiro." : `Ex.: ${example}`}
        </p>
      </div>
      <div className="grid gap-1">
        <label className="-mx-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-2">
          <input type="checkbox" checked={draft.mine} aria-invalid={wrong === "mine" || undefined} onChange={(e) => set({ mine: e.target.checked })} className="peer sr-only" />
          <Box on={draft.mine} />
          <span className="text-[15px] font-medium text-ink">{confirm}</span>
        </label>
        {wrong === "mine" && (
          <p role="alert" className="text-[13.5px] font-medium text-danger-deep">
            Marque aqui antes de continuar.
          </p>
        )}
      </div>
      <Button type="submit" size="lg">
        {action}
      </Button>
    </form>
  );
}
