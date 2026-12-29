"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { canSchedule } from "@/lib/scheduled-order";
import { resolveLines, resolveOptions, serviceInCart, unitPrice, type OptionGroup } from "@/lib/cart";
import { dealSaves, type DealLine } from "@/lib/deal";
import { dealPicks, priceNow } from "@/lib/deal-picks";
import { productShareText, shownPrice } from "@/lib/price-type";
import { QUOTE_NOTE, askedQuestions } from "@/lib/quote-questions";
import { cleanAnswers, durationRangeText, durationText } from "@/lib/service-questions";
import { lineMinutes } from "@/lib/booking";
import { money } from "@/lib/format";
import { itemPath } from "@/lib/item-ask";
import { rxOrderable } from "@/lib/rx";
import { useStorePage } from "@/components/site/cart/cart-context";
import { closedByHours } from "@/lib/hours";
import { notePlaceholder } from "@/lib/verticals";
import { choiceNote, noteRoom, splitChoiceNote } from "@/lib/choice-ask";
import { shareLink } from "@/components/site/share";
import { ReportButton } from "@/components/site/report-button";
import { Sheet } from "./sheet";
import { pausedNotice, savesForLater } from "./save-for-later";
import { flyToCart, reducedMotion } from "@/components/site/cart/fly-to-cart";
import { askLabel, billOf, inBagText, priceRange, usesNewSheet, valueText } from "./by-amount";
import { AmountPicker, BillBox, ChoiceGroup } from "./by-amount-ui";
import { EnrollSheet } from "@/components/site/enrollment/enroll-sheet";
import { TrialSheet } from "@/components/site/enrollment/trial-sheet";
import type { EnrollKind } from "@/lib/enrollment";
import { CourseBody, type CourseAsk } from "./course-body";
import { AskBlock, NoteField, OptionGroupBlock, QuestionBlock } from "./sheet-fields";
import { AskAboutItem, SheetBar } from "./sheet-bar";
import { ProductInfo, StoreNotice } from "./sheet-info";
import { SheetHero, SheetTopBar, useSheetBar, useStuck } from "./sheet-top";
import { snapAmount } from "@/lib/measure";
import { GiftBlock } from "./deal-card";
import { addCost, dealPrice, dealRole, giftPrice, giftStep, oneTap, onlyPrice } from "./deal-view";
import type { MenuProduct } from "./types";
import { useDealBag } from "./use-deal-bag";

/** Ficha do item: tela cheia no celular, janela de duas colunas no computador. Curso tem a própria tela, no mesmo lugar */
export function ProductSheet() {
  const { productId, productsById, closeProduct, editKey } = useStorePage();
  // mantém o último produto visível enquanto o sheet anima a saída
  const [shownId, setShownId] = useState(productId);
  if (productId && productId !== shownId) setShownId(productId);
  const product = shownId ? productsById.get(shownId) : undefined;
  const titleId = useId();
  // a folha da matrícula abre por cima e continua montada ao fechar: a resposta do envio ainda pode chegar
  const [asked, setAsked] = useState<Partial<Record<EnrollKind, CourseAsk>>>({});
  const [enrolling, setEnrolling] = useState<EnrollKind | null>(null);
  const ask = (kind: EnrollKind) => (to: CourseAsk) => {
    setAsked((a) => ({ ...a, [kind]: to }));
    setEnrolling(kind);
  };

  return (
    <>
      <Sheet open={Boolean(productId && product)} onClose={closeProduct} labelledBy={titleId} size="lg" full>
        {product?.course ? (
          <CourseBody
            key={product.id}
            product={product}
            offer={product.course}
            titleId={titleId}
            open={Boolean(productId)}
            onTrial={ask("TRIAL")}
            onEnroll={ask("ENROLL")}
          />
        ) : (
          product && <ProductBody key={`${product.id}:${editKey ?? ""}`} product={product} titleId={titleId} open={Boolean(productId)} />
        )}
      </Sheet>
      {(["ENROLL", "TRIAL"] as const).map((kind) => {
        const a = asked[kind];
        const Form = kind === "TRIAL" ? TrialSheet : EnrollSheet;
        return (
          a && (
            <Form
              key={`${kind}:${a.product.id}`}
              product={a.product}
              classId={a.classId}
              open={enrolling === kind}
              onClose={() => setEnrolling(null)}
              onLeave={() => {
                setEnrolling(null);
                closeProduct();
              }}
            />
          )
        );
      })}
    </>
  );
}

function ProductBody({ product: p, titleId, open }: { product: MenuProduct; titleId: string; open: boolean }) {
  const { store, enabled, add, openProduct, closeProduct, qtyByProduct, toast, cart, lines, editKey, saveEdit, todayDeals = [] } = useStorePage();
  // `deals`: as que valem no dia do pedido (agendado para outro dia, a de hoje não entra na sacola)
  const { deals, products, totals, buying } = useDealBag();
  // "Editar" da sacola: a ficha abre com o que já estava escolhido
  const [from] = useState(() => (editKey ? (cart?.lines.find((l) => l.key === editKey) ?? null) : null));
  const [said] = useState(() => splitChoiceNote(from?.note));
  // remédio com receita: só consulta (fala com a farmácia), nunca vai para a sacola
  const [qty, setQty] = useState(from?.qty ?? 1);
  const [note, setNote] = useState(said.rest);
  // sabor, cor… que a loja descreveu sem cadastrar: o cliente diz aqui (pergunta → resposta)
  const [choices, setChoices] = useState<Record<string, string>>(() => Object.fromEntries(said.choices.map((c) => [c.key, c.value])));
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
  // tentativas de adicionar faltando escolher: o que falta aparece em vermelho e, recolhido, abre
  const [tries, setTries] = useState(0);
  const tried = tries > 0;
  // serviço: respostas às perguntas da loja (id da pergunta → resposta)
  const [answers, setAnswers] = useState<Record<string, string>>(from?.answers ?? {});
  const answered = cleanAnswers(p.questions, answers);
  const unanswered = answered.ok ? null : (p.questions.find((q) => q.label === answered.missing) ?? null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const [stuck, onScroll] = useStuck(barRef, titleRef, pillRef);
  useSheetBar(open, artRef, stuck, store.brandColor);
  useFieldInView(bodyRef);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const opts = resolveOptions(p.options, Object.values(picked).flat());
  // itens do combo entram sozinhos: só o resto é escolha do cliente
  const groups = p.options.filter((g) => !g.fixed);
  const [needed, extras] = [groups.filter((g) => g.min > 0), groups.filter((g) => g.min === 0)];
  const missing = groups.find((g) => (picked[g.id]?.length ?? 0) < g.min);
  // loja aberta, mas fora do dia ou horário deste produto (fechada: o cliente pode agendar ou guardar)
  const offHours = p.offHours && !closedByHours(store);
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
  // fora do horário não há o que fazer com as escolhas: só leitura
  const answerable = orderable && !offHours;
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
  // com o contador, a pergunta pronta da quantidade não se repete
  const questions = askedQuestions(p.questions, { counter: stepper, answers: from?.answers });
  // "cada item por R$ X": o botão acompanha o preço de cima. Quem desconta é a sacola, com os adicionais à parte
  const priced = onlyPrice(todayDeals);
  const special = dealPrice(p, todayDeals);
  const [draft] = !missing ? resolveLines([{ key: "ficha", productId: p.id, qty, note: "", options: opts.ids, ...(measure ? { amount, unit: measure.unit } : {}) }], new Map([[p.id, p]])) : [];
  const off = priced && draft ? dealSaves(priced, [draft]) : 0;
  // "compre e leve": conta como a sacola fica com este item dentro
  const others = lines.filter((l) => l.key !== from?.key);
  const fee = totals?.dealFee;
  // aberta por quem se leva, com a compra já na sacola: o preço de cima e o do botão são os da promoção
  const gift = orderable && !offHours ? giftPrice(p, deals, others, totals, buying) : null;
  // aberta por quem se compra: o que dá para levar junto
  const main: DealLine = draft ?? { productId: p.id, qty: measure || single ? 1 : qty, lineTotal: Math.max(total, least, priceNow(p) * qty), section: p.section, priceType: p.priceType, measure };
  const withMain = [...others, main];
  const step = !from && orderable && !offHours && p.available ? giftStep(deals, withMain, totals, buying) : null;
  const giftList = step && ["buy", "both"].includes(dealRole(p, step.deal) ?? "") ? dealPicks(step, products, withMain, { kind: store.kind }).filter((g) => g.id !== p.id) : [];
  const [wanted, setWanted] = useState<string[]>([]);
  // diminuiu a quantidade: leva só até onde a promoção vai
  const along = giftList.length ? wanted.flatMap((id) => giftList.find((g) => g.id === id) ?? []).slice(-step!.gift) : [];
  const alongCost = addCost(deals, withMain, along.filter(oneTap).map((g) => ({ productId: g.id, qty: 1, lineTotal: priceNow(g), section: g.section, priceType: g.priceType })), fee, buying);
  const dealText = off > 0 ? `${money(draft.lineTotal - off)}${p.priceType === "FROM" ? "+" : ""}` : special && missing ? `${money(unitPrice(special) * qty)}+` : null;
  const giftText = gift && draft ? money(addCost(deals, others, [draft], fee, buying)) : gift ? `${money(unitPrice(gift) + (qty - 1) * priceNow(p))}${groups.some((g) => g.choices.some((c) => c.price > 0)) ? "+" : ""}` : null;
  // com algo indo junto, o botão soma os dois
  const low = range ? range.lo * qty : Math.max(total, least);
  const withGifts = alongCost > 0 ? `${money((draft && !range ? draft.lineTotal - off : low) + alongCost)}${!draft || p.priceType === "FROM" || (range && range.hi > range.lo) ? "+" : ""}` : null;
  const value = withGifts ?? giftText ?? dealText ?? (range ? valueText(item, { lo: range.lo * qty, hi: range.hi * qty }) : quote ? (total > 0 ? `${money(total)} +` : null) : least > 0 ? `${money(least)}+` : total === 0 ? "Grátis" : p.priceType === "FROM" ? `${money(total)}+` : money(total));
  const maxQty = left == null ? 99 : Math.max(1, Math.min(99, left));

  async function share() {
    const r = await shareLink({
      storeId: store.id,
      productId: p.id,
      title: `${p.name} — ${store.name}`,
      text: productShareText(p, store.name),
      path: itemPath(store.slug, p.id),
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

  /** falta escolher: leva até o cartão, que abre se estiver recolhido, e avisa em texto */
  function ask(card: string) {
    setTries((n) => n + 1);
    // no quadro seguinte o cartão já está aberto. Pode ser mais alto que a tela: mostra o começo dele
    requestAnimationFrame(() => {
      const el = bodyRef.current?.querySelector(card);
      el?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      el?.querySelector<HTMLElement>("input,button[aria-pressed]")?.focus({ preventScroll: true });
    });
  }

  // toque duplo: a ficha ainda está na tela enquanto sai, e o segundo toque não soma outro
  const sent = useRef(false);
  useEffect(() => {
    if (open) sent.current = false;
  }, [open]);
  function done() {
    sent.current = true;
    closeProduct();
  }

  function submit() {
    if (!open || sent.current) return;
    // na ordem da tela: o primeiro que falta
    if (unanswered) return ask(`[data-question="${unanswered.id}"]`);
    if (missing || !opts.ok) return ask(`[data-group="${missing?.id}"]`);
    if (undecided) return ask(`[data-ask="${undecided.key}"]`);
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
      saveEdit(from.key, { productId: p.id, qty: measure || single ? 1 : Math.min(qty, maxQty), note: fullNote, options: opts.ids, answers, amount: much, unit: measure?.unit });
      return done();
    }
    // com movimento: o item voa até a sacola (sem aviso por cima); sem movimento: aviso normal
    const flies = !reducedMotion();
    if (add(p.id, single || measure ? 1 : Math.min(qty, maxQty), fullNote, opts.ids, answers, flies, much)) {
      for (const g of along) if (oneTap(g)) add(g.id, 1, "", [], undefined, true);
      if (flies) flyToCart(artRef.current);
      // o que vai junto e tem escolha obrigatória: a ficha dele abre em seguida, com o preço da promoção
      const pick = along.find((g) => !oneTap(g));
      if (!pick) return done();
      sent.current = true;
      openProduct(pick.id);
    }
  }

  const label =
    unanswered && tried ? (
      askLabel("answer", unanswered.label)
    ) : missing && tried ? (
      askLabel("pick", missing.name)
    ) : undecided && tried ? (
      askLabel(undecided.choices.length ? "pick" : "answer", undecided.label)
    ) : from ? (
      "Salvar"
    ) : single && left === 0 ? (
      "Já está na sacola"
    ) : keepsForLater ? (
      <>
        Guardar<span className="@max-[480px]:hidden"> na sacola</span>
      </>
    ) : quote ? (
      <>
        Adicionar<span className={stepper ? "@max-[380px]:hidden" : undefined}> ao orçamento</span>
      </>
    ) : (
      "Adicionar"
    );
  const hasChoices = p.available && (groups.length > 0 || questions.first.length + questions.later.length > 0 || measure || (answerable && p.asks.length > 0));
  const questionBlock = (q: (typeof p.questions)[number]) => (
    <QuestionBlock
      key={q.id}
      question={q}
      value={answers[q.id] ?? ""}
      onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
      disabled={!answerable}
      error={tried && unanswered?.id === q.id}
      tries={tries}
    />
  );
  const groupBlock = (g: OptionGroup) => {
    const block = {
      group: g,
      selected: picked[g.id] ?? [],
      onToggle: (c: string) => toggle(g, c),
      timed: Boolean(p.durationMin),
      disabled: !answerable,
      error: tried && (picked[g.id]?.length ?? 0) < g.min,
      tries,
    };
    return isNew ? <ChoiceGroup key={g.id} item={item} packId={packId} {...block} /> : <OptionGroupBlock key={g.id} {...block} />;
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <SheetTopBar name={p.name} stuck={stuck} onShare={share} barRef={barRef} />
      {/* celular: a tela inteira rola junto, com a foto; computador: só a coluna da direita */}
      <div
        ref={bodyRef}
        onScroll={onScroll}
        className="no-scrollbar relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scroll-padding-bottom:calc(env(safe-area-inset-bottom)+112px)] [scroll-padding-top:calc(var(--safe-top)+64px)] sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] sm:max-md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:grid-rows-[minmax(0,1fr)] sm:overflow-hidden"
      >
        <SheetHero product={p} artRef={artRef} pillRef={pillRef} />
        <div
          onScroll={onScroll}
          className="no-scrollbar relative z-10 flex flex-1 flex-col rounded-t-[28px] bg-card shadow-[0_-4px_18px_rgb(0_0_0/.09)] sm:min-h-0 sm:overflow-y-auto sm:rounded-none sm:shadow-none sm:[scroll-padding-bottom:112px]"
        >
          <div className="flex-1 pb-8 pt-8 sm:pt-6">
            <div className="px-4 sm:px-6">
              <ProductInfo
                product={p}
                titleId={titleId}
                titleRef={titleRef}
                timeText={timeText}
                offHours={offHours}
                gift={gift}
                tag={!giftList.length}
                inBag={inCart > 0 ? `${from ? "Fora este, você" : "Você"} já tem ${inBagText(mine)} na sacola` : null}
              >
                {orderable && p.available && <StoreNotice product={p} paused={paused} schedulable={schedulable} />}
              </ProductInfo>
            </div>

            {hasChoices && (
              <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3">
                {/* o que é obrigatório primeiro; o opcional depois, fechado */}
                {questions.first.map(questionBlock)}
                {needed.map(groupBlock)}
                {answerable &&
                  p.asks.map((a) => (
                    <AskBlock
                      key={a.key}
                      ask={a}
                      asks={p.asks.length}
                      initial={choices[a.key]}
                      error={tried && !choices[a.key]}
                      tries={tries}
                      onChange={(v) => setChoices((c) => ({ ...c, [a.key]: v }))}
                    />
                  ))}
                {answerable && p.asks.length > 0 && qty > 1 && (
                  <p className="px-4 text-[13px] leading-snug text-fg-2 sm:px-6">As {qty} unidades vão iguais. Para escolhas diferentes, adicione uma de cada vez.</p>
                )}
                {extras.map(groupBlock)}
                {measure && (
                  <div>
                    <AmountPicker measure={measure} value={amount} onChange={setAmount} disabled={!answerable} />
                    {/* a conta só abre com tudo o que é obrigatório escolhido */}
                    {(!missing || measure.weigh) && (
                      <BillBox name={p.name} measure={measure} bill={missing || !opts.chosen.some((c) => c.price > 0) ? null : billOf({ ...item, measure }, opts.chosen, amount)} />
                    )}
                  </div>
                )}
                {questions.later.length > 0 && <div className="grid grid-cols-[minmax(0,1fr)] gap-2">{questions.later.map(questionBlock)}</div>}
              </div>
            )}

            {step && giftList.length > 0 && (
              <GiftBlock step={step} items={giftList} bag={withMain} on={along.map((g) => g.id)} onToggle={(id) => setWanted((w) => (along.some((g) => g.id === id) ? w.filter((x) => x !== id) : [...w.filter((x) => x !== id), id]))} className="mx-4 mt-6 sm:mx-6" />
            )}

            <div className="mt-9 grid grid-cols-[minmax(0,1fr)] gap-7 px-4 sm:px-6">
              {answerable && p.available && <NoteField value={note} onChange={setNote} max={noteMax} placeholder={quote && stepper ? QUOTE_NOTE : notePlaceholder(store.kind, false, store.sweets, p.name)} inputRef={noteRef} />}
              <AskAboutItem product={p} />
              <ReportButton target="PRODUCT" id={p.id} label="Denunciar item" className="hit relative justify-self-start text-[14px]! font-semibold! text-coral! [&>svg]:hidden" />
            </div>
          </div>
          <SheetBar
            product={p}
            offHours={offHours}
            stepper={stepper ? { value: Math.min(qty, maxQty), max: maxQty, onChange: (v) => setQty(Math.max(1, Math.min(maxQty, v))) } : null}
            label={label}
            // o aviso do que falta usa a largura toda, para o nome caber
            value={tried && (missing || unanswered || undecided) ? null : value}
            onAdd={submit}
          />
        </div>
      </div>
    </div>
  );
}

/** O teclado abriu e a área encolheu: o campo em que a pessoa escreve continua à vista, acima da barra */
function useFieldInView(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      const field = document.activeElement;
      if (field instanceof HTMLElement && el.contains(field) && field.matches("textarea,input:not([type=radio],[type=checkbox])")) field.scrollIntoView({ block: "nearest" });
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [box]);
}
