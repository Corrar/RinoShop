"use client";

import { useRef, useState } from "react";
import { useFormDraft } from "@/components/ui/use-draft";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { DraftNotice } from "@/components/ui/draft-notice";
import { CalendarClock, Clock, FileText, Layers, PackageCheck, Star, Store, Trash2, Zap } from "lucide-react";
import { LEAD_DAY_OPTIONS, daysText, leadBadge } from "@/lib/made-to-order";
import { cn } from "@/lib/utils";
import { TagPill } from "@/app/(site)/perfil/parts";
import { ItemArt } from "@/components/site/item-art";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { splitTags } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";
import type { ActionState } from "./action-state";
import { FormSection, MoneyInput, OptionCard, PendingButton, TagInput, useActionForm, useHiddenInputValue } from "./fields";
import { ActionButton } from "./confirm-button";
import { ProductOptionsEditor } from "./product-options";
import { choiceAsks } from "@/lib/choice-ask";
import { catalogExamples } from "@/lib/catalog-examples";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { importSection } from "@/lib/product-import";
import type { OptionGroup } from "@/lib/cart";
import { cleanPriceType, priceText, type PriceType } from "@/lib/price-type";
import { optionPresets, questionPresets, type ServiceKind } from "@/lib/service-kinds";
import { durationRangeText, durationText, type ServiceQuestion } from "@/lib/service-questions";
import { ServiceQuestionsEditor } from "./service-questions-editor";
import { ComboEditor, type ComboChoice } from "./product-combo";
import { SaleHoursEditor } from "./product-sale-hours";
import type { ComboItem } from "@/lib/combo";
import type { SaleWindow } from "@/lib/sale-hours";
import { PRODUCT_DESCRIPTION_MAX, oneLine } from "@/lib/multiline";
import { availableAfterStock } from "@/lib/stock-return";

/** durações que o lojista escolhe (minutos); null = não informar */
const DURATIONS: (number | null)[] = [null, 15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480];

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
  stock: number | null;
  /** sob encomenda: prazo em dias (null = pronta entrega) */
  leadTimeDays: number | null;
  /** FIXED | FROM ("a partir de") | QUOTE (sob orçamento) */
  priceType?: string | null;
  featured: boolean;
  requiresPrescription: boolean;
  sortOrder: number;
  options: OptionGroup[];
  /** serviço: duração aproximada em minutos */
  durationMin?: number | null;
  /** serviço: perguntas ao cliente */
  questions?: ServiceQuestion[];
  comboItems?: ComboItem[];
  /** dias e horário de venda (null = sempre) */
  saleHours?: SaleWindow | null;
};

export function ProductForm({
  product,
  sections,
  category,
  kind,
  serviceKind = null,
  action,
  deleteAction,
  photoRound = false,
  comboChoices = [],
  comboLost = [],
}: {
  /** produtos que podem entrar num combo (vazio = sem a opção) */
  comboChoices?: ComboChoice[];
  /** itens deste combo que ainda existem, mas não podem mais entrar nele (só para mostrar o nome) */
  comboLost?: { id: string; name: string }[];
  product: ProductFormData;
  /** "colocando fotos": ao salvar, abre o próximo produto sem foto */
  photoRound?: boolean;
  sections: string[];
  /** ramo da loja: serviço mostra "a partir de" e "sob orçamento"; os textos dizem cardápio ou catálogo */
  kind: StoreKind;
  /** ramo do serviço: escolhe as opções e perguntas prontas */
  serviceKind?: ServiceKind | null;
  /** categoria da loja: escolhe a ilustração quando o produto não tem foto */
  category: { slug: string; icon: string };
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const services = kind === "service";
  const ref = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(centsToInput(product.price));
  const [promo, setPromo] = useState(centsToInput(product.promoPrice));
  const [tags, setTags] = useState(splitTags(product.tags));
  const [description, setDescription] = useState(product.description);
  const [section, setSection] = useState(product.section);
  const [available, setAvailable] = useState(product.available);
  const [featured, setFeatured] = useState(product.featured && !product.requiresPrescription);
  const [rx, setRx] = useState(product.requiresPrescription);
  // sob encomenda: sem estoque; o prazo conta a partir do aceite do pedido
  const [lead, setLead] = useState<number | null>(product.leadTimeDays);
  const [priceType, setPriceType] = useState<PriceType>(cleanPriceType(product.priceType));
  // combo: produtos que vêm juntos; horário: produto que só vende em alguns dias ou horas
  const [comboOn, setComboOn] = useState((product.comboItems?.length ?? 0) > 0);
  const [combo, setCombo] = useState<ComboItem[]>(product.comboItems ?? []);
  const [hoursOn, setHoursOn] = useState(Boolean(product.saleHours));
  const [saleHours, setSaleHours] = useState<SaleWindow>(product.saleHours ?? { days: [1, 2, 3, 4, 5], from: "11:00", to: "14:00" });
  const showCombo = !services && (comboChoices.length > 0 || comboOn);
  const showPriceType = services || priceType !== "FIXED";
  const [duration, setDuration] = useState<number | null>(product.durationMin ?? null);
  // estoque digitado e o do servidor naquela hora (null = não mexeu: segue o do servidor, que muda quando entra pedido)
  const serverStock = product.stock == null ? "" : String(product.stock);
  const [typedStock, setTypedStock] = useState<{ typed: string; from: string } | null>(null);
  const stockText = typedStock?.typed ?? serverStock;
  // "À venda" de quando a tela abriu: sem mexer nele, o servidor mantém o de agora
  const [openedAvailable] = useState(product.available);
  // esgotado que ganhou estoque volta à venda: a loja vê a chave ligar e pode desligar
  const sellAgain = (next: { typed?: string; lead?: number | null }) => {
    const before = { typed: stockText, lead };
    setAvailable((a) => availableAfterStock(product, before, { ...before, ...next }, a));
  };
  const pickLead = (v: number | null) => {
    sellAgain({ lead: v });
    setLead(v);
  };
  // a prévia mostra as perguntas como o cliente vai ver; os editores só leem o valor inicial,
  // então o rascunho troca a chave deles (seed) para abrirem já com o que foi recuperado
  const [optionsPreview, setOptionsPreview] = useState<OptionGroup[]>(product.options);
  const [optionsSeed, setOptionsSeed] = useState({ n: 0, value: product.options });
  const [questionsPreview, setQuestionsPreview] = useState<ServiceQuestion[]>(product.questions ?? []);
  const [questionsSeed, setQuestionsSeed] = useState({ n: 0, value: product.questions ?? [] });
  const trade: ServiceKind = serviceKind ?? "other";
  const ex = catalogExamples({ kind, categorySlug: category.slug, serviceKind: trade });
  // o que o app vai perguntar ao cliente porque ainda não há opção cadastrada
  const asks = choiceAsks(
    { name, description, options: optionsPreview, requiresPrescription: rx },
    kind,
  );
  const pharmacy = category.slug === "farmacias" || product.requiresPrescription;
  // foto do rascunho: troca a chave do campo de foto para ele abrir já com ela
  const [imageSeed, setImageSeed] = useState(product.imageUrl ?? "");
  const image = useHiddenInputValue(ref, "imageUrl", imageSeed);

  // rascunho: ligação, câmera ou aba fechada pelo celular no meio do cadastro não perde nada
  const draft = useFormDraft(
    `produto:${product.id ?? "novo"}`,
    { name, price, promo, tags, description, section, available, featured, rx, image, lead, priceType, comboOn, combo, hoursOn, saleHours, duration, options: optionsPreview, questions: questionsPreview, stock: typedStock },
    {
      name: product.name,
      price: centsToInput(product.price),
      promo: centsToInput(product.promoPrice),
      tags: splitTags(product.tags),
      description: product.description,
      section: product.section,
      available: product.available,
      featured: product.featured && !product.requiresPrescription,
      rx: product.requiresPrescription,
      image: product.imageUrl ?? "",
      lead: product.leadTimeDays,
      priceType: cleanPriceType(product.priceType),
      comboOn: (product.comboItems?.length ?? 0) > 0,
      combo: product.comboItems ?? [],
      hoursOn: Boolean(product.saleHours),
      saleHours: product.saleHours ?? { days: [1, 2, 3, 4, 5], from: "11:00", to: "14:00" },
      duration: product.durationMin ?? null,
      options: product.options,
      questions: product.questions ?? [],
      stock: null as { typed: string; from: string } | null,
    },
    {
      name: setName,
      price: setPrice,
      promo: setPromo,
      tags: setTags,
      description: setDescription,
      section: setSection,
      available: setAvailable,
      featured: setFeatured,
      rx: setRx,
      image: setImageSeed,
      lead: setLead,
      priceType: setPriceType,
      comboOn: setComboOn,
      combo: setCombo,
      hoursOn: setHoursOn,
      saleHours: setSaleHours,
      duration: setDuration,
      options: (v) => {
        setOptionsPreview(v);
        setOptionsSeed((s) => ({ n: s.n + 1, value: v }));
      },
      questions: (v) => {
        setQuestionsPreview(v);
        setQuestionsSeed((s) => ({ n: s.n + 1, value: v }));
      },
      // entrou pedido depois do rascunho: o estoque de agora vale mais que o número digitado antes
      stock: (v) => setTypedStock(v?.from === serverStock ? v : null),
    },
    state,
  );

  // mexeu em algo (inclusive a foto, que avisa por "input") e ainda não salvou: pergunta antes de sair
  const [touched, setTouched] = useState(false);
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setTouched(false);
  }
  useUnsavedGuard(touched && !pending);

  const priceCents = price ? parseMoney(price) || 0 : 0;
  const promoCents = promo ? parseMoney(promo) || 0 : 0;
  const quote = priceType === "QUOTE";
  const hasPromo = !rx && !quote && promoCents > 0 && promoCents < priceCents;
  const emoji = productEmoji({ name, section, tags: tags.join(",") }, category);

  return (
    <form
      ref={ref}
      onInput={(e) => {
        // conta só mudança de verdade: não a foto escolhida e cancelada (input file), nem o zoom do
        // recorte (vem do portal da janela, fora do formulário); a foto enviada marca o hidden data-touch
        const t = e.target;
        if (!(t instanceof Node) || !e.currentTarget.contains(t)) return;
        if (t instanceof HTMLInputElement && t.dataset.touch !== "1" && /^(hidden|file|range)$/.test(t.type)) return;
        setTouched(true);
      }}
      onSubmit={(e) => {
        draft.clear();
        onSubmit(e);
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start"
    >
      {product.id && <input type="hidden" name="id" value={product.id} />}
      {photoRound && <input type="hidden" name="proximo" value="semfoto" />}
      <div className="lg:col-span-2 empty:hidden">
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
      </div>

      {/* foto + prévia: no celular vêm primeiro, como no app */}
      <aside className="grid gap-4 lg:sticky lg:top-6 lg:order-2">
        <FormSection title="Foto" description="Tire na hora ou escolha da galeria. O app enquadra sozinho; você confere antes de usar. Sem foto, usamos a ilustração.">
          <ImageInput key={imageSeed} name="imageUrl" defaultValue={imageSeed || null} aspect="product" crop label="Enviar foto do produto" />
        </FormSection>
        <div className="rounded-[28px] bg-card p-5 shadow-float">
          <p className="text-[13px] font-medium text-fg-3">{services ? "Assim o cliente vê" : `Assim aparece no ${catalogWord(kind)}`}</p>
          <div className="mt-3 flex gap-3.5 border-t border-line pt-4">
            <div className="min-w-0 flex-1">
              {featured && (
                <TagPill size="sm" className="mb-1.5">
                  Destaque
                </TagPill>
              )}
              <p className={available ? "line-clamp-2 text-[14.5px] font-semibold text-ink" : "line-clamp-2 text-[14.5px] font-semibold text-fg-2"}>
                {name || "Nome do produto"}
              </p>
              {description && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-fg-2">{oneLine(description)}</p>}
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[14px]">
                <b className="font-semibold text-ink">
                  {priceType === "FIXED" ? money(hasPromo ? promoCents : priceCents) : priceText({ price: priceCents, promoPrice: hasPromo ? promoCents : null, priceType })}
                </b>
                {hasPromo && <s className="text-xs text-fg-3">{money(priceCents)}</s>}
                {hasPromo && priceCents > 0 && (
                  <span className="text-[12.5px] font-semibold text-mint-deep">-{Math.round((1 - promoCents / priceCents) * 100)}%</span>
                )}
                {!available && (
                  <TagPill size="sm" muted>
                    Esgotado
                  </TagPill>
                )}
              </p>
              {lead && available && !services && <p className="mt-1 text-[12.5px] font-medium text-fg-2">{leadBadge(lead)}</p>}
              {services && duration && (
                <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-medium text-fg-2">
                  <Clock className="size-3.5" /> {durationRangeText(duration, optionsPreview)}
                </p>
              )}
            </div>
            <ItemArt name={name || "Produto"} imageUrl={image || null} emoji={emoji} dim={!available} rounded="rounded-[16px]" className="size-24" />
          </div>
          {services && questionsPreview.some((q) => q.label.trim()) && (
            <div className="mt-4 grid gap-1.5 border-t border-line pt-3">
              <p className="text-[12.5px] font-semibold text-ink">Antes de pedir, o cliente responde:</p>
              <ul className="grid gap-1 text-[12.5px] text-fg-2">
                {questionsPreview
                  .filter((q) => q.label.trim())
                  .map((q, i) => (
                    <li key={i}>
                      · {q.label}
                      {q.required && <span className="text-fg-3"> (obrigatório)</span>}
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      </aside>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:order-1">
        <FormSection title="Informações" description="Nome, descrição e preço como o cliente vai ver.">
          <Field label="Nome" htmlFor="name" error={err("name")}>
            <Input
              id="name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`Ex.: ${ex.name}`}
              maxLength={80}
              required
            />
          </Field>
          <Field
            label="Descrição"
            htmlFor="description"
            error={err("description")}
            hint={`${ex.description} ${description.length}/${PRODUCT_DESCRIPTION_MAX}`}
          >
            <Textarea
              id="description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={PRODUCT_DESCRIPTION_MAX}
              rows={services ? 6 : 4}
            />
          </Field>
          {showPriceType && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <input type="hidden" name="priceType" value={priceType} />
              <p id="price-type" className="text-[13.5px] font-semibold text-ink">
                Como você cobra
              </p>
              <div role="radiogroup" aria-labelledby="price-type" className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["FIXED", "Preço fixo"],
                    ["FROM", "A partir de"],
                    ["QUOTE", "Sob orçamento"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={priceType === value}
                    onClick={() => setPriceType(value)}
                    className={cn(
                      "h-10 whitespace-nowrap rounded-full border-[1.5px] px-4 text-[13px] font-semibold transition-colors",
                      priceType === value ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-[12.5px] leading-snug text-fg-2">
                {priceType === "FROM"
                  ? "O cliente vê “a partir de” e o valor mínimo. O valor final você combina com ele."
                  : priceType === "QUOTE"
                    ? "Sem preço na vitrine: o cliente pede, você vê o serviço e manda o valor."
                    : "O cliente paga o valor que aparece na vitrine."}
              </p>
            </div>
          )}
          <div className={cn("grid items-start gap-4 sm:grid-cols-2", quote && "hidden")}>
            <Field label={priceType === "FROM" ? "Valor mínimo" : "Preço"} htmlFor="price" error={err("price")}>
              {/* sob orçamento: campo escondido e fora do formulário; o servidor grava 0 */}
              <MoneyInput id="price" name="price" value={price} disabled={quote} onChange={(e) => setPrice(e.target.value)} required={!quote} />
            </Field>
            <Field
              label="Preço promocional (opcional)"
              htmlFor="promoPrice"
              error={err("promoPrice")}
              hint={
                rx
                  ? "Remédio com receita não pode ter promoção (regra da Anvisa)."
                  : hasPromo
                    ? `${Math.round((1 - promoCents / priceCents) * 100)}% de desconto — o preço normal aparece riscado.`
                    : "O preço normal aparece riscado."
              }
            >
              {/* desabilitado não vai no formulário: o servidor grava sem promoção */}
              <MoneyInput id="promoPrice" name="promoPrice" value={rx ? "" : promo} disabled={rx} onChange={(e) => setPromo(e.target.value)} />
            </Field>
          </div>
          {services ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <input type="hidden" name="durationMin" value={duration ?? ""} />
              <p id="duration" className="text-[13.5px] font-semibold text-ink">
                Quanto tempo leva
              </p>
              <div role="radiogroup" aria-labelledby="duration" className="flex flex-wrap gap-1.5">
                {DURATIONS.map((d) => (
                  <button
                    key={d ?? "none"}
                    type="button"
                    role="radio"
                    aria-checked={duration === d}
                    onClick={() => setDuration(d)}
                    className={cn(
                      "h-10 whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold transition-colors",
                      duration === d ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                    )}
                  >
                    {d ? durationText(d).replace("≈ ", "") : "Não informar"}
                  </button>
                ))}
              </div>
              <p className="text-[12.5px] leading-snug text-fg-2">É uma média: o cliente vê &ldquo;≈ 1h&rdquo; e se organiza. Serviço não tem estoque nem prazo de encomenda.</p>
            </div>
          ) : (
            <>
          <div className="grid gap-3">
            <p id="sale-mode" className="text-[13.5px] font-semibold text-ink">
              Como você vende
            </p>
            <div role="radiogroup" aria-labelledby="sale-mode" className="grid grid-cols-2 gap-3">
              {(
                [
                  { on: !lead, icon: <Zap />, title: "Pronta entrega", text: "Você já tem o produto. Pode controlar o estoque.", pick: () => pickLead(null) },
                  {
                    on: Boolean(lead),
                    icon: <PackageCheck />,
                    title: "Sob encomenda",
                    text: "Você pede ao fornecedor (ou produz) quando o pedido chega.",
                    pick: () => pickLead(lead ?? 3),
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.title}
                  type="button"
                  role="radio"
                  aria-checked={m.on}
                  onClick={m.pick}
                  className={cn(
                    "flex flex-col gap-2.5 rounded-[20px] border-[1.5px] bg-card p-4 text-left transition-colors focus-visible:ring-4 focus-visible:ring-ink/10 [&_svg]:size-5",
                    m.on ? "border-ink" : "border-line-2 hover:border-fg-3",
                  )}
                >
                  <span className={cn("grid size-9 place-items-center rounded-full", m.on ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>{m.icon}</span>
                  <span>
                    <span className="block text-[14.5px] font-semibold text-ink">{m.title}</span>
                    <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{m.text}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          {lead ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <input type="hidden" name="leadTimeDays" value={lead} />
              <p id="lead-days" className="text-[13.5px] font-semibold text-ink">
                Prazo para ficar pronto
              </p>
              <div role="radiogroup" aria-labelledby="lead-days" className="flex flex-wrap gap-1.5">
                {LEAD_DAY_OPTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={lead === d}
                    onClick={() => setLead(d)}
                    className={cn(
                      "h-10 min-w-[64px] whitespace-nowrap rounded-full border-[1.5px] px-3.5 text-[13px] font-semibold transition-colors",
                      lead === d ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                    )}
                  >
                    {daysText(d)}
                  </button>
                ))}
              </div>
              <p className="text-[12.5px] leading-snug text-fg-2">
                Conta a partir de quando você aceita o pedido. O cliente vê &ldquo;Sob encomenda · até {daysText(lead)}&rdquo; antes de pedir, e você
                pode ajustar o prazo de cada pedido na hora de aceitar.
              </p>
            </div>
          ) : (
            <Field
              label="Estoque (opcional)"
              htmlFor="stock"
              error={err("stock")}
              hint="Em branco: sem controle. Com número, cada pedido baixa; em 0 aparece esgotado e pedido cancelado devolve."
            >
              <Input
                id="stock"
                name="stock"
                type="number"
                inputMode="numeric"
                min={0}
                max={99999}
                step={1}
                placeholder="Sem controle"
                value={stockText}
                onChange={(e) => {
                  sellAgain({ typed: e.target.value });
                  setTypedStock(e.target.value === serverStock ? null : { typed: e.target.value, from: serverStock });
                }}
                className="sm:max-w-[200px]"
              />
              {/* estoque quando o formulário abriu: se não mexer, os pedidos de agora não são desfeitos */}
              <input type="hidden" name="stockBefore" value={serverStock} />
            </Field>
          )}
          <p role="status" className="text-[12.5px] font-medium leading-snug text-mint-deep empty:hidden">
            {!product.available && product.stock === 0 && available && "Ao salvar, o produto volta à venda. Se não quiser, desmarque “À venda” mais abaixo."}
          </p>
            </>
          )}
        </FormSection>

        {services && (
          <FormSection
            title="O que o cliente precisa informar"
            description="Até 3 perguntas, como o modelo do carro ou se já tem o suporte instalado. Assim você chega sabendo o que fazer."
          >
            <ServiceQuestionsEditor key={questionsSeed.n} initial={questionsSeed.value} presets={questionPresets(trade)} onChange={setQuestionsPreview} />
          </FormSection>
        )}

        <FormSection
          title={services ? "Variações e adicionais" : "Opções e adicionais"}
          description={`${ex.options} ${services ? "O cliente escolhe e o preço e o tempo se ajustam." : "O cliente escolhe antes de pôr na sacola."}`}
        >
          {asks.map((a) => (
            <p key={a.key} role="status" className="mb-3 rounded-[14px] bg-amber-soft p-3 text-[13px] leading-snug text-fg">
              <b className="font-semibold text-ink">O app já pergunta “{a.label}” ao cliente</b>, porque{" "}
              {description.trim() ? "o nome ou a descrição deixa" : "o nome deixa"} a escolha para ele.{" "}
              {a.choices.length ? (
                <>
                  Ele vê estes botões: <b className="font-semibold text-ink">{a.choices.join(", ")}</b> e “Outro”. Confira e toque em “Usar estas opções” para
                  a lista ficar certa e você poder pôr preço em cada uma.
                </>
              ) : (
                "Ele escreve a resposta. Fica mais fácil com um grupo de opções abaixo, com o que você tem."
              )}
            </p>
          ))}
          <ProductOptionsEditor
            key={optionsSeed.n}
            initial={optionsSeed.value}
            onChange={setOptionsPreview}
            suggestions={asks.filter((a) => a.choices.length > 0).map((a) => ({ label: a.key, min: 1, max: a.max, choices: a.choices }))}
            presets={services ? optionPresets(trade) : ex.presets}
            withMinutes={services && duration != null}
          />
        </FormSection>

        {showCombo && (
          <FormSection title="Combo" description="Junte produtos que você já vende por um preço só. As opções e o estoque de cada um continuam valendo.">
            <input type="hidden" name="comboShown" value="1" />
            <input type="hidden" name="comboItems" value={JSON.stringify(combo)} />
            <OptionCard
              name="comboOn"
              checked={comboOn}
              onChange={(v) => {
                setComboOn(v);
                // combo é de pronta entrega
                if (v) pickLead(null);
              }}
              icon={<Layers />}
              title="Este produto é um combo"
              text={`Ex.: ${ex.combo}. O pedido chega com cada item escrito.`}
            />
            {comboOn && <ComboEditor choices={comboChoices} lostNames={comboLost} value={combo} onChange={setCombo} price={hasPromo ? promoCents : priceCents} />}
          </FormSection>
        )}

        {!services && !lead && (
          <FormSection title="Dias e horário" description={`Para o que não vende o tempo todo, como ${ex.saleHours}.`}>
            <input type="hidden" name="saleHoursShown" value="1" />
            <input type="hidden" name="saleHours" value={JSON.stringify(saleHours)} />
            <OptionCard
              name="saleHoursOn"
              checked={hoursOn}
              onChange={setHoursOn}
              icon={<CalendarClock />}
              title="Vender só em alguns dias ou horários"
              text="Desligado: vende sempre que a loja estiver aberta."
            />
            {hoursOn && <SaleHoursEditor value={saleHours} onChange={setSaleHours} />}
          </FormSection>
        )}

        <FormSection title="Organização" description={`Em qual seção do seu ${catalogWord(kind)} ele aparece.`}>
          <div className="grid items-start gap-4">
            <Field label="Seção" htmlFor="section" error={err("section")} hint={`Ex.: ${ex.sections}.`}>
              <Input
                id="section"
                name="section"
                list="sections"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder={importSection(kind)}
              />
              <datalist id="sections">
                {sections.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
          </div>
          {sections.length > 0 && (
            <div className="-mt-1 flex flex-wrap gap-1.5">
              {sections.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSection(s)}
                  aria-pressed={s === section}
                  className={
                    s === section
                      ? "h-9 rounded-full bg-ink px-3.5 text-[13px] font-semibold text-on-ink"
                      : "h-9 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
                  }
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <Field label="Etiquetas" hint={`Ajudam na busca. Ex.: ${ex.tags}.`}>
            <TagInput name="tags" value={tags} onChange={setTags} max={10} />
          </Field>
          <input type="hidden" name="availableBefore" value={openedAvailable ? "1" : "0"} />
          <div className="grid grid-cols-2 gap-3">
            <OptionCard
              name="available"
              checked={available}
              onChange={setAvailable}
              icon={<Store />}
              title="À venda"
              text="Desmarque quando acabar: aparece como esgotado."
            />
            <OptionCard
              name="featured"
              checked={featured}
              onChange={(v) => setFeatured(v && !rx)}
              icon={<Star />}
              title="Destaque"
              text={rx ? "Remédio com receita não pode ser destaque." : "Aparece primeiro na sua página."}
            />
            {pharmacy && (
              <OptionCard
                name="requiresPrescription"
                checked={rx}
                onChange={(v) => {
                  setRx(v);
                  if (v) setFeatured(false);
                }}
                icon={<FileText />}
                title="Venda sob prescrição"
                text={`Fica no seu ${catalogWord(kind)} só para consulta: o cliente não pede pelo app e fala com você pelo WhatsApp. Sai de ofertas, das vitrines do Início, dos destaques e da busca de itens (regra da Anvisa).`}
              />
            )}
          </div>
        </FormSection>
      </div>

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 rounded-[20px] bg-card p-2.5 shadow-pop lg:order-3 lg:col-span-2 lg:bottom-4">
        {state?.message && (
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <FormMessage state={state} />
          </div>
        )}
        {!state?.message && <p className="hidden flex-1 px-2 text-[13px] text-fg-3 sm:block">Confira a prévia e salve.</p>}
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
        <ButtonLink href="/painel/produtos" variant="ghost" size="lg" className="max-sm:hidden">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="flex-1 sm:flex-none">
          {product.id ? (photoRound ? "Salvar e ir para o próximo" : "Salvar produto") : "Cadastrar produto"}
        </PendingButton>
      </div>
    </form>
  );
}
