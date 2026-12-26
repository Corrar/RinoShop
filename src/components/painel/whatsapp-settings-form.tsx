"use client";

import { useState } from "react";
import { saveWhatsAppSettingsAction } from "@/app/painel/whatsapp/actions";
import { GREETING_MAX, greetingText } from "@/lib/whatsapp/bot";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { useActionForm } from "./fields";

function Switch({ name, defaultChecked, title, hint }: { name: string; defaultChecked: boolean; title: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-[18px] bg-bg px-4 py-3.5">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-[13.5px] leading-snug text-fg-2">{hint}</span>
      </span>
      <span className="relative mt-0.5 shrink-0">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} role="switch" className="peer sr-only" />
        <span className="block h-6 w-10 rounded-full bg-black/15 transition-colors peer-checked:bg-mint peer-focus-visible:ring-2 peer-focus-visible:ring-ink/40" />
        <span className="pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

/** Liga/desliga o robô e os avisos, e a saudação do lojista com a prévia de como chega no celular */
export function WhatsAppSettingsForm({
  storeName,
  storeLink,
  kind,
  garage,
  autoReply,
  statusUpdates,
  greeting,
}: {
  storeName: string;
  storeLink: string;
  kind: StoreKind;
  /** garagem sem produtos: a página mostra os veículos */
  garage: boolean;
  autoReply: boolean;
  statusUpdates: boolean;
  greeting: string;
}) {
  const { state, pending, onSubmit } = useActionForm(saveWhatsAppSettingsAction);
  const [text, setText] = useState(greeting);
  const preview = greetingText({ storeName, customerName: "Maria", custom: text, openLabel: "", open: true, link: storeLink, kind, garage });

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
      <div className="grid content-start gap-3">
        <Switch
          name="autoReply"
          defaultChecked={autoReply}
          title="Responder quem chamar"
          hint={`Na primeira mensagem do cliente, o Vitraa manda a saudação com o link ${garage ? "dos seus veículos" : `do seu ${catalogWord(kind)}`}. Depois, no máximo uma vez a cada 12 horas.`}
        />
        <Switch
          name="statusUpdates"
          defaultChecked={statusUpdates}
          title="Avisar o andamento do pedido"
          hint="Quando você aceita, despacha ou finaliza um pedido no painel, o cliente recebe o aviso no WhatsApp, pelo número da loja."
        />
        <div className="grid gap-2">
          <label htmlFor="wa-greeting" className="text-[14px] font-semibold text-ink">
            Saudação (opcional)
          </label>
          <textarea
            id="wa-greeting"
            name="greeting"
            rows={3}
            maxLength={GREETING_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Olá, Maria! Você está falando com ${storeName}.`}
            className="min-h-[88px] w-full resize-y rounded-[14px] border border-line bg-bg px-4 py-3 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink"
          />
          <p className="text-[12.5px] text-fg-2">
            {text.length}/{GREETING_MAX}. Em branco, usamos a saudação padrão com o primeiro nome do cliente. O link {garage ? "dos veículos" : `do ${catalogWord(kind)}`} entra sempre.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="ink" size="lg" disabled={pending}>
            {pending ? "Salvando…" : "Salvar"}
          </Button>
          <p role="status" className={cn("text-[13.5px]", state?.ok ? "text-mint" : "text-danger")}>
            {state?.message ?? ""}
          </p>
        </div>
      </div>

      {/* prévia: balão de conversa como no celular do cliente */}
      <div className="grid content-start gap-2">
        <p className="text-[14px] font-semibold text-ink">Como chega para o cliente</p>
        <div className="rounded-[22px] bg-[#efe7dd] p-4 dark:bg-[#1c2a24]">
          <div className="ml-auto mb-3 w-fit max-w-[85%] rounded-[14px] rounded-tr-[4px] bg-[#d9fdd3] px-3 py-2 text-[14px] text-[#111] shadow-[0_1px_1px_rgb(0_0_0/.08)] dark:bg-[#005c4b] dark:text-white">
            Oi, vocês estão abertos?
          </div>
          <div className="w-fit max-w-[92%] whitespace-pre-wrap break-words rounded-[14px] rounded-tl-[4px] bg-white px-3 py-2 text-[14px] leading-snug text-[#111] shadow-[0_1px_1px_rgb(0_0_0/.08)] dark:bg-[#202c33] dark:text-white">
            {preview}
          </div>
        </div>
      </div>
    </form>
  );
}
