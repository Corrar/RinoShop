"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ExternalLink, Eye } from "lucide-react";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { centsToInput, parseMoney } from "@/lib/format";
import { parseHours, type OpeningHours } from "@/lib/hours";
import { cn, splitTags } from "@/lib/utils";
import type { ActionState } from "./action-state";
import {
  ColorField,
  FormSection,
  MoneyInput,
  PendingButton,
  PillRadio,
  TagInput,
  useActionForm,
  useHiddenInputValue,
} from "./fields";
import { HoursEditor } from "./hours-editor";
import { StoreHeaderPreview, StoreListingPreview } from "./store-preview";

export type StoreFormData = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string;
  logoUrl: string | null;
  coverUrl: string | null;
  brandColor: string;
  whatsapp: string | null;
  phone: string | null;
  instagram: string | null;
  website: string | null;
  email: string | null;
  address: string;
  neighborhood: string;
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  deliveryFee: number | null;
  deliveryTimeMin: number | null;
  deliveryTimeMax: number | null;
  priceLevel: number;
  tags: string;
  openingHours: string;
  ratingAvg: number;
  ratingCount: number;
  verified: boolean;
  couponLabel?: string | null;
};

type Category = { id: string; name: string; icon: string; keywords: string };

const TAG_FALLBACK = ["entrega", "retirada", "cartão", "pix", "delivery", "promoção"];

function formatPhone(d: string | null) {
  const s = (d ?? "").replace(/\D/g, "");
  if (s.length === 11) return `(${s.slice(0, 2)}) ${s.slice(2, 7)}-${s.slice(7)}`;
  if (s.length === 10) return `(${s.slice(0, 2)}) ${s.slice(2, 6)}-${s.slice(6)}`;
  return s;
}

export function StoreForm({
  store,
  categories,
  neighborhoods,
  action,
}: {
  store: StoreFormData;
  categories: Category[];
  neighborhoods: string[];
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState(store.name);
  const [tagline, setTagline] = useState(store.tagline);
  const [description, setDescription] = useState(store.description);
  const [categoryId, setCategoryId] = useState(store.categoryId);
  const [color, setColor] = useState(store.brandColor);
  const [neighborhood, setNeighborhood] = useState(store.neighborhood);
  const [delivery, setDelivery] = useState(store.deliveryAvailable);
  const [pickup, setPickup] = useState(store.pickupAvailable);
  const [fee, setFee] = useState(centsToInput(store.deliveryFee));
  const [tMin, setTMin] = useState(store.deliveryTimeMin ? String(store.deliveryTimeMin) : "");
  const [tMax, setTMax] = useState(store.deliveryTimeMax ? String(store.deliveryTimeMax) : "");
  const [priceLevel, setPriceLevel] = useState(store.priceLevel);
  const [tags, setTags] = useState(splitTags(store.tags));
  const [hours, setHours] = useState<OpeningHours>(parseHours(store.openingHours));
  const [previewTab, setPreviewTab] = useState<"lista" | "pagina">("lista");

  const logoUrl = useHiddenInputValue(formRef, "logoUrl", store.logoUrl ?? "");
  const coverUrl = useHiddenInputValue(formRef, "coverUrl", store.coverUrl ?? "");

  const category = categories.find((c) => c.id === categoryId) ?? categories[0];
  const suggestions = [
    ...new Set([...splitTags(category?.keywords).slice(0, 6), ...TAG_FALLBACK]),
  ];

  const preview = {
    name,
    tagline,
    logoUrl: logoUrl || null,
    coverUrl: coverUrl || null,
    brandColor: color,
    categoryName: category?.name ?? "Categoria",
    categoryIcon: category?.icon ?? "Store",
    neighborhood,
    openingHours: JSON.stringify(hours),
    ratingAvg: store.ratingAvg,
    ratingCount: store.ratingCount,
    priceLevel,
    deliveryAvailable: delivery,
    pickupAvailable: pickup,
    deliveryFee: fee.trim() ? parseMoney(fee) : null,
    deliveryTimeMin: Number(tMin) || null,
    deliveryTimeMax: Number(tMax) || null,
    tags,
    verified: store.verified,
    couponLabel: store.couponLabel ?? null,
  };

  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      {/* Pré-visualização (no celular fica em cima) */}
      <aside className="grid gap-3 lg:sticky lg:top-6 lg:order-2">
        <div className="flex items-center justify-between gap-2">
          <span className="eyebrow inline-flex items-center gap-1.5">
            <Eye className="size-3.5" /> Prévia ao vivo
          </span>
          <div className="inline-flex rounded-full border border-line-2 bg-white p-0.5">
            {(
              [
                ["lista", "Na lista"],
                ["pagina", "Na página"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPreviewTab(k)}
                className={cn(
                  "h-7 rounded-full px-3 text-xs font-medium transition-colors",
                  previewTab === k ? "bg-coral text-white" : "text-fg-2 hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="mx-auto w-full max-w-[360px] rounded-2xl bg-white p-1.5 lg:p-0">
          {previewTab === "lista" ? <StoreListingPreview store={preview} /> : <StoreHeaderPreview store={preview} />}
        </div>
        <p className="text-center text-xs text-fg-3">
          É assim que os clientes veem sua loja. As mudanças só valem depois de salvar.
        </p>
        <Link
          href={`/loja/${store.slug}`}
          target="_blank"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-[10px] border border-line-2 bg-white text-[13px] font-semibold text-coral hover:bg-coral-soft"
        >
          Ver minha loja <ExternalLink className="size-3.5" />
        </Link>
      </aside>

      <div className="grid gap-5 lg:order-1">
        <nav className="no-scrollbar flex gap-1 overflow-x-auto" aria-label="Seções">
          {[
            ["#sobre", "Sobre"],
            ["#visual", "Visual"],
            ["#contato", "Contato"],
            ["#entrega", "Endereço e entrega"],
            ["#horarios", "Horários"],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="inline-flex h-9 shrink-0 items-center rounded-full border border-line-2 bg-white px-3.5 text-[13px] font-medium text-fg transition-colors hover:border-coral hover:text-coral"
            >
              {label}
            </a>
          ))}
        </nav>

        <FormSection id="sobre" title="Sobre a loja" description="O básico que aparece na busca e na sua página.">
          <Field label="Nome da loja" htmlFor="name" error={err("name")}>
            <Input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </Field>
          <Field
            label="Frase de destaque"
            htmlFor="tagline"
            error={err("tagline")}
            hint={`Aparece embaixo do nome. Ex.: “O melhor smash burger da cidade”. ${tagline.length}/80`}
          >
            <Input id="tagline" name="tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={80} />
          </Field>
          <Field
            label="Descrição"
            htmlFor="description"
            error={err("description")}
            hint={`Conte o que você vende, diferenciais e formas de pagamento. ${description.length}/800`}
          >
            <Textarea
              id="description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={800}
              rows={4}
            />
          </Field>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Categoria" htmlFor="categoryId" error={err("categoryId")}>
              <Select id="categoryId" name="categoryId" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Faixa de preço" hint="$ = econômico · $$$$ = sofisticado">
              <PillRadio
                name="priceLevel"
                value={priceLevel}
                onChange={setPriceLevel}
                options={[1, 2, 3, 4].map((n) => ({ value: n, label: "$".repeat(n) }))}
              />
            </Field>
          </div>
          <Field
            label="Palavras-chave"
            error={err("tags")}
            hint="Ajudam a sua loja a aparecer na busca. Ex.: hambúrguer, lanche, delivery."
          >
            <TagInput name="tags" value={tags} onChange={setTags} suggestions={suggestions} />
          </Field>
        </FormSection>

        <FormSection id="visual" title="Visual" description="Logo, foto de capa e a cor da sua marca.">
          <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
            <Field label="Logo" hint="Quadrado, de preferência." error={err("logoUrl")}>
              <ImageInput name="logoUrl" defaultValue={store.logoUrl} aspect="square" label="Enviar logo" />
            </Field>
            <Field label="Capa ou fachada" hint="Foto horizontal da fachada, do ambiente ou dos produtos." error={err("coverUrl")}>
              <ImageInput name="coverUrl" defaultValue={store.coverUrl} aspect="wide" label="Enviar foto de capa" />
            </Field>
          </div>
          <Field label="Cor da marca" hint="Usada no logo (quando não há imagem), na capa e nos destaques." error={err("brandColor")}>
            <ColorField name="brandColor" value={color} onChange={setColor} />
          </Field>
        </FormSection>

        <FormSection id="contato" title="Contato" description="Os botões de contato da sua página usam estes dados.">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="WhatsApp" htmlFor="whatsapp" error={err("whatsapp")} hint="Com DDD. É o botão mais usado pelos clientes.">
              <Input
                id="whatsapp"
                name="whatsapp"
                inputMode="tel"
                defaultValue={formatPhone(store.whatsapp)}
                placeholder="(18) 99876-5432"
              />
            </Field>
            <Field label="Telefone fixo" htmlFor="phone" error={err("phone")}>
              <Input id="phone" name="phone" inputMode="tel" defaultValue={formatPhone(store.phone)} placeholder="(18) 3586-1234" />
            </Field>
            <Field label="Instagram" htmlFor="instagram" error={err("instagram")} hint="Só o @, sem o link.">
              <Input id="instagram" name="instagram" defaultValue={store.instagram ? `@${store.instagram}` : ""} placeholder="@sualoja" />
            </Field>
            <Field label="Site" htmlFor="website" error={err("website")}>
              <Input id="website" name="website" inputMode="url" defaultValue={store.website ?? ""} placeholder="www.sualoja.com.br" />
            </Field>
            <Field label="E-mail" htmlFor="email" error={err("email")} className="sm:col-span-2">
              <Input id="email" name="email" type="email" defaultValue={store.email ?? ""} placeholder="contato@sualoja.com.br" />
            </Field>
          </div>
        </FormSection>

        <FormSection id="entrega" title="Endereço e entrega" description="Onde fica a loja e como o cliente recebe os pedidos.">
          <div className="grid items-start gap-4 sm:grid-cols-[1fr_220px]">
            <Field label="Endereço" htmlFor="address" error={err("address")} hint="Rua e número. A cidade é sempre Rinópolis - SP.">
              <Input id="address" name="address" defaultValue={store.address} placeholder="Rua Sete de Setembro, 101" />
            </Field>
            <Field label="Bairro" htmlFor="neighborhood" error={err("neighborhood")}>
              <Input
                id="neighborhood"
                name="neighborhood"
                list="bairros"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
              />
              <datalist id="bairros">
                {neighborhoods.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </Field>
          </div>
          <div className="grid gap-4 rounded-xl border border-line p-4">
            <Switch
              name="pickupAvailable"
              checked={pickup}
              onChange={(e) => setPickup(e.target.checked)}
              label="Retirada na loja"
              description="O cliente pode buscar o pedido no balcão."
            />
            <Switch
              name="deliveryAvailable"
              checked={delivery}
              onChange={(e) => setDelivery(e.target.checked)}
              label="Faz entrega"
              description="Você leva o pedido até o cliente."
            />
            {delivery && (
              <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-3">
                <Field label="Taxa de entrega" htmlFor="deliveryFee" hint="Deixe 0,00 para entrega grátis." error={err("deliveryFee")}>
                  <MoneyInput id="deliveryFee" name="deliveryFee" value={fee} onChange={(e) => setFee(e.target.value)} />
                </Field>
                <Field label="Tempo mínimo (min)" htmlFor="deliveryTimeMin" error={err("deliveryTimeMin")}>
                  <Input
                    id="deliveryTimeMin"
                    name="deliveryTimeMin"
                    inputMode="numeric"
                    value={tMin}
                    onChange={(e) => setTMin(e.target.value.replace(/\D/g, ""))}
                    placeholder="30"
                  />
                </Field>
                <Field label="Tempo máximo (min)" htmlFor="deliveryTimeMax" error={err("deliveryTimeMax")}>
                  <Input
                    id="deliveryTimeMax"
                    name="deliveryTimeMax"
                    inputMode="numeric"
                    value={tMax}
                    onChange={(e) => setTMax(e.target.value.replace(/\D/g, ""))}
                    placeholder="50"
                  />
                </Field>
              </div>
            )}
          </div>
        </FormSection>

        <FormSection
          id="horarios"
          title="Horário de funcionamento"
          description="Mostramos “Aberto agora” ou “Abre às…” automaticamente para o cliente."
        >
          <HoursEditor name="openingHours" value={hours} onChange={setHours} />
          {err("openingHours") && <p className="text-xs text-danger">{err("openingHours")?.[0]}</p>}
        </FormSection>

        <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-2xl border border-line bg-white p-3 shadow-pop sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            {state?.message ? (
              <FormMessage state={state} />
            ) : (
              <p className="px-2 text-[13px] text-fg-3">Revise a prévia e salve quando estiver tudo certo.</p>
            )}
          </div>
          <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="w-full sm:w-auto">
            Salvar alterações
          </PendingButton>
        </div>
      </div>
    </form>
  );
}
