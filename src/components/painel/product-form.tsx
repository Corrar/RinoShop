"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { ImageOff, Trash2 } from "lucide-react";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { splitTags } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { FormSection, MoneyInput, PendingButton, TagInput, useActionForm, useHiddenInputValue } from "./fields";
import { ActionButton } from "./confirm-button";

export type ProductFormData = {
  id?: string;
  name: string;
  description: string;
  price: number | null;
  promoPrice: number | null;
  imageUrl: string | null;
  section: string;
  tags: string;
  available: boolean;
  featured: boolean;
  sortOrder: number;
};

export function ProductForm({
  product,
  sections,
  action,
  deleteAction,
}: {
  product: ProductFormData;
  sections: string[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const ref = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(centsToInput(product.price));
  const [promo, setPromo] = useState(centsToInput(product.promoPrice));
  const [tags, setTags] = useState(splitTags(product.tags));
  const image = useHiddenInputValue(ref, "imageUrl", product.imageUrl ?? "");

  const priceCents = price ? parseMoney(price) : 0;
  const promoCents = promo ? parseMoney(promo) : 0;
  const hasPromo = promoCents > 0 && promoCents < priceCents;

  return (
    <form ref={ref} onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
      {product.id && <input type="hidden" name="id" value={product.id} />}

      <div className="grid gap-5">
        <FormSection title="Informações" description="Nome, descrição e preço como o cliente vai ver.">
          <Field label="Nome" htmlFor="name" error={err("name")}>
            <Input
              id="name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: X-Salada artesanal"
              maxLength={80}
              required
            />
          </Field>
          <Field label="Descrição" htmlFor="description" error={err("description")} hint="Ingredientes, tamanho, sabores…">
            <Textarea id="description" name="description" defaultValue={product.description} maxLength={400} rows={3} />
          </Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Preço" htmlFor="price" error={err("price")}>
              <MoneyInput id="price" name="price" value={price} onChange={(e) => setPrice(e.target.value)} required />
            </Field>
            <Field
              label="Preço promocional (opcional)"
              htmlFor="promoPrice"
              error={err("promoPrice")}
              hint="O preço normal aparece riscado."
            >
              <MoneyInput id="promoPrice" name="promoPrice" value={promo} onChange={(e) => setPromo(e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Organização" description="Em qual seção do seu cardápio/catálogo ele aparece.">
          <div className="grid items-start gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Seção" htmlFor="section" error={err("section")} hint="Ex.: Lanches, Bebidas, Sobremesas, Serviços.">
              <Input id="section" name="section" list="sections" defaultValue={product.section} placeholder="Destaques" />
              <datalist id="sections">
                {sections.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            <Field label="Ordem" htmlFor="sortOrder" hint="Menor aparece antes.">
              <Input id="sortOrder" name="sortOrder" type="number" min={0} defaultValue={product.sortOrder} />
            </Field>
          </div>
          <Field label="Etiquetas" hint="Ajudam na busca. Ex.: vegano, sem glúten, 500ml.">
            <TagInput name="tags" value={tags} onChange={setTags} max={10} />
          </Field>
          <div className="grid gap-4 rounded-xl border border-line p-4">
            <Switch
              name="available"
              defaultChecked={product.available}
              label="Disponível"
              description="Desligue quando acabar no estoque — o produto aparece como esgotado."
            />
            <Switch
              name="featured"
              defaultChecked={product.featured}
              label="Destaque da loja"
              description="Aparece primeiro na sua página."
            />
          </div>
        </FormSection>
      </div>

      <aside className="grid gap-4 lg:sticky lg:top-6">
        <FormSection title="Foto">
          <ImageInput name="imageUrl" defaultValue={product.imageUrl} aspect="wide" label="Enviar foto do produto" />
        </FormSection>
        <div className="rounded-2xl border border-line bg-white p-4">
          <div className="eyebrow mb-3">Prévia no cardápio</div>
          <div className="flex gap-3 border-t border-line pt-3">
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[14px] font-semibold text-ink">{name || "Nome do produto"}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13.5px]">
                <b className={hasPromo ? "font-semibold text-[#2e7d4f]" : "font-semibold text-ink"}>
                  {money(hasPromo ? promoCents : priceCents)}
                </b>
                {hasPromo && <s className="text-xs text-fg-3">{money(priceCents)}</s>}
                {hasPromo && priceCents > 0 && (
                  <span className="rounded bg-mint px-1 py-px text-[10.5px] font-bold text-white">
                    -{Math.round((1 - promoCents / priceCents) * 100)}%
                  </span>
                )}
              </p>
            </div>
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-sunken text-fg-3">
              {image ? <img src={image} alt="" className="size-full object-cover" /> : <ImageOff className="size-4" />}
            </div>
          </div>
        </div>
      </aside>

      <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-2xl border border-line bg-white p-3 shadow-pop sm:flex-row sm:items-center lg:col-span-2">
        <div className="min-w-0 flex-1">
          <FormMessage state={state} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {deleteAction && (
            <ActionButton
              action={deleteAction}
              confirm="Excluir este produto? Esta ação não pode ser desfeita."
              variant="danger"
              size="lg"
            >
              <Trash2 className="size-4" /> Excluir
            </ActionButton>
          )}
          <ButtonLink href="/painel/produtos" variant="ghost" size="lg">
            Cancelar
          </ButtonLink>
          <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="flex-1 sm:flex-none">
            {product.id ? "Salvar produto" : "Cadastrar produto"}
          </PendingButton>
        </div>
      </div>
    </form>
  );
}
