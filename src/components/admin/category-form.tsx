"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm } from "./action-form";
import type { FormAction } from "./action-state";
import { CATEGORY_ICON_NAMES, CategoryIcon } from "@/components/brand/category-icon";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, readableOn } from "@/lib/utils";

export type CategoryValue = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  keywords: string;
  active: boolean;
};

const SWATCHES = ["#EE5641", "#FFB938", "#12B886", "#C9B8FF", "#DE48AD", "#6CC4FF", "#FF7A45", "#4FD1C5", "#F6AD55", "#A0AEC0"];

export function CategoryForm({ action, category }: { action: FormAction; category?: CategoryValue | null }) {
  const [icon, setIcon] = useState(category?.icon ?? "Store");
  const [color, setColor] = useState(category?.color ?? "#EE5641");
  const [name, setName] = useState(category?.name ?? "");
  const reset = () => {
    if (category) return;
    setIcon("Store");
    setColor("#EE5641");
    setName("");
  };

  return (
    <ActionForm action={action} className="grid grid-cols-1 gap-4" onSuccess={reset}>
      {(state) => (
        <>
          {category && <input type="hidden" name="id" value={category.id} />}
          <input type="hidden" name="icon" value={icon} />

          {/* prévia do chip como aparece no app */}
          <div className="flex items-center gap-3 rounded-2xl bg-sunken p-3">
            <span className="grid grid-cols-1 size-12 place-items-center rounded-2xl shadow-[inset_0_1px_0_rgb(255_255_255/.35)]" style={{ background: color, color: readableOn(color) }}>
              <CategoryIcon name={icon} className="size-5" />
            </span>
            <span className="grid grid-cols-1 leading-tight">
              <b className="font-display text-[17px] font-semibold tracking-tight">{name || "Nome da categoria"}</b>
              <small className="text-[12px] text-fg-3">prévia no app</small>
            </span>
          </div>

          <div className="grid grid-cols-2 items-start gap-3">
            <Field label="Nome" error={state?.errors?.name}>
              <Input name="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Padarias" />
            </Field>
            <Field label="Endereço (slug)" error={state?.errors?.slug} hint="automático">
              <Input name="slug" defaultValue={category?.slug} placeholder="padarias" />
            </Field>
          </div>

          <Field label="Ícone" error={state?.errors?.icon}>
            <div className="grid max-h-44 grid-cols-8 gap-1.5 overflow-y-auto rounded-2xl bg-sunken p-2 sm:grid-cols-10" role="radiogroup" aria-label="Ícone">
              {CATEGORY_ICON_NAMES.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={icon === n}
                  title={n}
                  onClick={() => setIcon(n)}
                  className={cn(
                    "grid aspect-square place-items-center rounded-xl text-fg-2 transition-colors hover:bg-hover hover:text-fg",
                    icon === n && "bg-fg text-ink hover:bg-fg hover:text-ink",
                  )}
                >
                  <CategoryIcon name={n} className="size-4" />
                </button>
              ))}
            </div>
          </Field>

          <Field label="Cor" error={state?.errors?.color}>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Cor ${c}`}
                  className={cn("size-7 rounded-full ring-offset-2 ring-offset-card transition-transform hover:scale-110", color.toLowerCase() === c.toLowerCase() && "ring-2 ring-fg")}
                  style={{ background: c }}
                />
              ))}
              <label className="relative ml-1 inline-flex items-center gap-2 text-[12.5px] text-fg-3">
                <input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" />
                <Input name="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 !w-24 px-2.5 font-mono text-[12.5px]" />
              </label>
            </div>
          </Field>

          <Field
            label="Palavras-chave da busca"
            hint="Sinônimos separados por vírgula. Ex.: pão, padaria, confeitaria, café da manhã"
            error={state?.errors?.keywords}
          >
            <Textarea name="keywords" rows={3} defaultValue={category?.keywords.split(",").join(", ")} placeholder="sinônimos que levam a esta categoria" />
          </Field>

          <Switch name="active" label="Visível no app" defaultChecked={category?.active ?? true} />

          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton pendingText="Salvando…">{category ? "Salvar categoria" : "Criar categoria"}</SubmitButton>
            {category && (
              <Link href="/admin/categorias" className="px-3 text-[13px] text-fg-3 hover:text-fg">
                Cancelar
              </Link>
            )}
          </div>
        </>
      )}
    </ActionForm>
  );
}
