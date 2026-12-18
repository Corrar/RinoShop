"use client";

import { useState } from "react";
import { Columns2, Images } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { ButtonLink } from "@/components/ui/button";
import { FormSection, PendingButton, useActionForm } from "@/components/painel/fields";
import { PhotoListInput } from "@/components/painel/photo-list-input";
import { savePortfolioItem } from "@/app/painel/trabalhos/actions";
import { PORTFOLIO_MAX_PHOTOS, type PortfolioKind } from "@/lib/portfolio";
import { cn } from "@/lib/utils";

export type PortfolioFormItem = {
  id: string;
  kind: PortfolioKind;
  title: string;
  details: string;
  description: string;
  images: string[];
  productId: string | null;
};

const KINDS: { id: PortfolioKind; title: string; text: string; icon: React.ReactNode }[] = [
  { id: "GALLERY", title: "Galeria", text: "De 1 a 10 fotos: um projeto, uma reforma, um bolo, um corte.", icon: <Images /> },
  { id: "BEFORE_AFTER", title: "Antes e depois", text: "Duas fotos que o cliente compara arrastando: lavagem, pintura, conserto.", icon: <Columns2 /> },
];

/** Formulário de um trabalho realizado (criar ou editar) */
export function PortfolioForm({
  item,
  products,
  health,
  isService,
}: {
  item?: PortfolioFormItem;
  products: { id: string; name: string }[];
  /** loja de saúde: só galeria */
  health: boolean;
  isService: boolean;
}) {
  const { state, pending, onSubmit, err } = useActionForm(savePortfolioItem);
  const [kind, setKind] = useState<PortfolioKind>(item?.kind === "BEFORE_AFTER" && !health ? "BEFORE_AFTER" : "GALLERY");
  const ba = kind === "BEFORE_AFTER";
  const word = isService ? "serviço" : "produto";

  return (
    <form onSubmit={onSubmit} className="grid gap-5" noValidate>
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="kind" value={kind} />

      {state && !state.ok && state.message && (
        <p role="alert" className="rounded-[16px] bg-coral-soft px-4 py-3 text-[14px] text-coral">
          {state.message}
        </p>
      )}

      <FormSection title="Tipo do trabalho" icon={<Images />}>
        {health ? (
          <p className="text-[13.5px] leading-snug text-fg-2">
            Lojas de saúde usam só a galeria: os conselhos profissionais limitam fotos de antes e depois.
          </p>
        ) : (
          <div role="radiogroup" aria-label="Tipo do trabalho" className="grid gap-3 sm:grid-cols-2">
            {KINDS.map((k) => {
              const on = kind === k.id;
              return (
                <label
                  key={k.id}
                  className={cn(
                    "flex cursor-pointer gap-3 rounded-[20px] border-[1.5px] p-4 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10",
                    on ? "border-ink" : "border-line-2 hover:border-fg-3",
                  )}
                >
                  <input type="radio" name="kind-choice" checked={on} onChange={() => setKind(k.id)} className="sr-only" />
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] [&_svg]:size-[18px]", on ? "border-ink text-ink" : "border-line-2 text-fg-2")}>
                    {k.icon}
                  </span>
                  <span className="grid gap-0.5">
                    <b className="text-[15px] font-semibold text-ink">{k.title}</b>
                    <span className="text-[12.5px] leading-snug text-fg-2">{k.text}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {err("kind") && <p className="text-xs text-danger">{err("kind")?.[0]}</p>}
      </FormSection>

      <FormSection title="Fotos" description={ba ? "As duas fotos ficam quadradas e do mesmo tamanho, para a comparação ficar certinha." : "Fotos boas vendem: luz do dia e o trabalho inteiro aparecendo."}>
        {ba ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Antes">
              <ImageInput name="before" defaultValue={item?.kind === "BEFORE_AFTER" ? item.images[0] : null} aspect="product" crop label="Foto de antes" />
            </Field>
            <Field label="Depois">
              <ImageInput name="after" defaultValue={item?.kind === "BEFORE_AFTER" ? item.images[1] : null} aspect="product" crop label="Foto de depois" />
            </Field>
          </div>
        ) : (
          // um antes e depois que virou galeria (loja de saúde, ou troca de tipo) leva as duas fotos junto
          <PhotoListInput name="images" defaultValue={item?.images ?? []} max={PORTFOLIO_MAX_PHOTOS} />
        )}
        {err("images") && <p className="text-xs text-danger">{err("images")?.[0]}</p>}
      </FormSection>

      <FormSection title="Sobre o trabalho">
        <Field label="Título" error={err("title")}>
          <Input name="title" defaultValue={item?.title} maxLength={60} required placeholder={isService ? "Ex.: Polimento do Civic" : "Ex.: Bolo de aniversário da Ana"} />
        </Field>
        <Field label="Detalhes (opcional)" hint="Uma linha curta, ex.: 180 m² · 2025 ou Prazo: 2 dias" error={err("details")}>
          <Input name="details" defaultValue={item?.details} maxLength={60} />
        </Field>
        <Field label="Descrição (opcional)" error={err("description")}>
          <Textarea name="description" defaultValue={item?.description} maxLength={400} rows={3} placeholder="Conte o que foi feito, o material usado, o resultado." />
        </Field>
        <Field label={`Ligar a um ${word} (opcional)`} hint={`No trabalho aparece o botão "Ver ${word}", que abre a ficha dele.`} error={err("productId")}>
          <Select name="productId" defaultValue={item?.productId ?? ""}>
            <option value="">Nenhum</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </FormSection>

      <div className="flex items-center justify-end gap-2">
        <ButtonLink href="/painel/trabalhos" variant="ghost" size="lg">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant="ink">
          Salvar trabalho
        </PendingButton>
      </div>
    </form>
  );
}
