"use client";

import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useFormDraft } from "@/components/ui/use-draft";
import { DraftNotice } from "@/components/ui/draft-notice";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { BadgeDollarSign, Check, Gift, Loader2, Minus, Package, Palette, Percent, Plus, Scale, Stamp, Star, TriangleAlert } from "lucide-react";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { LOYALTY_GOAL, LOYALTY_PERCENT, REVIEW_STAMP_DAYS, loyaltyRules, rewardDiscount, rewardLabel, rulesText, type LoyaltyStarter, type RewardProduct, type RewardType } from "@/lib/loyalty";
import { CARD_NAME_MAX, resolveLook, type CardStyle, type StampIcon } from "@/lib/loyalty-look";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { LoyaltyCardFace, STAMP_ICON_COMPONENT } from "@/components/site/loyalty/stamp-card";
import { FormSection, MoneyInput, OptionCard, useActionForm } from "@/components/painel/fields";
import { saveLoyalty } from "@/app/painel/fidelidade/actions";

export type LoyaltyFormData = {
  enabled: boolean;
  goal: number;
  rewardPercent: number;
  maxDiscount: number | null;
  minOrder: number | null;
  rewardType: RewardType;
  rewardAmount: number | null;
  rewardProductId: string | null;
  cardStyle: CardStyle | null;
  cardColor: string | null;
  stampIcon: StampIcon | null;
  cardName: string | null;
  reviewStamp: boolean;
};

export type RewardChoice = RewardProduct & { imageUrl: string | null };

const GOALS = [5, 8, 10, 12, 15];
const PERCENTS = [10, 20, 30, 40, 50];
const COLORS = ["#D64D7C", "#1E8E3E", "#6A3FB5", "#F29900", "#1A73E8", "#3C4043"];
const STYLE_OPTIONS: { value: CardStyle; label: string }[] = [
  { value: "color", label: "Cor" },
  { value: "photo", label: "Foto" },
  { value: "dark", label: "Escuro" },
  { value: "light", label: "Claro" },
];
const ICON_OPTIONS: { value: StampIcon; label: string }[] = [
  { value: "logo", label: "Logo" },
  { value: "check", label: "Check" },
  { value: "star", label: "Estrela" },
  { value: "heart", label: "Coração" },
  { value: "coffee", label: "Café" },
  { value: "pizza", label: "Pizza" },
  { value: "cake", label: "Bolo" },
  { value: "paw", label: "Pata" },
  { value: "scissors", label: "Tesoura" },
];
const REWARD_OPTIONS: { value: RewardType; label: string; icon: ReactNode }[] = [
  { value: "PRODUCT", label: "Produto", icon: <Package /> },
  { value: "PERCENT", label: "%", icon: <Percent /> },
  { value: "FIXED", label: "R$", icon: <BadgeDollarSign /> },
];

export function LoyaltyForm({
  initial,
  avgTicket,
  products,
  starters,
  storeName,
  storeSlug,
  brandColor,
  logoUrl,
  coverUrl,
  kind,
}: {
  initial: LoyaltyFormData;
  avgTicket: number | null;
  /** produtos que podem ser prêmio (disponíveis, preço fechado, com estoque) */
  products: RewardChoice[];
  /** sugestões para ligar em 1 toque (só para quem nunca usou o cartão) */
  starters: LoyaltyStarter[];
  storeName: string;
  storeSlug: string;
  brandColor: string;
  logoUrl: string | null;
  coverUrl: string | null;
  kind: StoreKind;
}) {
  const { state, pending, onSubmit, err } = useActionForm(saveLoyalty);
  // os dados salvos do jeito que os campos mostram: como a tela abre e a origem do rascunho
  const origin = {
    enabled: initial.enabled,
    goal: initial.goal,
    pct: initial.rewardPercent,
    maxDiscount: centsToInput(initial.maxDiscount),
    minOrder: centsToInput(initial.minOrder),
    rewardType: initial.rewardType,
    amount: centsToInput(initial.rewardAmount),
    productId: initial.rewardProductId ?? "",
    style: initial.cardStyle === "photo" && !coverUrl ? ("color" as CardStyle) : (initial.cardStyle ?? "color"),
    color: initial.cardColor ?? "",
    icon: initial.stampIcon ?? (logoUrl ? ("logo" as StampIcon) : "check"),
    name: initial.cardName ?? "",
    reviewStamp: initial.reviewStamp,
  };
  const [enabled, setEnabled] = useState(origin.enabled);
  const [goal, setGoal] = useState(origin.goal);
  const [pct, setPct] = useState(origin.pct);
  const [maxDiscount, setMaxDiscount] = useState(origin.maxDiscount);
  const [minOrder, setMinOrder] = useState(origin.minOrder);
  const [rewardType, setRewardType] = useState<RewardType>(origin.rewardType);
  const [amount, setAmount] = useState(origin.amount);
  const [productId, setProductId] = useState(origin.productId);
  const [style, setStyle] = useState<CardStyle>(origin.style);
  const [color, setColor] = useState(origin.color);
  const [icon, setIcon] = useState<StampIcon>(origin.icon);
  const [name, setName] = useState(origin.name);
  const [reviewStamp, setReviewStamp] = useState(origin.reviewStamp);

  const values = { enabled, goal, pct, maxDiscount, minOrder, rewardType, amount, productId, style, color, icon, name, reviewStamp };
  const snapshot = JSON.stringify(values);
  // o voltar do celular sai sem perguntar: o que foi mexido fica no rascunho
  const draft = useFormDraft(
    `fidelidade:${storeSlug}`,
    values,
    origin,
    {
      enabled: setEnabled,
      goal: setGoal,
      pct: setPct,
      maxDiscount: setMaxDiscount,
      minOrder: setMinOrder,
      rewardType: setRewardType,
      amount: setAmount,
      productId: setProductId,
      style: setStyle,
      color: setColor,
      icon: setIcon,
      name: setName,
      reviewStamp: setReviewStamp,
    },
    state,
  );
  const [saved, setSaved] = useState(snapshot);
  // o que foi enviado: mudança feita durante o "Salvando…" continua como não salva
  const [sent, setSent] = useState(snapshot);
  const [lastState, setLastState] = useState(state);
  // salvou com sucesso: o que foi enviado vira o "salvo"
  if (state !== lastState) {
    setLastState(state);
    if (state?.ok) setSaved(sent);
  }
  const dirty = snapshot !== saved;
  useUnsavedGuard(dirty);

  const formRef = useRef<HTMLFormElement>(null);
  /** preenche a regra, liga e salva de uma vez (os campos seguem abaixo para ajustar) */
  function begin(s: LoyaltyStarter) {
    flushSync(() => {
      setEnabled(true);
      setGoal(s.goal);
      setRewardType(s.rewardType);
      if (s.rewardType === "PRODUCT") setProductId(s.rewardProductId);
      else {
        setPct(s.rewardPercent);
        setMaxDiscount(centsToInput(s.maxDiscount));
      }
    });
    formRef.current?.requestSubmit();
  }

  const cents = (v: string) => {
    const n = parseMoney(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const product = products.find((p) => p.id === productId) ?? null;
  const rules = loyaltyRules({
    loyaltyEnabled: enabled,
    loyaltyGoal: goal,
    loyaltyRewardPercent: pct,
    loyaltyMaxDiscount: cents(maxDiscount),
    loyaltyMinOrder: cents(minOrder),
    loyaltyRewardType: rewardType,
    loyaltyRewardAmount: cents(amount),
    loyaltyRewardProductId: productId || null,
    loyaltyReviewStamp: reviewStamp,
  });
  const look = resolveLook({
    name: storeName,
    loyaltyCardStyle: style,
    loyaltyCardColor: color || null,
    loyaltyStampIcon: icon,
    loyaltyCardName: name,
    brandColor,
    coverUrl,
    logoUrl,
  });
  const label =
    rewardType === "PRODUCT" && !product ? "Escolha o produto" : rewardType === "FIXED" && !cents(amount) ? "Diga o valor" : rewardLabel(rules, product, money);
  // o produto salvo como prêmio sumiu (apagado, esgotado, virou "a partir de"): o cliente não consegue usar
  const prizeGone = initial.rewardType === "PRODUCT" && !products.some((p) => p.id === initial.rewardProductId);

  // custo real: o prêmio sai 1 vez a cada meta + 1 compras
  const ticket = avgTicket && avgTicket > 0 ? avgTicket : null;
  const prizeCost = rewardType === "PERCENT" ? (ticket ? rewardDiscount(rules, ticket) : null) : rewardType === "FIXED" ? cents(amount) : (product?.price ?? null);
  const effective = rewardType === "PERCENT" ? pct / (goal + 1) : prizeCost != null && ticket ? (prizeCost / ticket / (goal + 1)) * 100 : null;
  const sample = { stamps: Math.max(0, goal - 3), rewards: 0 };

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        setSent(snapshot);
        draft.clear();
        onSubmit(e);
      }}
      className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 gap-5">
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
        {prizeGone && (
          <p role="alert" className="flex items-start gap-3 rounded-[22px] bg-amber-soft p-4 text-[13.5px] font-medium leading-snug text-amber-deep">
            <TriangleAlert className="mt-0.5 size-[18px] shrink-0" />
            O produto do prêmio não está mais disponível. Escolha outro para seus clientes poderem usar o prêmio.
          </p>
        )}

        {starters.length > 0 && !state?.ok && (
          <section aria-labelledby="comece" className="rounded-[28px] bg-card p-5 shadow-float sm:p-6">
            <h2 id="comece" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
              Ligue em 1 toque
            </h2>
            <p className="mt-0.5 text-[13px] leading-snug text-fg-2">Sugestões pensadas para caber na sua margem. Você pode mudar tudo depois.</p>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {starters.map((s) => (
                <li key={s.rewardType}>
                  <button
                    type="button"
                    onClick={() => begin(s)}
                    disabled={pending}
                    className="flex h-full w-full items-center gap-3.5 rounded-[20px] border-[1.5px] border-line-2 p-4 text-left transition-colors hover:border-ink disabled:opacity-60"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-soft text-coral [&_svg]:size-5">
                      {s.rewardType === "PRODUCT" ? <Gift /> : <Percent />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] text-fg-2">{s.goal} compras e o cliente ganha</span>
                      <b className="block text-[15px] font-semibold leading-snug text-ink">
                        {s.rewardType === "PRODUCT" ? `1 ${s.name}` : `${s.rewardPercent}% de desconto`}
                      </b>
                      <span className="block text-[12.5px] text-fg-2">
                        {s.rewardType === "PRODUCT" ? `Vale ${money(s.price)} no seu ${catalogWord(kind)}` : `No máximo ${money(s.maxDiscount)}`}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-ink px-3.5 py-2 text-[13px] font-semibold text-on-ink">Ligar</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* liga / pausa */}
        <label
          className={cn(
            "flex cursor-pointer items-center gap-4 rounded-[28px] p-5 shadow-float transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10 sm:p-6",
            enabled ? "bg-ink text-on-ink" : "bg-card text-ink",
          )}
        >
          <span
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] [&_svg]:size-[18px]",
              enabled ? "border-white/30 bg-brand text-white" : "border-ink text-ink",
            )}
          >
            <Stamp />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[17px] font-semibold tracking-[-0.01em]">
              {enabled ? "Cartão fidelidade ligado" : "Cartão fidelidade desligado"}
            </b>
            <span className={cn("mt-0.5 block text-[13px] leading-snug", enabled ? "text-on-ink/70" : "text-fg-2")}>
              {enabled
                ? "Clientes com conta ganham selos a cada pedido concluído pelo app."
                : "Ligue para premiar quem volta. Selos e prêmios ficam guardados se você pausar."}
            </span>
          </span>
          <span className="relative inline-flex shrink-0">
            <input
              type="checkbox"
              name="enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="peer sr-only"
              aria-label="Cartão fidelidade ligado"
            />
            <span className={cn("h-7 w-12 rounded-full transition-colors", enabled ? "bg-brand" : "bg-raised")} />
            <span
              className={cn(
                "absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring",
                enabled && "translate-x-5",
              )}
            />
          </span>
        </label>

        <FormSection icon={<Palette />} title="Visual do cartão" description="Mudou aqui, muda para todos os clientes, inclusive na Carteira do Google.">
          <Field label="Visual" error={err("cardStyle")}>
            <input type="hidden" name="cardStyle" value={style} />
            <Pills
              label="Visual do cartão"
              options={STYLE_OPTIONS.map((o) => ({ ...o, disabled: o.value === "photo" && !coverUrl }))}
              value={style}
              onChange={setStyle}
            />
            {!coverUrl && <p className="mt-2 text-[12.5px] text-fg-3">Envie uma foto de capa em Minha loja para usar este visual.</p>}
          </Field>

          <Field label="Cor" error={err("cardColor")}>
            <input type="hidden" name="cardColor" value={color} />
            <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Cor do cartão">
              <Swatch color={brandColor} active={!color} onClick={() => setColor("")} label="Cor da marca" />
              {COLORS.map((c) => (
                <Swatch key={c} color={c} active={color.toUpperCase() === c} onClick={() => setColor(c)} label={c} />
              ))}
              <label
                className={cn(
                  "relative grid size-9 cursor-pointer place-items-center rounded-full bg-[conic-gradient(#EB3B25,#F29900,#1E8E3E,#1A73E8,#6A3FB5,#EB3B25)] has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/15",
                  color && !COLORS.includes(color.toUpperCase()) && "ring-2 ring-ink ring-offset-2",
                )}
                title="Outra cor"
              >
                <input
                  type="color"
                  value={color || brandColor}
                  onChange={(e) => setColor(e.target.value.toUpperCase())}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  aria-label="Escolher outra cor"
                />
              </label>
              <span className="text-[12.5px] text-fg-3">{color ? "" : "Cor da marca"}</span>
            </div>
            {look.lowContrast && style !== "dark" && style !== "light" && (
              <p className="mt-2 text-[12.5px] font-medium text-amber-deep">Pouco contraste: o texto pode ficar difícil de ler.</p>
            )}
          </Field>

          <Field label="Ícone do selo" error={err("stampIcon")}>
            <input type="hidden" name="stampIcon" value={icon} />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ícone do selo">
              {ICON_OPTIONS.filter((o) => o.value !== "logo" || logoUrl).map((o) => {
                const Icon = o.value === "logo" ? null : STAMP_ICON_COMPONENT[o.value];
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={icon === o.value}
                    onClick={() => setIcon(o.value)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors [&_svg]:size-4",
                      icon === o.value ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3",
                    )}
                  >
                    {Icon ? (
                      <Icon />
                    ) : (
                      <span className="relative size-4 overflow-hidden rounded-full bg-white">
                        {logoUrl && <UploadedImage src={logoUrl} alt="" sizes="16px" className="object-cover" />}
                      </span>
                    )}
                    {o.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Nome do cartão" hint="Opcional. Ex.: Clube da Doceria." error={err("cardName")} htmlFor="cardName">
            <div className="relative">
              <Input
                id="cardName"
                name="cardName"
                value={name}
                maxLength={CARD_NAME_MAX}
                placeholder="Cartão fidelidade"
                onChange={(e) => setName(e.target.value.replace(/\s+/g, " "))}
                className="pr-16"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[12px] tabular-nums text-fg-3">
                {name.trim().length}/{CARD_NAME_MAX}
              </span>
            </div>
          </Field>
        </FormSection>

        <FormSection icon={<Gift />} title="A regra" description="Quantas compras enchem o cartão e o que o cliente ganha na compra seguinte.">
          <Field label="Quantidade de selos" hint={`De ${LOYALTY_GOAL.min} a ${LOYALTY_GOAL.max}.`} error={err("goal")}>
            <NumberPicker
              name="goal"
              value={goal}
              onChange={setGoal}
              min={LOYALTY_GOAL.min}
              max={LOYALTY_GOAL.max}
              step={1}
              presets={GOALS}
              unit={(n) => (n === 1 ? "selo" : "selos")}
              label="selos"
            />
          </Field>

          <Field label="Recompensa" error={err("rewardType")}>
            <input type="hidden" name="rewardType" value={rewardType} />
            <Pills label="Tipo de recompensa" options={REWARD_OPTIONS} value={rewardType} onChange={setRewardType} />
          </Field>

          {/* prêmio salvo que saiu da lista (indisponível, preço "a partir de"): continua sendo enviado até o lojista trocar */}
          {rewardType === "PRODUCT" && productId && !products.some((p) => p.id === productId) && (
            <input type="hidden" name="rewardProductId" value={productId} />
          )}
          {rewardType === "PRODUCT" && (
            <Field label="Produto do prêmio" hint="O cliente ganha 1 unidade. Só produtos disponíveis e com preço fechado podem ser prêmio." error={err("rewardProductId")}>
              {products.length ? (
                <ul className="grid grid-cols-[minmax(0,1fr)] max-h-[320px] gap-1.5 overflow-y-auto rounded-[18px] bg-sunken/60 p-1.5" role="radiogroup" aria-label="Produto do prêmio">
                  {products.map((p) => (
                    <li key={p.id}>
                      <label
                        className={cn(
                          "flex cursor-pointer items-center gap-3 rounded-[14px] p-2 pr-3 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10",
                          productId === p.id ? "bg-card shadow-float" : "hover:bg-card/70",
                        )}
                      >
                        <input
                          type="radio"
                          name="rewardProductId"
                          value={p.id}
                          checked={productId === p.id}
                          onChange={() => setProductId(p.id)}
                          className="sr-only"
                        />
                        <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-sunken text-fg-3">
                          {p.imageUrl ? <UploadedImage src={p.imageUrl} alt="" sizes="40px" className="object-cover" /> : <Package className="size-4" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium text-ink">{p.name}</span>
                          <span className="block text-[12.5px] text-fg-2">{money(p.price)}</span>
                        </span>
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]",
                            productId === p.id ? "border-ink bg-ink text-on-ink" : "border-line-2",
                          )}
                        >
                          {productId === p.id && <Check className="size-3" strokeWidth={3.5} />}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-[18px] bg-sunken/70 p-4 text-[13px] leading-snug text-fg-2">
                  Nenhum produto pode ser prêmio ainda: precisa estar disponível, ter preço fechado e não ser vendido por kg ou por quantidade.
                </p>
              )}
            </Field>
          )}

          {rewardType === "PERCENT" ? (
            <>
              <Field label="Desconto do prêmio (nos itens)" error={err("rewardPercent")}>
                <NumberPicker
                  name="rewardPercent"
                  value={pct}
                  onChange={setPct}
                  min={LOYALTY_PERCENT.min}
                  max={LOYALTY_PERCENT.max}
                  step={5}
                  presets={PERCENTS}
                  unit={() => "% off"}
                  label="porcentagem"
                />
              </Field>
              <Field label="Teto do desconto" hint="Opcional. Ex.: 40% off, mas no máximo R$ 30,00." error={err("maxDiscount")} htmlFor="maxDiscount">
                <MoneyInput id="maxDiscount" name="maxDiscount" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
              </Field>
            </>
          ) : (
            // escondidos: voltar para % não perde o que estava escolhido
            <>
              <input type="hidden" name="rewardPercent" value={pct} />
              <input type="hidden" name="maxDiscount" value={maxDiscount} />
            </>
          )}

          {rewardType === "FIXED" ? (
            <Field label="Valor do desconto" hint="De R$ 1 a R$ 500, descontado dos itens." error={err("rewardAmount")} htmlFor="rewardAmount">
              <MoneyInput id="rewardAmount" name="rewardAmount" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          ) : (
            <input type="hidden" name="rewardAmount" value={amount} />
          )}

          {effective != null && (
            <div className="flex items-start gap-3 rounded-[18px] bg-sunken/70 p-4">
              <Scale className="mt-0.5 size-[18px] shrink-0 text-fg-2" />
              <p className="text-[13px] leading-relaxed text-fg-2">
                Na prática, é como dar <b className="text-ink">{effective.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</b> de
                desconto em cada compra, só que o cliente precisa voltar {goal + 1} vezes para usar.
                {prizeCost != null && ticket && (
                  <>
                    {" "}
                    Com o seu ticket médio de {money(ticket)}, o prêmio sai por volta de <b className="text-ink">{money(prizeCost)}</b>.
                  </>
                )}
                {effective > 8 && (
                  <span className="mt-1 block font-medium text-amber-deep">
                    {rewardType === "PERCENT"
                      ? "Generoso: vale colocar um teto no desconto para proteger sua margem."
                      : "Generoso: confira se o prêmio cabe na sua margem."}
                  </span>
                )}
              </p>
            </div>
          )}
        </FormSection>

        <FormSection icon={<Star />} title="Avaliações" description="Nota e foto de cliente ajudam quem ainda não comprou a decidir.">
          <input type="hidden" name="reviewStampShown" value="1" />
          <OptionCard
            name="reviewStamp"
            checked={reviewStamp}
            onChange={setReviewStamp}
            icon={<Stamp />}
            title="Dar 1 selo a quem avaliar"
            text={`Vale qualquer nota, e no máximo 1 selo a cada ${REVIEW_STAMP_DAYS} dias por cliente. Segue o pedido mínimo do cartão.`}
          />
        </FormSection>

        <FormSection icon={<Check />} title="Proteções" description="Opcional. Deixe em branco para não limitar.">
          <Field
            label="Pedido mínimo para ganhar selo"
            hint="Compras menores não contam selo."
            error={err("minOrder")}
            htmlFor="minOrder"
          >
            <MoneyInput id="minOrder" name="minOrder" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
          </Field>
          <ul className="grid gap-2 text-[13px] leading-snug text-fg-2">
            {[
              "1 selo por dia na sua loja: dividir uma compra em várias não enche o cartão.",
              "O selo só vem quando você conclui o pedido feito pelo app.",
              "O prêmio não soma com cupom, e o pedido com prêmio não ganha selo.",
              "Pedido cancelado devolve o prêmio para o cliente.",
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <span className="mt-[3px] grid size-4 shrink-0 place-items-center rounded-full bg-mint text-white">
                  <Check className="size-2.5" strokeWidth={3.5} />
                </span>
                {t}
              </li>
            ))}
          </ul>
        </FormSection>
      </div>

      {/* prévia ao vivo, como o cliente vê */}
      <aside className="grid gap-3 lg:sticky lg:top-6">
        <p className="text-[13px] font-medium text-fg-2">Prévia</p>
        <LoyaltyCardFace
          look={look}
          storeName={storeName}
          logoUrl={logoUrl}
          coverUrl={coverUrl}
          goal={goal}
          stamps={sample.stamps}
          rewardLabel={label}
          className="drop-shadow-[0_14px_20px_rgb(0_0_0/.14)]"
        />
        <p className="text-[13px] leading-snug text-fg-2">
          O cliente vê: <b className="font-semibold text-ink">{rulesText(rules, label, money)}</b> 1 selo por pedido concluído no app, até 1 por
          dia.
        </p>
        <p className="text-[12.5px] leading-snug text-fg-3">
          Exemplo de um cliente com {sample.stamps} {sample.stamps === 1 ? "selo" : "selos"}.
        </p>
      </aside>

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 rounded-[26px] bg-card p-2 pl-5 shadow-pop lg:col-span-2 lg:bottom-4">
        <div className="min-w-0 flex-1">
          {state?.message && (!state.ok || !dirty) ? (
            <FormMessage state={state} />
          ) : dirty ? (
            <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <span className="size-2 shrink-0 rounded-full bg-amber" aria-hidden />
              Alterações não salvas
            </p>
          ) : (
            <p className="flex items-center gap-2 text-[13px] text-fg-2">
              <span className="grid size-[18px] shrink-0 place-items-center rounded-full bg-mint text-white">
                <Check className="size-2.5" strokeWidth={3.5} />
              </span>
              Tudo salvo
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-on-ink transition-[transform,opacity] active:scale-[.98] disabled:opacity-35"
        >
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Salvando…
            </>
          ) : (
            "Salvar"
          )}
        </button>
      </div>
    </form>
  );
}

/** Número com − / + e atalhos em pílula; envia o valor num input escondido */
function NumberPicker({
  name,
  value,
  onChange,
  min,
  max,
  step,
  presets,
  unit,
  label,
}: {
  name: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
  presets: number[];
  unit: (n: number) => string;
  label: string;
}) {
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const stepBtn =
    "grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink disabled:opacity-30 disabled:hover:border-line-2 [&_svg]:size-4";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <input type="hidden" name={name} value={value} />
      <div className="flex items-center gap-2">
        <button type="button" className={stepBtn} onClick={() => set(value - step)} disabled={value <= min} aria-label={`Menos ${label}`}>
          <Minus />
        </button>
        <output aria-live="polite" className="min-w-[92px] text-center">
          <span className="text-[26px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{value}</span>
          <span className="ml-1 text-[13px] font-medium text-fg-2">{unit(value)}</span>
        </output>
        <button type="button" className={stepBtn} onClick={() => set(value + step)} disabled={value >= max} aria-label={`Mais ${label}`}>
          <Plus />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Atalhos de ${label}`}>
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={p === value}
            onClick={() => set(p)}
            className={cn(
              "inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium tabular-nums transition-colors",
              p === value ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3",
            )}
          >
            {p}
            {name === "rewardPercent" ? "%" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Escolha única em pílulas (segmentado) */
function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; icon?: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="grid auto-cols-fr grid-flow-col overflow-hidden rounded-full border border-line-2" role="radiogroup" aria-label={label}>
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-1.5 text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4",
            i > 0 && "border-l border-line-2",
            value === o.value ? "bg-coral-soft text-ink" : "bg-card text-fg hover:bg-hover",
          )}
        >
          {value === o.value ? <Check strokeWidth={3} /> : o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Swatch({ color, active, onClick, label }: { color: string; active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn("size-9 rounded-full transition-transform active:scale-95", active && "ring-2 ring-ink ring-offset-2")}
      style={{ background: color }}
    />
  );
}
