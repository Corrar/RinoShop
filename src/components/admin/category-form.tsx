"use client";

import Link from "next/link";
import { useState } from "react";
import { useLeave } from "@/components/ui/use-leave";
import { ActionForm } from "./action-form";
import type { FormAction } from "./action-state";
import { CATEGORY_ICON_NAMES, CategoryIcon } from "@/components/brand/category-icon";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, readableOn } from "@/lib/utils";
import { plural } from "./texts";

export type CategoryValue = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  keywords: string;
  active: boolean;
};

const LIST = "/admin/categorias";
const SWATCHES = ["#EA1D2C", "#FF5A1F", "#FCBB00", "#50A773", "#00A3A3", "#2F80ED", "#8C3FE6", "#E0457B", "#8D6E63", "#717171"];

export function CategoryForm({
  action,
  category,
  visibleStores = 0,
}: {
  action: FormAction;
  category?: CategoryValue | null;
  /** lojas que somem do app se a categoria for desligada */
  visibleStores?: number;
}) {
  // salvar e cancelar voltam à lista de onde veio, e o Voltar seguinte sai da página
  const leave = useLeave(LIST);
  const [icon, setIcon] = useState(category?.icon ?? "Store");
  const [color, setColor] = useState(category?.color ?? "#EA1D2C");
  const [name, setName] = useState(category?.name ?? "");
  const reset = () => {
    if (category) return;
    setIcon("Store");
    setColor("#EA1D2C");
    setName("");
  };

  return (
    <ActionForm action={action} className="grid grid-cols-1 gap-4" onSuccess={reset} goTo={category ? leave : undefined}>
      {(state) => (
        <>
          {category && <input type="hidden" name="id" value={category.id} />}
          <input type="hidden" name="icon" value={icon} />

          {/* prévia do chip como aparece no app */}
          <div className="flex items-center gap-4 rounded-2xl border border-line p-3">
            <span className="grid w-[76px] shrink-0 justify-items-center gap-1.5">
              <span className="grid size-[68px] place-items-center rounded-2xl bg-sunken">
                <span className="grid size-10 place-items-center rounded-full" style={{ background: color, color: readableOn(color) }}>
                  <CategoryIcon name={icon} className="size-5" />
                </span>
              </span>
              <span className="w-full truncate text-center text-[12px] font-medium text-ink">{name || "Categoria"}</span>
            </span>
            <span className="grid grid-cols-1 leading-tight">
              <b className="text-[16px] font-semibold text-ink">{name || "Nome da categoria"}</b>
              <small className="text-[12.5px] text-fg-2">Prévia do atalho na página inicial</small>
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
            <div className="grid max-h-44 grid-cols-8 gap-1.5 overflow-y-auto rounded-[20px] bg-card shadow-float p-2 sm:grid-cols-10" role="radiogroup" aria-label="Ícone">
              {CATEGORY_ICON_NAMES.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={icon === n}
                  title={n}
                  onClick={() => setIcon(n)}
                  className={cn(
                    "grid aspect-square place-items-center rounded-xl transition-colors",
                    icon === n ? "bg-coral-soft text-coral ring-1 ring-coral" : "text-fg-2 hover:bg-sunken hover:text-ink",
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
                  className={cn("size-7 rounded-full ring-offset-2 ring-offset-card transition-transform hover:scale-110", color.toLowerCase() === c.toLowerCase() && "ring-2 ring-coral")}
                  style={{ background: c }}
                />
              ))}
              <label className="relative ml-1 inline-flex items-center gap-2 text-[12.5px] text-fg-3">
                <input type="color" aria-label="Escolher a cor da categoria" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} className="size-7 cursor-pointer overflow-hidden rounded-full border border-line-2 bg-transparent p-0" />
                <Input name="color" aria-label="Cor da categoria (código hex)" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 !w-28 px-2.5 uppercase tabular-nums text-[12.5px]" />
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

          <Switch
            name="active"
            label="Visível no app"
            description={visibleStores > 0 ? `Se você desligar, ${plural(visibleStores, "loja sai", "lojas saem")} do app.` : undefined}
            defaultChecked={category?.active ?? true}
          />

          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton pendingText="Salvando…">{category ? "Salvar categoria" : "Criar categoria"}</SubmitButton>
            {category && (
              <Link
                href={LIST}
                scroll={false}
                onNavigate={(e) => {
                  e.preventDefault();
                  leave();
                }}
                className="px-3 text-[13px] text-fg-3 hover:text-fg">
                Cancelar
              </Link>
            )}
          </div>
        </>
      )}
    </ActionForm>
  );
}
