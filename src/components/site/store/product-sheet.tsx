"use client";

import { canSchedule } from "@/lib/scheduled-order";
import { daysText } from "@/lib/made-to-order";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Clock, FileText, MessageCircle, Moon, PackageCheck, PauseCircle, Share2, ShoppingBag } from "lucide-react";
import { resolveOptions, serviceInCart, unitPrice, type OptionGroup } from "@/lib/cart";
import { productShareText, shownPrice } from "@/lib/price-type";
import { ANSWER_MAX, NO, YES, cleanAnswers, durationRangeText, durationText, type ServiceQuestion } from "@/lib/service-questions";
import { lineMinutes } from "@/lib/booking";
import { money } from "@/lib/format";
import { cn, whatsappLink } from "@/lib/utils";
import { rxContactText, rxOrderable } from "@/lib/rx";
import { useStorePage } from "@/components/site/cart/cart-context";
import { closedByHours, neverOpens } from "@/lib/hours";
import { saleText } from "@/lib/sale-hours";
import { comboSaves } from "@/lib/combo";
import { notePlaceholder } from "@/lib/verticals";
import { choiceNote, noteRoom, splitChoiceNote } from "@/lib/choice-ask";
import { shareLink } from "@/components/site/share";
import { Sheet, SheetClose } from "./sheet";
import { PriceTag, ProductArt, QtyStepper } from "./product-bits";
import { pausedNotice, savesForLater } from "./save-for-later";
import { flyToCart, reducedMotion } from "@/components/site/cart/fly-to-cart";
import { StockAlertButton } from "./stock-alert-button";
import { ChoiceField } from "./choice-field";
import { billOf, inBagText, priceRange, usesNewSheet, valueText } from "./by-amount";
import { AmountPicker, BillBox, ChoiceGroup } from "./by-amount-ui";
import { snapAmount } from "@/lib/measure";
import type { MenuProduct } from "./types";

/** Sheet do produto: arte grande, descrição, observação, quantidade e "Adicionar · R$" */
export function ProductSheet() {
  const { productId, productsById, closeProduct, editKey } = useStorePage();
  // mantém o último produto visível enquanto o sheet anima a saída
  const [shownId, setShownId] = useState(productId);
  if (productId && productId !== shownId) setShownId(productId);
  const product = shownId ? productsById.get(shownId) : undefined;
  const titleId = useId();

  return (
    <Sheet open={Boolean(productId && product)} onClose={closeProduct} labelledBy={titleId} size="lg">
      {product && <ProductBody key={`${product.id}:${editKey ?? ""}`} product={product} titleId={titleId} />}
    </Sheet>
  );
}

function ProductBody({ product: p, titleId }: { product: MenuProduct; titleId: string }) {
  const { store, enabled, add, closeProduct, openInfo, qtyByProduct, toast, cart, lines, editKey, saveEdit, productId } = useStorePage();
  // "Editar" da sacola: a ficha abre com o que já estava escolhido
  const [from] = useState(() => (editKey ? (cart?.lines.find((l) => l.key === editKey) ?? null) : null));
  const [said] = useState(() => splitChoiceNote(from?.note));
  // remédio com receita: só consulta (fala com a farmácia), nunca vai para a sacola
  const [qty, setQty] = useState(from?.qty ?? 1);
  const [note, setNote] = useState(said.rest);
  // sabor, cor… que a loja descreveu sem cadastrar: o cliente diz aqui (pergunta → resposta)
  const [choices, setChoices] = useState<Record<string, string>>(() => Object.fromEntries(said.choices.map((c) => [c.key, c.value])));
  const asksRef = useRef<HTMLDivElement>(null);
  const choiceId = useId();
  const chosen = p.asks.map((a) => ({ key: a.key, value: choices[a.key] ?? "" }));
  const undecided = p.asks.find((a) => !choices[a.key]);
  const noteMax = noteRoom(chosen);
  // por quantidade, por medida ou com preço por sabor: escolhas com o preço à direita (o item antigo segue igual)
  const isNew = usesNewSheet(p);
  const measure = p.priceType === "QUOTE" ? null : p.measure;
  const [picked, setPicked] = useState<Record<string, string[]>>(() => {
    const had = new Set(from?.options);
    return Object.fromEntries(
      p.options.flatMap((g) => {
        if (g.fixed) return [];
        const on = from ? g.choices.filter((c) => had.has(c.id)) : isNew && g.min > 0 && g.choices.length === 1 ? g.choices : [];
        return on.length ? [[g.id, on.map((c) => c.id)]] : [];
      }),
    );
  });
  // a sacola já converteu: 300 g continuam 300 g se a loja passou a vender por kg
  const [amount, setAmount] = useState(() => (measure ? snapAmount(measure, lines.find((l) => l.key === from?.key)?.amount) : 1000));
  const [tried, setTried] = useState(false);
  // serviço: respostas às perguntas da loja (id da pergunta → resposta)
  const [answers, setAnswers] = useState<Record<string, string>>(from?.answers ?? {});
  const answered = cleanAnswers(p.questions, answers);
  const unanswered = answered.ok ? null : (p.questions.find((q) => q.label === answered.missing) ?? null);
  const groupsRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const noteId = useId();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const opts = resolveOptions(p.options, Object.values(picked).flat());
  // itens do combo entram sozinhos: só o resto é escolha do cliente
  const groups = p.options.filter((g) => !g.fixed);
  const missing = groups.find((g) => (picked[g.id]?.length ?? 0) < g.min);
  // loja aberta, mas fora do dia ou horário deste produto (fechada: o cliente pode agendar ou guardar)
  const offHours = p.offHours && !closedByHours(store);
  const saves = comboSaves(p);
  // porte e pelo mudam o tempo: faixa até escolher o obrigatório, depois o tempo exato
  const timeText = missing ? durationRangeText(p.durationMin, p.options) : durationText(lineMinutes({ durationMin: p.durationMin, options: opts.chosen, measure: measure && { unit: measure.unit, asked: amount } }));
  const quote = p.priceType === "QUOTE";
  // loja fechada que aceita agendar: o cliente escolhe o horário na sacola
  const schedulable =
    store.acceptingOrders && canSchedule({ kind: store.kind, acceptsScheduled: Boolean(store.acceptsScheduled), hasMadeToOrder: Boolean(p.leadTimeDays) });
  // pausada pelo lojista: a sacola não deixa enviar, então a ficha não promete
  const paused = pausedNotice(store);
  const keepsForLater = savesForLater(
    { acceptingOrders: store.acceptingOrders, closed: closedByHours(store) },
    { goesClosed: Boolean(quote || p.leadTimeDays || schedulable || (store.timeBooking && p.durationMin)) },
  );
  const total = ((quote ? 0 : unitPrice(p)) + opts.extra) * qty;
  // valor só no tamanho e nada escolhido ainda: o botão mostra o mínimo, não "Grátis"
  const shown = shownPrice(p);
  const least = !quote && missing && total === 0 && shown.priceType === "FROM" ? shown.price * qty : 0;
  const mine = lines.filter((l) => l.productId === p.id && l.key !== from?.key);
  const inCart = (qtyByProduct.get(p.id) ?? 0) - (from?.qty ?? 0);
  // estoque controlado: não deixa pôr na sacola mais do que a loja tem
  // serviço (corte, visita técnica…) é um por pedido: sem seletor de quantidade
  const orderable = rxOrderable(p, enabled);
  const single = store.kind === "service";
  // …mas o mesmo serviço com respostas diferentes (dois carros) são atendimentos diferentes
  const perAnswer = single && p.questions.length > 0;
  // por medida não há estoque em unidades, e o mesmo item soma na linha dele
  const cap = measure ? null : perAnswer ? p.stock : single ? Math.min(1, p.stock ?? 1) : p.stock;
  const left = cap == null ? null : Math.max(0, cap - inCart);
  // à direita, no botão de adicionar; sob orçamento e sem adicional pago não há valor
  const packId = p.options.flatMap((g) => (g.role === "pack" ? (picked[g.id] ?? []) : []))[0] ?? null;
  const item = { ...p, measure };
  const range = isNew ? priceRange(item, Object.values(picked).flat(), amount) : null;
  // com quantidade e sabor escolhidos aqui, outra quantidade é outro item da sacola
  const stepper = !single && !measure && (!p.options.some((g) => g.role === "pack") || !p.options.some((g) => g.role === "flavor") || (from?.qty ?? 1) > 1);
  const value = range ? valueText(item, { lo: range.lo * qty, hi: range.hi * qty }) : quote ? (total > 0 ? `${money(total)} +` : null) : least > 0 ? `${money(least)}+` : total === 0 ? "Grátis" : p.priceType === "FROM" ? `${money(total)}+` : money(total);
  const maxQty = left == null ? 99 : Math.max(1, Math.min(99, left));

  async function share() {
    const r = await shareLink({
      storeId: store.id,
      productId: p.id,
      title: `${p.name} — ${store.name}`,
      text: productShareText(p, store.name),
      path: `/loja/${store.slug}?produto=${p.id}`,
    });
    if (r === "copied") toast("Link do produto copiado", "info");
    else if (r === "failed") toast("Não deu para compartilhar agora.", "info");
  }

  function toggle(g: OptionGroup, choiceId: string) {
    setPicked((prev) => {
      const cur = prev[g.id] ?? [];
      if (g.max === 1) return { ...prev, [g.id]: cur[0] === choiceId && g.min === 0 ? [] : [choiceId] };
      if (cur.includes(choiceId)) return { ...prev, [g.id]: cur.filter((c) => c !== choiceId) };
      if (cur.length >= g.max) return prev;
      return { ...prev, [g.id]: [...cur, choiceId] };
    });
  }

  // já foi para a sacola: a folha ainda está fechando, e o segundo toque poria de novo. Reabriu, vale outra vez
  const sent = useRef(false);
  useEffect(() => {
    if (productId) sent.current = false;
  }, [productId]);

  function submit() {
    if (sent.current) return;
    if (missing || !opts.ok) {
      setTried(true);
      const el = groupsRef.current?.querySelector(`[data-group="${missing?.id}"]`);
      // lista de sabores pode ser mais alta que a tela: mostra o começo dela
      el?.scrollIntoView({ behavior: "smooth", block: isNew ? "start" : "center" });
      if (isNew) el?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (unanswered) {
      setTried(true);
      groupsRef.current?.querySelector(`[data-question="${unanswered.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (undecided) {
      setTried(true);
      const el = asksRef.current?.querySelector(`[data-ask="${undecided.key}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector<HTMLElement>("[data-choice-input]")?.focus({ preventScroll: true });
      return;
    }
    if (note.length > noteMax) {
      noteRef.current?.focus();
      toast(`Sua observação passou do limite. Deixe com até ${noteMax} letras.`, "info");
      return;
    }
    const fullNote = choiceNote(chosen, note);
    if (perAnswer && !measure && serviceInCart((cart?.lines ?? []).filter((l) => l.key !== from?.key), p.id, fullNote, opts.ids, answers)) {
      toast(`${p.name} com essas respostas já está na sua sacola.`, "info");
      return;
    }
    if (left === 0) {
      toast(single ? `${p.name} já está na sua sacola.` : `Todas as unidades de ${p.name} já estão na sua sacola.`, "info");
      return;
    }
    const much = measure ? amount : undefined;
    if (from) {
      sent.current = true;
      saveEdit(from.key, { productId: p.id, qty: measure || single ? 1 : Math.min(qty, maxQty), note: fullNote, options: opts.ids, answers, amount: much, unit: measure?.unit });
      return closeProduct();
    }
    // com movimento: o item voa até a sacola (sem aviso por cima); sem movimento: aviso normal
    const flies = !reducedMotion();
    if (add(p.id, single || measure ? 1 : Math.min(qty, maxQty), fullNote, opts.ids, answers, flies, much)) {
      sent.current = true;
      if (flies) flyToCart(artRef.current);
      closeProduct();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* arte */}
      {/* no desktop a arte preenche a coluna por posição absoluta: com altura
          "100%" o contêiner de tamanho ficava sem altura e o emoji sumia */}
      <div ref={artRef} className="relative shrink-0 sm:min-h-[440px]">
        <ProductArt
          name={p.name}
          imageUrl={p.imageUrl}
          emoji={p.emoji}
          // com sabores ou medida para escolher, a foto cede lugar à lista
          className={cn(isNew ? "h-[clamp(120px,calc(44dvh-190px),150px)]" : "h-[clamp(140px,calc(44dvh-150px),220px)]", "w-full sm:absolute sm:inset-0 sm:h-auto")}
          emojiScale={0.56}
          fit="contain"
        />
        <SheetClose onClick={closeProduct} tone="glass" className="hit absolute right-3 top-3 z-30 sm:hidden" />
      </div>

      {/* conteúdo */}
      <div className="flex min-h-0 flex-1 flex-col">
        {/* relative: o botão escondido (sr-only) das escolhas fica preso aqui; sem isso, o foco nele rolava a folha inteira */}
        <div className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3 sm:px-7 sm:pb-5 sm:pt-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[12.5px] sm:text-[13px] text-fg-2">{p.section || (store.kind === "food" ? "Cardápio" : "Catálogo")}</div>
              <h2 id={titleId} className="mt-0.5 text-[18px] font-semibold leading-snug text-ink sm:text-[22px]">
                {p.name}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={share}
                aria-label={`Compartilhar ${p.name}`}
                title="Compartilhar"
                className="hit press relative grid size-9 sm:size-10 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised"
              >
                <Share2 className="size-4 sm:size-[18px]" strokeWidth={2} />
              </button>
              <SheetClose onClick={closeProduct} className="hidden sm:grid" />
            </div>
          </div>
          {p.description && <p className="mt-2 whitespace-pre-line break-words text-[13px] sm:text-[14px] leading-snug sm:leading-relaxed text-fg-2">{p.description}</p>}
          <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <PriceTag {...shown} size="lg" />
            {timeText && (
              <span className="inline-flex items-center gap-1 text-[12.5px] sm:text-[13.5px] font-medium text-fg-2">
                <Clock className="size-4" strokeWidth={2.2} aria-hidden /> {timeText}
              </span>
            )}
          </div>
          {p.priceType !== "FIXED" && (
            <p className="mt-1.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
              {quote ? "A loja vê o que você precisa e manda o valor antes de fazer." : "O valor final depende do serviço. A loja confirma com você antes de fazer."}
            </p>
          )}
          {p.combo.length > 0 && (
            <div className="mt-3 rounded-[14px] bg-sunken/70 p-3">
              <p className="text-[12.5px] sm:text-[13px] font-semibold text-ink">Vem no combo</p>
              <ul className="mt-1 grid gap-0.5 text-[13px] sm:text-[14px] leading-snug text-fg">
                {p.combo.map((c, i) => (
                  <li key={i}>
                    <b className="font-semibold tabular-nums text-ink">{c.qty}×</b> {c.name}
                  </li>
                ))}
              </ul>
              {saves > 0 && (
                <p className="mt-1.5 text-[12.5px] sm:text-[13px] text-fg-2">
                  Separado: <s className="tabular-nums">{money(p.apart)}</s> · <b className="font-semibold text-mint">você economiza {money(saves)}</b>
                </p>
              )}
            </div>
          )}
          {p.available && p.windows.length > 0 && (
            <p className={cn("mt-3 flex items-start gap-2.5 rounded-[14px] p-3 text-[12.5px] sm:text-[13px] leading-snug", offHours ? "bg-coral-soft text-coral" : "bg-sunken/70 text-fg-2")}>
              <Clock className="mt-px size-4 shrink-0" strokeWidth={2.2} aria-hidden />
              <span>
                <b className="font-semibold">{offHours ? "Não dá para pedir agora." : "Tem dia e hora."}</b> A loja vende só {saleText(p.windows)}.
              </span>
            </p>
          )}
          {p.available && p.leadTimeDays != null && (
            <p className="mt-3 flex items-start gap-2.5 rounded-[14px] bg-sunken/70 p-3 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
              <PackageCheck className="mt-px size-4 shrink-0 text-ink" strokeWidth={2.2} aria-hidden />
              <span>
                <b className="font-semibold text-ink">Sob encomenda · até {daysText(p.leadTimeDays)}.</b> A loja prepara depois que você pede e
                avisa quando ficar pronto.
              </span>
            </p>
          )}
          {p.requiresPrescription && (
            <p className="mt-3 flex items-start gap-2.5 rounded-[14px] bg-sunken/70 p-3 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
              <FileText className="mt-px size-4 shrink-0 text-ink" strokeWidth={2.2} aria-hidden />
              <span>
                <b className="font-semibold text-ink">Remédio com receita: não é vendido pelo app.</b> Fale com a farmácia pelo
                WhatsApp para saber se tem e combinar a entrega ou a retirada com a receita.
              </span>
            </p>
          )}
          {p.available && !measure && p.stock != null && p.stock <= 5 && (
            <p className="mt-2 text-[12.5px] sm:text-[13px] font-semibold text-coral">
              {p.stock === 1 ? "Última unidade" : `Últimas ${p.stock} unidades`}
            </p>
          )}
          {inCart > 0 && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-[4px] bg-coral-soft px-2 py-1 text-[12px] sm:text-[12.5px] font-medium text-coral">
              <ShoppingBag className="size-3.5" /> {from ? "Fora este, você" : "Você"} já tem {inBagText(mine)} na sacola
            </p>
          )}

          {p.available && (groups.length > 0 || p.questions.length > 0 || measure) && (
            <div ref={groupsRef} className="-mx-4 mt-4 sm:mt-6 grid gap-4 sm:gap-5 sm:-mx-7">
              {p.questions.map((q) => (
                <QuestionBlock
                  key={q.id}
                  question={q}
                  value={answers[q.id] ?? ""}
                  onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                  disabled={!orderable}
                  error={tried && unanswered?.id === q.id}
                />
              ))}
              {groups.map((g) => {
                const block = {
                  group: g,
                  selected: picked[g.id] ?? [],
                  onToggle: (c: string) => toggle(g, c),
                  timed: Boolean(p.durationMin),
                  disabled: !orderable,
                  error: tried && (picked[g.id]?.length ?? 0) < g.min,
                };
                return isNew ? <ChoiceGroup key={g.id} item={item} packId={packId} {...block} /> : <OptionGroupBlock key={g.id} {...block} />;
              })}
              {measure && (
                <div>
                  <AmountPicker measure={measure} value={amount} onChange={setAmount} disabled={!orderable} />
                  {/* a conta só abre com tudo o que é obrigatório escolhido */}
                  {(!missing || measure.weigh) && (
                    <BillBox name={p.name} measure={measure} bill={missing || !opts.chosen.some((c) => c.price > 0) ? null : billOf({ ...item, measure }, opts.chosen, amount)} />
                  )}
                </div>
              )}
            </div>
          )}

          {orderable && p.available && p.asks.length > 0 && (
            <div ref={asksRef} className="-mx-4 mt-4 sm:mt-6 grid gap-4 sm:gap-5 sm:-mx-7">
              {p.asks.map((a) => {
                const empty = !choices[a.key];
                const id = `${choiceId}-${a.key}`;
                return (
                  <div key={a.key} data-ask={a.key}>
                    <div className="flex items-center justify-between gap-3 bg-sunken px-4 py-2 sm:px-7 sm:py-3">
                      <span className="min-w-0">
                        <span id={id} className="block text-[14px] sm:text-[15px] font-semibold text-ink">
                          {a.label}
                        </span>
                        <span id={`${id}-hint`} className="block text-[12px] sm:text-[12.5px] text-fg-2">
                          {tried && empty ? "Escolha para continuar" : a.choices.length ? (a.max > 1 ? `Escolha até ${a.max}` : "Escolha 1") : "A loja vê isso junto com o pedido"}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold uppercase tracking-[.04em]",
                          !empty ? "bg-mint-soft text-mint" : tried ? "bg-coral text-white" : "bg-ink text-on-ink",
                        )}
                      >
                        {empty ? "Obrigatório" : <Check className="size-3.5" strokeWidth={3} aria-label="Escolhido" />}
                      </span>
                    </div>
                    <div className="px-4 pt-3 sm:px-7">
                      <ChoiceField
                        ask={a}
                        asks={p.asks.length}
                        initial={choices[a.key]}
                        labelledBy={id}
                        describedBy={`${id}-hint`}
                        error={tried && empty}
                        onChange={(v) => setChoices((c) => ({ ...c, [a.key]: v }))}
                      />
                    </div>
                  </div>
                );
              })}
              {qty > 1 && (
                <p className="-mt-2 px-4 text-[12px] sm:text-[12.5px] leading-snug text-fg-2 sm:px-7">
                  As {qty} unidades vão iguais. Para escolhas diferentes, adicione uma de cada vez.
                </p>
              )}
            </div>
          )}

          {orderable && p.available && (
            <div className="-mx-4 mt-4 sm:mt-6 sm:-mx-7">
              <div className="bg-sunken px-4 py-2 sm:px-7 sm:py-3">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={noteId} className="text-[14px] sm:text-[15px] font-semibold text-ink">
                  Alguma observação?
                </label>
                <span className={cn("text-[12px] tabular-nums", note.length > noteMax ? "font-semibold text-coral" : "text-fg-2")}>
                  {note.length}/{noteMax}
                </span>
              </div>
              </div>
              <textarea
                ref={noteRef}
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, Math.max(noteMax, note.length)))}
                maxLength={noteMax}
                rows={2}
                placeholder={notePlaceholder(store.kind, false, store.sweets)}
                className="mx-4 mt-3 block w-[calc(100%-2rem)] resize-none rounded-[18px] bg-card shadow-float px-3.5 py-3 text-[14px] leading-relaxed text-ink outline-none transition-colors placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink sm:mx-7 sm:w-[calc(100%-3.5rem)]"
              />
            </div>
          )}

          {orderable && paused && p.available && (
            <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-amber-soft p-3 text-[12.5px] sm:text-[13px] leading-snug text-fg">
              <PauseCircle className="mt-px size-4 shrink-0 text-amber-deep" />
              <span>
                <b className="font-semibold text-ink">Pedidos pausados agora.</b> {paused}
              </span>
            </p>
          )}

          {orderable && !paused && closedByHours(store) && p.available && (
            <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-sunken p-3 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
              <Moon className="mt-px size-4 shrink-0 text-lavender" />
              {store.timeBooking && p.durationMin ? (
                <span>
                  <b className="font-semibold text-ink">Loja fechada agora, mas dá para marcar.</b> Escolha o dia e o horário na
                  sacola e envie: a loja confirma quando abrir.
                </span>
              ) : quote ? (
                <span>
                  <b className="font-semibold text-ink">Loja fechada, mas o pedido de orçamento pode ir agora.</b> A loja
                  responde quando abrir{store.openLabel.startsWith("Abre") ? ` (${store.openLabel.toLowerCase()})` : ""}.
                </span>
              ) : p.leadTimeDays && !neverOpens(store.openingHours) ? (
                <span>
                  <b className="font-semibold text-ink">Loja fechada, mas encomenda pode.</b> Envie agora: a loja confirma
                  quando abrir{store.openLabel.startsWith("Abre") ? ` (${store.openLabel.toLowerCase()})` : ""}.
                </span>
              ) : schedulable ? (
                <span>
                  <b className="font-semibold text-ink">Loja fechada agora, mas dá para agendar.</b> Escolha o horário na sacola: a
                  loja confirma quando abrir{store.openLabel.startsWith("Abre") ? ` (${store.openLabel.toLowerCase()})` : ""}.
                </span>
              ) : (
                <span>
                  <b className="font-semibold text-ink">Loja fechada agora.</b> Você pode guardar na sacola; o pedido só
                  pode ser enviado quando ela abrir{store.openLabel.startsWith("Abre") ? ` (${store.openLabel.toLowerCase()})` : ""}.
                </span>
              )}
            </p>
          )}
        </div>

        {/* rodapé */}
        <div className="shrink-0 border-t border-line bg-card px-4 py-2.5 max-[380px]:px-3 sm:px-6 sm:py-4">
          {!p.available && p.combo.length > 0 ? (
            <p className="grid min-h-11 sm:min-h-12 place-items-center text-center text-[13px] sm:text-[14px] font-medium text-fg-2">Combo esgotado por enquanto: falta um dos itens.</p>
          ) : !p.available ? (
            <StockAlertButton productId={p.id} toast={toast} />
          ) : p.requiresPrescription ? (
            store.whatsapp ? (
              <a
                href={whatsappLink(store.whatsapp, rxContactText(p.name, store.name)) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                data-autofocus
                className="flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-full bg-coral px-4 text-[14.5px] sm:text-[15px] font-semibold text-white transition-[filter] hover:brightness-95"
              >
                <MessageCircle className="size-[18px] sm:size-5" aria-hidden /> Falar com a farmácia
              </a>
            ) : (
              <button
                type="button"
                data-autofocus
                onClick={openInfo}
                className="h-11 sm:h-12 w-full rounded-full bg-coral px-4 text-[14.5px] sm:text-[15px] font-semibold text-white hover:brightness-95"
              >
                Ver contatos da farmácia
              </button>
            )
          ) : enabled && offHours ? (
            <p className="grid min-h-11 sm:min-h-12 place-items-center rounded-full bg-sunken px-4 py-2 text-center text-[13px] sm:text-[14px] font-semibold text-fg-2">Volte no horário de venda para pedir</p>
          ) : enabled ? (
            <div className="flex items-center gap-3 max-[380px]:gap-2">
              {stepper && (
                <QtyStepper
                  value={Math.min(qty, maxQty)}
                  max={maxQty}
                  onChange={(v) => setQty(Math.max(1, Math.min(maxQty, v)))}
                  className="max-[380px]:[&>button]:size-9"
                />
              )}
              <button
                type="button"
                data-autofocus
                onClick={submit}
                className={cn(
                  "flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-coral px-4 text-[14.5px] sm:text-[15px] font-semibold text-white max-[380px]:px-3 max-[380px]:text-[14px]",
                  "transition-[transform,background-color] duration-200 hover:brightness-95 active:scale-[.98]",
                  value ? "justify-between" : "justify-center",
                )}
              >
                <span className="truncate">{missing && tried ? (
                    `Escolha: ${missing.name}`
                  ) : unanswered && tried ? (
                    `Responda: ${unanswered.label}`
                  ) : undecided && tried ? (
                    undecided.label
                  ) : from ? (
                    "Salvar"
                  ) : single && left === 0 ? (
                    "Já está na sacola"
                  ) : keepsForLater ? (
                    <>
                      Guardar<span className="max-sm:hidden"> na sacola</span>
                    </>
                  ) : quote ? (
                    <>
                      Adicionar<span className="max-[380px]:hidden"> ao orçamento</span>
                    </>
                  ) : (
                    "Adicionar"
                  )}</span>
                {value && <span className="shrink-0 tabular-nums">{value}</span>}
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12.5px] sm:text-[13px] leading-snug text-fg-2">Esta loja ainda não recebe pedidos pelo app.</p>
              <button
                type="button"
                onClick={openInfo}
                className="hit relative h-9 sm:h-11 shrink-0 rounded-full bg-coral px-5 text-[13px] sm:text-[14px] font-semibold text-white hover:brightness-95"
              >
                Ver contatos
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Um grupo de opções: escolha única (bolinha) ou várias (caixinha), com o preço de cada uma */
function OptionGroupBlock({
  group: g,
  selected,
  onToggle,
  timed,
  disabled,
  error,
}: {
  group: OptionGroup;
  selected: string[];
  onToggle: (choiceId: string) => void;
  /** serviço com duração: mostra o tempo que cada opção soma */
  timed: boolean;
  disabled: boolean;
  error: boolean;
}) {
  const single = g.max === 1;
  const full = !single && selected.length >= g.max;
  const rule =
    g.min > 0 && g.min === g.max
      ? g.min === 1
        ? "Escolha 1"
        : `Escolha ${g.min}`
      : g.min > 0
        ? `Escolha de ${g.min} a ${g.max}`
        : single
          ? "Opcional"
          : `Até ${g.max}`;
  return (
    <fieldset data-group={g.id} className="min-w-0">
      <legend className="flex w-full items-center justify-between gap-3 bg-sunken px-4 py-2 sm:px-7 sm:py-3">
        <span className="min-w-0">
          <span className="block text-[14px] sm:text-[15px] font-semibold text-ink">{g.name}</span>
          <span className="block text-[12px] sm:text-[12.5px] text-fg-2">
            {rule}
            {!single && selected.length > 0 && ` · ${selected.length} de ${g.max}`}
          </span>
        </span>
        {g.min > 0 && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold uppercase tracking-[.04em]",
              selected.length >= g.min ? "bg-mint-soft text-mint" : error ? "bg-coral text-white" : "bg-ink text-on-ink",
            )}
          >
            {selected.length >= g.min ? <Check className="size-3.5" strokeWidth={3} /> : "Obrigatório"}
          </span>
        )}
      </legend>
      <ul className="divide-y divide-line px-4 sm:px-7">
        {g.choices.map((c) => {
          const on = selected.includes(c.id);
          const blocked = disabled || (full && !on);
          return (
            <li key={c.id}>
              <label className={cn("flex cursor-pointer items-center gap-3 py-3", blocked && "cursor-not-allowed opacity-50")}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] sm:text-[14.5px] text-ink">{c.name}</span>
                  {(c.price > 0 || (timed && c.minutes)) && (
                    <span className="block text-[12.5px] sm:text-[13px] tabular-nums text-fg-2">
                      {[c.price > 0 && `+ ${money(c.price)}`, timed && c.minutes && `+ ${durationText(c.minutes).replace("≈ ", "")}`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <input
                  type={single ? "radio" : "checkbox"}
                  name={`opt-${g.id}`}
                  checked={on}
                  disabled={blocked}
                  onChange={() => onToggle(c.id)}
                  onClick={() => {
                    // rádio opcional: tocar de novo desmarca
                    if (single && on && g.min === 0) onToggle(c.id);
                  }}
                  className={cn("size-5 shrink-0 accent-coral", single ? "rounded-full" : "rounded-[5px]")}
                />
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

/** Pergunta da loja (serviço): texto curto, sim/não ou uma escolha */
function QuestionBlock({
  question: q,
  value,
  onChange,
  disabled,
  error,
}: {
  question: ServiceQuestion;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  error: boolean;
}) {
  const id = useId();
  const choices = q.kind === "yesno" ? [YES, NO] : q.kind === "choice" ? (q.choices ?? []) : [];
  return (
    <fieldset data-question={q.id} className="min-w-0">
      <legend className="flex w-full items-center justify-between gap-3 bg-sunken px-4 py-2 sm:px-7 sm:py-3">
        <label htmlFor={q.kind === "text" ? id : undefined} className="min-w-0">
          <span className="block text-[14px] sm:text-[15px] font-semibold text-ink">{q.label}</span>
          <span className="block text-[12px] sm:text-[12.5px] text-fg-2">{q.required ? "A loja precisa saber" : "Opcional"}</span>
        </label>
        {q.required && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-semibold uppercase tracking-[.04em]",
              value.trim() ? "bg-mint-soft text-mint" : error ? "bg-coral text-white" : "bg-ink text-on-ink",
            )}
          >
            {value.trim() ? <Check className="size-3.5" strokeWidth={3} /> : "Obrigatório"}
          </span>
        )}
      </legend>
      {q.kind === "text" ? (
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.slice(0, ANSWER_MAX))}
          maxLength={ANSWER_MAX}
          autoComplete="off"
          placeholder="Sua resposta"
          className={cn(
            "mx-4 mt-3 block h-11 sm:h-12 w-[calc(100%-2rem)] rounded-[16px] bg-card px-3.5 text-[14.5px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink sm:mx-7 sm:w-[calc(100%-3.5rem)]",
            error && "ring-[1.5px] ring-coral",
          )}
        />
      ) : (
        <div role="radiogroup" aria-label={q.label} className="flex flex-wrap gap-2 px-4 pt-3 sm:px-7">
          {choices.map((c) => {
            const on = value === c;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                // opcional: tocar de novo desmarca
                onClick={() => onChange(on && !q.required ? "" : c)}
                className={cn(
                  "hit relative min-h-9 sm:min-h-11 rounded-full border-[1.5px] px-4 text-[13px] sm:text-[14px] font-semibold transition-colors disabled:opacity-50",
                  on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                )}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
