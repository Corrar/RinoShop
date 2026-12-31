"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Trash2 } from "lucide-react";
import { DraftNotice } from "@/components/ui/draft-notice";
import { FormMessage } from "@/components/ui/misc";
import { cancelNavProgress } from "@/components/ui/nav-progress";
import { useFormDraft } from "@/components/ui/use-draft";
import { useStepBack } from "@/components/ui/use-step-back";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { shortGroups, type SentGroup } from "@/lib/addons";
import { parseBuild, suggestBuild, unitNames, type BuildItem } from "@/lib/build";
import { buildCare } from "@/lib/build-care";
import type { OptionGroup } from "@/lib/cart";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { choiceAsks } from "@/lib/choice-ask";
import type { ComboItem } from "@/lib/combo";
import { focusFirstError } from "@/lib/form-focus";
import { centsToInput, parseMoney } from "@/lib/format";
import { completeFix, fixLoses, type ItemDraft, type ItemFix, type ItemWrong } from "@/lib/item-check/types";
import { UNIT } from "@/lib/measure";
import { monthlyKit } from "@/lib/monthly";
import { hasExtraPhotos, makeMain, type PiecePhoto } from "@/lib/piece-photos";
import { startQuestions } from "@/lib/quote-questions";
import type { LessonSchool } from "@/lib/queries/lesson-school";
import type { SaleWindow } from "@/lib/sale-hours";
import { afterWindows } from "@/lib/sheet-history";
import { optionPresetsFor, questionPresets, type ServiceKind } from "@/lib/service-kinds";
import { durationRangeText, type ServiceQuestion } from "@/lib/service-questions";
import { NO_MONTH_WAYS, attends, completeBasics, matchService, packOptions, packQuestions, serviceHere, startAsks, storeExamples, undoStarter, type Basics, type MonthWays, type Profession } from "@/lib/trade-fill";
import { availableAfterStock } from "@/lib/stock-return";
import { toast } from "@/components/ui/toast";
import { cn, splitTags } from "@/lib/utils";
import type { Variant } from "@/lib/variants";
import { servesPeople, type StoreKind } from "@/lib/verticals";
import { COURSE_EMOJI, productEmoji } from "@/lib/visuals";
import type { ActionState } from "./action-state";
import { filledGroups, itemGroups, loosen, serialize, toDraft, type LibraryGroup } from "./addon-draft";
import { Description, Duration, PhotoName, ReadyOrOrder, SavedLead } from "./charge/basics";
import { buildWire, dearest, readBuild, turnBuild, whyNoBuild } from "./charge/build";
import { applyFix, askServer, checkHere, checkInput, itemKey, nameHint, readyQuestions, type FormItem } from "./charge/check";
import { CheckSheet, ModeNotice } from "./charge/check-sheet";
import { courseCharge, coursePreview, emptyCourse, readCourse, resolveCourse, wayName, wayOptions, type CourseForm, type Way } from "./charge/course";
import { CourseFields } from "./charge/course-fields";
import { fillCharge, starter as startFrom } from "./charge/fill";
import { FlavorPrices } from "./charge/flavors";
import { basePrice, changeUnit, chargeWire, emptyCharge, flavorItems, flavorName, flavorTalk, lostFinishes, noStock, previewPrice, readCharge, resolveCharge, switchMode, type ChargeForm, type Resolved } from "./charge/form";
import { Many } from "./charge/many";
import { MonthFields } from "./charge/month-fields";
import { emptyMonth, monthField, monthPreview, monthWire, monthWord, readMonth, resolveMonth, type MonthForm } from "./charge/monthly";
import { Addons, Combo, MoreOptions, Placement, Promotion, SaleHours, Serves, Stock, WeighFirst } from "./charge/more";
import { Preview, previewLine } from "./charge/preview";
import { Finishes, FixedPrice, MeasureFields, Quantities, type PartProps } from "./charge/price-fields";
import { ChargeQuestion, ChosenMode, StepHeader } from "./charge/question";
import { QuoteQuestions, QuoteReference } from "./charge/quote";
import { FilledNotice } from "./charge/starters";
import { Block, Title } from "./charge/ui";
import { ActionButton } from "./confirm-button";
import { PendingButton, useActionForm, useHiddenInputValue } from "./fields";
import { OpenedMark } from "./opened-mark";
import { axisGroups, axisLines, backRow, emptyGrid, followPrice, gridError, gridTotal, gridVariants, placeFix, pricedGone, readPiece, restoreGrid, takeLinked, type PieceGrid } from "./pieces/grid";
import { PiecePreview } from "./pieces/preview";
import { SizeGrid } from "./pieces/size-grid";
import { piecesText } from "./pieces/units";
import { ExtraPhotos } from "./extra-photos";
import { carryToGuide, chargeStory, itemStory } from "./guide/carry";
import { GuideLink } from "./guide-invite";
import type { ComboChoice } from "./product-combo";
import { SharedLeaveWindow, useSharedEdit, type SaveShared, type SharedDraft } from "./shared-edit";
import { ServiceQuestionsEditor } from "./service-questions-editor";

export type ProductFormData = {
  id?: string;
  name: string;
  description: string;
  price: number | null;
  promoPrice: number | null;
  imageUrl: string | null;
  /** roupa: as outras fotos da peça */
  photos?: PiecePhoto[];
  section: string;
  tags: string;
  available: boolean;
  stock: number | null;
  /** sob encomenda: prazo em dias (null = pronta entrega) */
  leadTimeDays: number | null;
  /** FIXED | FROM ("a partir de") | QUOTE (sob orçamento) */
  priceType?: string | null;
  /** por kg ou medida (como vem do banco) */
  measure?: unknown;
  /** curso com mensalidade (como vem do banco): `price` é o valor por mês */
  course?: unknown;
  /** serviço por mês (como vem do banco): as durações são as quantidades de `options` */
  monthly?: unknown;
  /** "Serve até N pessoas" (null = não diz) */
  serves?: number | null;
  featured: boolean;
  requiresPrescription: boolean;
  sortOrder: number;
  options: OptionGroup[];
  /** serviço: duração aproximada em minutos */
  durationMin?: number | null;
  /** serviço: em quantos dias o cliente costuma voltar (null = sem aviso) */
  returnDays?: number | null;
  /** perguntas ao cliente */
  questions?: ServiceQuestion[];
  comboItems?: ComboItem[];
  /** vem mais de um e o cliente monta cada um (como vem do banco) */
  build?: unknown;
  /** dias e horário de venda (null = sempre) */
  saleHours?: SaleWindow | null;
};

const DEFAULT_HOURS: SaleWindow = { days: [1, 2, 3, 4, 5], from: "11:00", to: "14:00" };
/** campos que ficam dentro de "Mais opções": um erro neles abre a parte */
const IN_MORE = ["description", "promoPrice", "serves", "stock", "saleHours", "section", "tags", "options", "leadTimeDays"];

const NO_ADDONS: readonly LibraryGroup[] = [];
const NO_VARIANTS: readonly Variant[] = [];
/** contorno do preço que falta; o raio é o do cartão (Block) */
const PRICE_NEXT = "rounded-[24px] ring-2 ring-ink";
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** na loja de roupa estes ficam em "Tamanhos e quantidade", não nas opções */
const AXIS_WORD = /^(tamanhos?|cor(es)?)$/i;
/** parou de digitar: só então o jeito indicado muda de lugar */
const TYPING_MS = 600;

/** O que a ficha de um toque preenche */
type Filled = Basics & { name: string; charge: ChargeForm; course: CourseForm; month: MonthForm; questions: ServiceQuestion[] };
/** O que mais volta quando nada foi mexido depois dela */
type BeforeFill = { auto: Basics | null; choice: Way | null; byHand: boolean };

/**
 * Cadastro e edição de item. Item novo começa em "Como você cobra?"; o salvo abre direto no jeito que está
 * gravado nele. As partes ficam em ./charge; as contas, em ./charge/form.
 */
export function ProductForm({
  product,
  sections,
  category,
  kind,
  trade,
  serviceKind = null,
  action,
  deleteAction,
  photoRound = false,
  live: storeLive = false,
  comboChoices = [],
  comboLost = [],
  addons = NO_ADDONS,
  saveAddon,
  classCount = 0,
  school = null,
  kept = false,
  opened,
  variants = NO_VARIANTS,
  profession = null,
  ways: storeWays = NO_MONTH_WAYS,
  storeId,
  sectionPicked = false,
}: {
  /** quem presta serviço: a profissão da loja e os serviços que ainda faltam (null = cadastro comum) */
  profession?: Profession | null;
  /** cobrar por mês nesta loja: preço fechado, curso ou os dois (monthWays) */
  ways?: MonthWays;
  /** para o Assistente abrir já com este item */
  storeId?: string;
  /** a loja escolheu a seção antes de abrir o cadastro: não troca sozinha */
  sectionPicked?: boolean;
  /** loja de roupa: quantas tem de cada tamanho e cor */
  variants?: readonly Variant[];
  /** item salvo: como ele estava quando a tela abriu (openedMark) */
  opened?: string;
  /** a loja já disse que este item está certo assim: só pergunta de novo se ele mudar */
  kept?: boolean;
  /** curso: regras das aulas, horários fixos e agenda da escola */
  school?: LessonSchool | null;
  /** curso: turmas já cadastradas (sem nenhuma, salvar leva para elas) */
  classCount?: number;
  /** grupos de adicionais da loja, para marcar no item */
  addons?: readonly LibraryGroup[];
  /** muda um deles em todos os itens (saveGroup de Produtos › Adicionais) */
  saveAddon?: SaveShared;
  /** produtos que podem entrar num combo (vazio = sem a opção) */
  comboChoices?: ComboChoice[];
  /** itens deste combo que ainda existem, mas não podem mais entrar nele (só para mostrar o nome) */
  comboLost?: { id: string; name: string }[];
  product: ProductFormData;
  /** "colocando fotos": ao salvar, abre o próximo produto sem foto */
  photoRound?: boolean;
  /** loja no ar: depois de salvar, abre o item como o cliente vê */
  live?: boolean;
  sections: string[];
  kind: StoreKind;
  /** ramo da loja em "Como você cobra?" (chargeTrade): ordem, exemplos e palavras */
  trade: ChargeTrade;
  /** ramo do serviço: escolhe as opções e perguntas prontas */
  serviceKind?: ServiceKind | null;
  /** categoria da loja: escolhe a ilustração quando o produto não tem foto */
  category: { slug: string; icon: string };
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err: serverErr } = useActionForm(action);
  const services = kind === "service";
  const pack = services ? (profession?.pack ?? null) : null;
  /** as perguntas com que o orçamento nasce */
  const firstAsks = (n: string) => (pack ? startAsks(pack, n) : startQuestions(trade, n));
  const isNew = !product.id;
  // na loja de roupa a peça nova já abre com preço fixo: "Como você cobra?" fica em "Mais opções"
  const pieces = kind === "fashion";
  const asksFirst = isNew && !pieces;
  const ref = useRef<HTMLFormElement>(null);
  // de onde o formulário parte; os outros grupos de opções seguem no editor deles
  const originCourse = isNew ? emptyCourse() : readCourse(product);
  const savedMonth = isNew || originCourse.on ? null : readMonth(product);
  const originMonth = savedMonth?.form ?? emptyMonth();
  // o valor por mês não vira o preço dos outros jeitos
  // o item em que o cliente monta cada um não conta por tamanho: segue no cadastro comum
  const fashion = pieces && !originCourse.on && !parseBuild(product.build);
  const origin = savedMonth ? { form: emptyCharge(trade, "fixed"), rest: savedMonth.rest, grid: emptyGrid() } : isNew || originCourse.on ? { form: emptyCharge(trade, "fixed"), rest: product.options, grid: emptyGrid() } : fashion ? readPiece(product, variants, trade) : { ...readCharge(product, trade), grid: emptyGrid() };
  const [charge, setCharge] = useState(origin.form);
  // roupa: tamanhos, cores e quantidades. `wasThere`: as de quando a tela abriu (um pedido pode baixar enquanto isso)
  const [grid, setGrid] = useState(origin.grid);
  const [wasThere, setWasThere] = useState(variants);
  const lines = axisLines(grid, charge);
  const [course, setCourse] = useState(originCourse);
  const [month, setMonth] = useState(originMonth);
  // o que já é curso ou por mês continua podendo ser, mesmo que a loja tenha mudado de ramo
  const ways: MonthWays = { course: storeWays.course || originCourse.on, monthly: storeWays.monthly || originMonth.on };
  // item novo: já respondeu "Como você cobra?"
  const [picked, setPicked] = useState(!asksFirst);
  const [swap, setSwap] = useState(false);
  const [choice, setChoice] = useState<Way | null>(asksFirst ? (pack?.careful.quoteOnly ? "quote" : null) : originCourse.on ? "course" : originMonth.on ? "monthly" : origin.form.mode);
  const [suggested, setSuggested] = useState<Way | null>(null);
  const [help, setHelp] = useState<number | null>(null);
  const mode = charge.mode;
  const isCourse = course.on;
  const isMonth = !isCourse && month.on;
  const way: Way = isCourse ? "course" : isMonth ? "monthly" : mode;
  // depois da primeira tentativa de salvar, os erros acompanham o que a loja digita
  const [tried, setTried] = useState(false);

  const [name, setName] = useState(product.name);
  // nome e descrição depois que a loja parou de digitar: os avisos e o jeito indicado seguem estes
  const [still, setStill] = useState({ name: product.name, description: product.description });
  // tocou em um jeito: o nome não troca mais a escolha dela
  const [byHand, setByHand] = useState(!asksFirst);
  const [promo, setPromo] = useState(centsToInput(product.promoPrice));
  const [tags, setTags] = useState(splitTags(product.tags));
  const [description, setDescription] = useState(product.description);
  const [section, setSection] = useState(product.section);
  const [available, setAvailable] = useState(product.available);
  const [featured, setFeatured] = useState(product.featured && !product.requiresPrescription);
  const [rx, setRx] = useState(product.requiresPrescription);
  // sob encomenda: sem estoque; o prazo conta a partir do aceite do pedido
  const [lead, setLead] = useState<number | null>(product.leadTimeDays);
  // combo: produtos que vêm juntos; horário: produto que só vende em alguns dias ou horas
  const [comboOn, setComboOn] = useState((product.comboItems?.length ?? 0) > 0);
  const [combo, setCombo] = useState<ComboItem[]>(product.comboItems ?? []);
  // vem mais de um: o cliente monta cada um. `alone` = a loja tocou em "Agora não"
  const [build, setBuild] = useState(() => readBuild(product.build));
  const [alone, setAlone] = useState(false);
  const [hoursOn, setHoursOn] = useState(Boolean(product.saleHours));
  const [saleHours, setSaleHours] = useState<SaleWindow>(product.saleHours ?? DEFAULT_HOURS);
  const [serves, setServes] = useState(product.serves ? String(product.serves) : "");
  const [duration, setDuration] = useState<number | null>(product.durationMin ?? null);
  const [returns, setReturns] = useState<number | null>(product.returnDays ?? null);
  // o que o app preenche sozinho pela profissão. `auto`: o que ele pôs por último; diferente disso, a loja mexeu
  const plainStart: Basics = { section: product.section, duration: product.durationMin ?? null, returns: product.returnDays ?? null, description: product.description };
  const [auto, setAuto] = useState<Basics | null>(null);
  const [noFill, setNoFill] = useState(false);
  // a ficha tocada: o que ela pôs e como a tela estava antes dela
  const [starter, setStarter] = useState<{ put: Filled; was: Filled & BeforeFill } | null>(null);
  /** a tela abre no preço, que é o que falta */
  const toPrice = useRef(false);
  // estoque digitado e o do servidor naquela hora (null = não mexeu: segue o do servidor, que muda quando entra pedido)
  const serverStock = product.stock == null ? "" : String(product.stock);
  const [typedStock, setTypedStock] = useState<{ typed: string; from: string } | null>(null);
  const typedText = typedStock?.typed ?? serverStock;
  const unitsOf = (g: PieceGrid, f = charge) => (gridVariants(g, axisLines(g, f)) ? String(gridTotal(g, axisLines(g, f))) : typedText);
  const stockText = unitsOf(grid);
  // "À venda" de quando a tela abriu: sem mexer nele, o servidor mantém o de agora
  const [openedAvailable] = useState(product.available);
  // sob orçamento não há o que contar; o estoque que já estava gravado nele continua à vista
  const hidesStock = (m: ChargeMode) => noStock(m) || (m === "quote" && !(origin.form.mode === "quote" && serverStock));
  // esgotado que ganhou estoque volta à venda: a loja vê a chave ligar e pode desligar
  const sellAgain = (next: { typed?: string; lead?: number | null; mode?: ChargeMode }) => {
    const before = { typed: hidesStock(mode) ? "" : stockText, lead };
    const after = { typed: hidesStock(next.mode ?? mode) ? "" : (next.typed ?? stockText), lead: next.lead === undefined ? lead : next.lead };
    setAvailable((a) => availableAfterStock(product, before, after, a));
  };
  const changeGrid = (fn: (g: PieceGrid) => PieceGrid) => {
    sellAgain({ typed: unitsOf(fn(grid)) });
    setGrid(fn);
    setTouched(true);
  };
  const pickStock = (v: string) => {
    sellAgain({ typed: v });
    setTypedStock(v === serverStock ? null : { typed: v, from: serverStock });
  };
  const pickLead = (v: number | null) => {
    sellAgain({ lead: v });
    setLead(v);
  };
  // os editores só leem o valor inicial: o rascunho troca a chave deles (seed) para abrirem com o que voltou
  const startOptions = itemGroups(origin.rest);
  const [options, setOptions] = useState<SentGroup[]>(startOptions);
  const [optionsSeed, setOptionsSeed] = useState({ n: 0, value: startOptions });
  // grupos da loja que o item tinha quando a tela abriu: um ligado depois, em outro aparelho, não é desfeito ao salvar
  const [openedLinks] = useState(() => origin.rest.flatMap((g) => (g.lib ? [g.lib] : [])));
  // grupo da loja mudado aqui e ainda não salvo: o "Salvar" do item pergunta o que fazer com ele
  const edit = useSharedEdit(addons, product.id, saveAddon);
  const [leaving, setLeaving] = useState(false);
  const [questions, setQuestions] = useState<ServiceQuestion[]>(product.questions ?? []);
  const [questionsSeed, setQuestionsSeed] = useState(0);
  const [imageSeed, setImageSeed] = useState(product.imageUrl ?? "");
  const image = useHiddenInputValue(ref, "imageUrl", imageSeed);
  // roupa e serviço: as outras fotos. `photosWere`: as de quando a tela abriu (outro aparelho pode mudar enquanto isso)
  const [photosWere] = useState(product.photos ?? []);
  const [photos, setPhotos] = useState(photosWere);
  const changePhotos = (fn: (list: PiecePhoto[]) => PiecePhoto[]) => {
    setPhotos(fn);
    setTouched(true);
  };

  // rascunho: ligação, câmera ou aba fechada pelo celular no meio do cadastro não perde nada
  const draft = useFormDraft(
    `produto:${product.id ?? "novo"}`,
    { picked, charge, course, month, name, promo, tags, description, section, available, featured, rx, image, photos, lead, comboOn, combo, build, alone, hoursOn, saleHours, serves, duration, returns, options, shared: edit.changed ? edit.shared : null, questions, stock: typedStock, grid: { now: grid, from: wasThere } },
    {
      picked: !asksFirst,
      charge: origin.form,
      course: originCourse,
      month: originMonth,
      name: product.name,
      promo: centsToInput(product.promoPrice),
      tags: splitTags(product.tags),
      description: product.description,
      section: product.section,
      available: product.available,
      featured: product.featured && !product.requiresPrescription,
      rx: product.requiresPrescription,
      image: product.imageUrl ?? "",
      photos: product.photos ?? [],
      lead: product.leadTimeDays,
      comboOn: (product.comboItems?.length ?? 0) > 0,
      combo: product.comboItems ?? [],
      build: readBuild(product.build),
      alone: false,
      hoursOn: Boolean(product.saleHours),
      saleHours: product.saleHours ?? DEFAULT_HOURS,
      serves: product.serves ? String(product.serves) : "",
      duration: product.durationMin ?? null,
      returns: product.returnDays ?? null,
      options: startOptions,
      shared: null as SharedDraft | null,
      questions: product.questions ?? [],
      stock: null as { typed: string; from: string } | null,
      grid: { now: origin.grid, from: variants },
    },
    {
      picked: (v) => {
        setPicked(v || !asksFirst);
        setSwap(false);
        setHelp(null);
      },
      charge: (v) => {
        setCharge(v);
        setChoice(v.mode);
      },
      // vem depois do charge: a escolha marcada é a do curso, se era curso
      course: (v) => {
        setCourse(v);
        setChoice((c) => (v.on ? "course" : c === "course" ? null : c));
      },
      month: (v) => {
        setMonth(v);
        setChoice((c) => (v.on ? "monthly" : c === "monthly" ? null : c));
      },
      name: setName,
      promo: setPromo,
      tags: setTags,
      description: setDescription,
      section: setSection,
      available: setAvailable,
      featured: setFeatured,
      rx: setRx,
      image: setImageSeed,
      photos: setPhotos,
      lead: setLead,
      comboOn: setComboOn,
      combo: setCombo,
      build: setBuild,
      alone: setAlone,
      hoursOn: setHoursOn,
      saleHours: setSaleHours,
      serves: setServes,
      duration: setDuration,
      returns: setReturns,
      options: (v) => {
        setOptions(v);
        setOptionsSeed((s) => ({ n: s.n + 1, value: v }));
      },
      shared: edit.setShared,
      questions: (v) => {
        setQuestions(v);
        setQuestionsSeed((n) => n + 1);
      },
      // entrou pedido depois do rascunho: o estoque de agora vale mais que o número digitado antes
      stock: (v) => setTypedStock(v?.from === serverStock ? v : null),
      grid: (v) => {
        setGrid(restoreGrid(v.now, v.from, variants));
        setWasThere(variants);
      },
    },
    state,
  );

  // conferente: olhando no servidor, a folha "Antes de salvar" e o que já foi respondido (pelo conteúdo do item)
  const [checking, setChecking] = useState(false);
  const [wrong, setWrong] = useState<{ draft: ItemDraft; verdict: ItemWrong } | null>(null);
  const [seen, setSeen] = useState<{ key: string; keep: boolean } | null>(null);
  // salvar de novo, já sem conferir, depois que a tela tem os campos arrumados
  const [again, setAgain] = useState(0);
  const pass = useRef(false);
  /** o que o servidor achou por último */
  const found = useRef<{ key: string; draft: ItemDraft; verdict: ItemWrong } | null>(null);

  // mexeu em algo (inclusive a foto, que avisa por "input") e ainda não salvou: pergunta antes de sair
  const [touched, setTouched] = useState(false);
  const [more, setMore] = useState(false);
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setTouched(false);
    if (state?.errors && IN_MORE.some((k) => state.errors![k]?.length)) setMore(true);
  }
  useUnsavedGuard(touched && !pending);
  /** "Explicar o meu caso": o nome escrito na primeira tela ainda não conta como mudança, então a pergunta é aqui */
  const leaveToGuide = (e: MouseEvent<HTMLAnchorElement>) => {
    if (touched || e.metaKey || e.ctrlKey || !name.trim() || window.confirm("Este item ainda não foi salvo. Quer sair e abrir o Assistente?")) {
      if (storeId) carryToGuide(storeId, itemStory({ name, description, minutes: services ? duration : null, returns: services ? returns : null, ...chargeStory(isMonth ? null : mode, charge) }));
      return;
    }
    e.preventDefault();
    cancelNavProgress();
  };

  /* ---- preencher pela profissão ---- */

  const basics: Basics = { section, duration, returns, description };
  const putBasics = (b: Basics) => {
    setSection(b.section);
    setDuration(b.duration);
    setReturns(b.returns);
    setDescription(b.description);
  };
  const place = { sections, last: product.section, picked: sectionPicked };
  /** Completa pelo nome digitado, só no que a loja ainda não mexeu */
  const fillByName = () => {
    if (!pack || !isNew || noFill) return;
    const s = matchService(pack, name);
    // a ficha com outro nome continua sendo aquele serviço
    if (!s && starter) return;
    const next = completeBasics(s && serviceHere(s, name, place), basics, auto ?? plainStart, plainStart);
    putBasics(next.now);
    setAuto(s ? next.auto : null);
  };
  const filled = Boolean(starter) || (auto != null && (["section", "duration", "returns"] as const).some((k) => auto[k] !== plainStart[k] && basics[k] === auto[k]));
  // só as perguntas prontas do orçamento, que o app pôs e a loja não mexeu: saem junto com ele
  const justReady = !product.questions?.length && questions.length > 0 && [still.name, name].some((n) => sameJson(questions, firstAsks(n)));
  const putFilled = (v: Filled & BeforeFill) => {
    setName(v.name);
    putBasics(v);
    setStill({ name: v.name, description: v.description });
    setAuto(v.auto);
    setCharge(v.charge);
    setCourse(v.course);
    setMonth(v.month);
    setQuestions(v.questions);
    setQuestionsSeed((n) => n + 1);
    setChoice(v.choice);
    setByHand(v.byHand);
  };
  const filledNow: Filled = { ...basics, name, charge, course, month, questions };
  /** A tela sem a ficha: o que a loja mexeu depois dela fica. Mudou o preço ou o jeito: as perguntas ficam junto */
  const withoutStarter = (s: NonNullable<typeof starter>) => {
    const sameCharge = sameJson(charge, s.put.charge);
    return undoStarter<Filled>(s.was, { ...s.put, ...auto, questions: sameCharge ? (justReady ? questions : s.put.questions) : [] }, filledNow);
  };
  const undoFill = () => {
    if (starter) {
      const { back, kept } = withoutStarter(starter);
      setStarter(null);
      setTried(false);
      if (!kept) {
        putFilled(starter.was);
        return setPicked(false);
      }
      putFilled({ ...back, auto: null, choice: back.course.on ? "course" : back.month.on ? "monthly" : back.charge.mode, byHand: true });
    } else {
      if (auto) putBasics(completeBasics(null, basics, auto, plainStart).now);
      setAuto(null);
    }
    setNoFill(true);
  };
  /** Um toque: o formulário inteiro, menos o preço */
  function takeStarter(wanted: string) {
    const s = profession?.missing.find((x) => x.name === wanted);
    if (!pack || !s) return;
    toPrice.current = true;
    if (starter?.put.name === wanted) return shown();
    const { charge: way, ...rest } = startFrom(pack, serviceHere(s, s.name, place), trade);
    const put: Filled = { ...rest, charge: way, course: { ...course, on: false }, month: { ...month, on: false } };
    // de uma ficha para outra: Desfazer volta para antes das duas, a não ser que a loja tenha mexido no meio
    const was = starter && !withoutStarter(starter).kept ? starter.was : { ...filledNow, auto, choice, byHand };
    putFilled({ ...put, auto: { section: put.section, duration: put.duration, returns: put.returns, description: put.description }, choice: way.mode, byHand: true });
    setNoFill(false);
    setStarter({ put, was });
    shown();
  }

  /** Parou de digitar (ou saiu do campo): indica o jeito pelo nome e troca as perguntas prontas do orçamento */
  const settle = () => {
    if (still.name === name && still.description === description) return;
    setStill({ name, description });
    if (still.name === name) return;
    // só o que ainda não foi escolhido à mão
    if (!byHand) setChoice(nameHint(name, trade, null, pack, duration).hint?.mode ?? null);
    fillByName();
    const list = way === "quote" && !product.questions?.length ? readyQuestions(questions, trade, still.name, name, firstAsks) : null;
    if (list) {
      setQuestions(list);
      setQuestionsSeed((n) => n + 1);
    }
  };
  const settled = useRef(settle);
  useEffect(() => {
    settled.current = settle;
  });
  useEffect(() => {
    const t = window.setTimeout(() => settled.current(), TYPING_MS);
    return () => window.clearTimeout(t);
  }, [name, description]);

  /* ---- "Como você cobra?" e a volta ---- */

  const asking = !picked || swap;
  const step = (asking ? (picked ? 1 : 0) : 0) + (asksFirst && picked ? 1 : 0) + (asking && help != null ? help + 1 : 0);
  const goBack = () => {
    if (asking && help != null) return setHelp(help > 0 ? help - 1 : null);
    if (swap) {
      setSwap(false);
      setChoice(way);
    } else if (asksFirst && picked) {
      setChoice(way);
      setPicked(false);
    }
    setSuggested(null);
  };
  // o Voltar do celular faz o mesmo que a seta do topo
  useStepBack({ step, busy: pending || checking, onBack: goBack });

  // cada tela começa pelo topo, com o foco no título dela (o botão tocado sumiu)
  const seenScreen = useRef("");
  useEffect(() => {
    const screen = `${asking}:${help}`;
    if (seenScreen.current && seenScreen.current !== screen) {
      const price = toPrice.current ? [...(ref.current?.querySelectorAll<HTMLElement>('#price, [name^="charge:preco:"]') ?? [])].find((el) => el.getClientRects().length) : null;
      if (price) {
        price.focus({ preventScroll: true });
        price.scrollIntoView({ block: "center" });
      } else {
        [...document.querySelectorAll<HTMLElement>("[data-step]")].find((el) => el.getClientRects().length)?.focus({ preventScroll: true });
        window.scrollTo({ top: 0 });
      }
    }
    toPrice.current = false;
    seenScreen.current = screen;
  }, [asking, help]);

  function pickWay(next: Way) {
    if (next !== way && picked) setTouched(true);
    if (next === "course") {
      setCourse((c) => ({ ...c, on: true }));
      return shown();
    }
    setMonth((m) => ({ ...m, on: next === "monthly" }));
    if (isCourse) {
      setCourse((c) => ({ ...c, on: false }));
      // o editor de opções saiu da tela no curso: volta com o que já tinha
      setOptionsSeed((s) => ({ n: s.n + 1, value: options }));
    }
    if (next === "monthly") {
      // as perguntas prontas do orçamento não valem aqui
      if (mode === "quote" && justReady) {
        setQuestions([]);
        setQuestionsSeed((n) => n + 1);
      }
      if (!name.trim()) setName(monthlyKit(pack?.id)?.name ?? "");
      return shown();
    }
    if (next !== mode) {
      sellAgain({ mode: next });
      setCharge((f) => switchMode(f, next));
    }
    // "Pintura" já abre em m²; preço ou medida de antes ficam como a loja deixou
    const unit = nameHint(name, trade, next, pack, duration).hint?.unit;
    if (next === "measure" && isNew && unit) setCharge((f) => (f.measure.price.trim() || f.measure.on ? f : { ...f, measure: changeUnit(f.measure, unit) }));
    // "Pacote de treinos" já abre com 8, 12 e 20 treinos; o que a loja escreveu fica
    const known = pack && isNew && next === "qty" ? matchService(pack, name) : null;
    if (known?.packs) setCharge((f) => (sameJson(f.qty, emptyCharge(trade, "qty").qty) ? { ...f, qty: fillCharge(known, trade).qty } : f));
    // sob orçamento já nasce com as perguntas básicas; saindo dele sem mexer, elas saem junto
    const list = next === "quote" ? (questions.length || (!isNew && next === way) ? questions : firstAsks(name)) : justReady ? [] : questions;
    if (list !== questions) {
      setQuestions(list);
      setQuestionsSeed((n) => n + 1);
    }
    setStill({ name, description });
    shown();
  }

  /** respondeu: mostra o formulário */
  function shown() {
    setTried(false);
    setPicked(true);
    setSwap(false);
    setSuggested(null);
  }

  /* ---- contas da tela ---- */

  const flavors = isCourse || isMonth ? [] : flavorItems(charge);
  const title = flavorName(charge, trade);
  const wire = isCourse ? courseCharge(course, trade) : isMonth ? monthWire(month, trade) : chargeWire(charge, trade);
  const axes = fashion ? axisGroups(grid, charge) : [];
  const rest = isCourse ? [] : [...axes, ...filledGroups(options, origin.rest, addons)];
  const lessons = isCourse ? resolveCourse(course) : null;
  const resolved: Resolved = lessons && !lessons.ok ? lessons : isMonth ? resolveMonth(month, rest) : resolveCharge(wire, rest);
  const wrongName = name.trim().length < 2 ? "Coloque o nome do item." : undefined;
  // curso, por mês, combo e remédio com receita têm regras próprias; na rodada de fotos a loja só troca a foto
  const checks = !isCourse && !isMonth && !comboOn && !rx && !photoRound;
  const flavorGroup: OptionGroup[] = flavors.length ? [{ id: "cb", name: title, role: "flavor", ...(fashion && charge.flavorAxis ? { axis: charge.flavorAxis } : {}), min: 1, max: 1, choices: flavors.map((f) => ({ id: f.id, name: f.name, price: 0 })) }] : [];
  // vem mais de um: com o que está na tela agora, vale a mesma regra da venda (lib/build.ts)
  const many = {
    name,
    description,
    options: [...flavorGroup, ...(way === "qty" || isMonth ? [{ role: "pack" }] : []), ...rest],
    measure: way === "measure" ? {} : null,
    priceType: way === "quote" ? "QUOTE" : "FIXED",
    comboItems: comboOn ? [{}] : [],
    course: isCourse ? {} : null,
    requiresPrescription: rx,
  } satisfies BuildItem;
  const noBuild = whyNoBuild(many, kind);
  const built = noBuild ? null : buildWire(build);
  const now: FormItem = { name, description, wire, rest, build: built, single: alone && !built, questions: (way === "quote" || services) && !isCourse ? questions.filter((q) => q.label.trim()) : [], ...(pack ? { minutes: duration, promo: Boolean(promo.trim()) && way !== "quote" && way !== "qty" && !isMonth } : {}) };
  const nowKey = itemKey(now);
  const [openedKey] = useState(nowKey);
  const keeps = seen?.key === nowKey ? seen.keep : kept && nowKey === openedKey;
  const guess = build.on || alone || keeps ? null : suggestBuild({ ...many, name: still.name, description: still.description }, kind);
  // disse "Agora não" e era a única dúvida do conferente: ele não pergunta de novo depois de salvar
  const singleOk = now.single && checkHere(now, trade, profession)?.verdict.ok && checkHere({ ...now, single: false }, trade, profession)?.verdict.ok === false;
  // sob orçamento em algo que tem preço certo: avisa ali mesmo, sem esperar o salvar
  // e o combo vendido por quantidade ("2 açaís"), em que o cliente escolheria uma vez só para todos
  const soon = (way === "quote" || way === "qty") && checks && !keeps && !asking ? checkHere({ ...now, name: still.name, description: still.description }, trade, profession) : null;
  const soonWrong = soon && !soon.verdict.ok && soon.verdict.fix.mode !== "quote" && (way === "quote" || soon.verdict.fix.build) ? soon.verdict : null;
  const hinted = nameHint(still.name, trade, choice === "monthly" ? null : choice, pack, duration);
  /** veio de uma ficha e só falta o preço: ele fica em destaque */
  const needsPrice = Boolean(starter) && way !== "quote" && way !== "course" && !resolved.ok;
  const wrongSizes = fashion ? gridError(lines) : null;
  const err = (k: string) => (tried ? ((k === "name" ? wrongName : k === "sizes" ? (wrongSizes ?? undefined) : undefined) ?? (resolved.ok ? undefined : resolved.errors[k])) : undefined) ?? serverErr(k)?.[0];
  // peça: o que está no padrão fica em "Mais opções"; à vista, só o que a loja mudou. O prazo e as opções não mudam de lugar com a tela aberta
  const [wasPlain] = useState({ lead: product.leadTimeDays == null, addons: !startOptions.length });
  const away = { mode: fashion && way === "fixed", prices: fashion && (way === "fixed" || way === "from") && !charge.fixed.on, lead: fashion && way !== "quote" && wasPlain.lead, addons: fashion && wasPlain.addons };
  // "O preço muda pelo tamanho?": os tamanhos vão para a lista de preços e voltam dela, com as quantidades
  const changePrice: PartProps["change"] = (fn) => {
    if (!fashion) return setCharge(fn);
    const gone = pricedGone(charge, fn(charge), grid);
    if (gone) toast.success(`Você tirou ${gone.row.name}, que tinha ${piecesText(gone.units)}.`, { label: "Desfazer", run: () => setCharge((f) => backRow(f, gone)) });
    setCharge((f) => followPrice(f, fn(f), grid).form);
    setGrid(followPrice(charge, fn(charge), grid).grid);
    // os preços por tamanho sobem para o lugar do preço, e a tela vai junto
    if (fn(charge).fixed.on !== charge.fixed.on) window.setTimeout(() => document.getElementById("precos")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  };
  const part: PartProps = { form: charge, change: changePrice, trade, err, wire: JSON.stringify(wire) };

  const serviceTrade: ServiceKind = serviceKind ?? "other";
  const ex = storeExamples({ kind, categorySlug: category.slug, serviceKind: serviceTrade }, pack);
  // o que o app vai perguntar ao cliente porque ainda não há opção cadastrada
  const asks = isCourse ? [] : choiceAsks({ name, description, options: [...flavorGroup, ...rest], requiresPrescription: rx }, kind).filter((a) => !fashion || !AXIS_WORD.test(a.key));
  const pharmacy = category.slug === "farmacias" || product.requiresPrescription;

  const canPromo = way !== "course" && way !== "monthly" && way !== "qty" && way !== "quote";
  // o conselho não deixa: o campo só aparece se já houver uma promoção, para ela sair
  const promoOff = canPromo && Boolean(pack?.careful.noPromo) && (still.name.trim().length < 3 || attends(pack!, still.name, { minutes: duration, unit: way === "measure" ? charge.measure.unit : null })) && product.promoPrice == null && !promo.trim();
  const base = basePrice(charge);
  const promoCents = canPromo && !rx && promo ? parseMoney(promo) || 0 : 0;
  const hasPromo = promoCents > 0 && promoCents < base;
  const emoji = isCourse ? COURSE_EMOJI : productEmoji({ name, section, tags: tags.join(",") }, category, services ? serviceTrade : null);
  // por hora o tempo é o que o cliente pede
  const byHour = services && way === "measure" && charge.measure.unit === "hora";
  // orçamento: só vale o prazo que já estava gravado nele (o do último item, ou de outro jeito, não vai escondido)
  const leadNow = way === "quote" && (isNew || origin.form.mode !== "quote") ? null : lead;
  const showStock = !isCourse && !isMonth && !services && !leadNow && !hidesStock(mode);
  // por medida, "1 kg serve" já responde; por quantidade, depende de quantas o cliente leva
  const showServes = !isCourse && !isMonth && !noStock(mode) && mode !== "quote" && (servesPeople(category.slug) || Boolean(product.serves));
  // encomenda e orçamento não contam unidade: ficam só os nomes dos tamanhos
  const counts = fashion && (mode === "fixed" || mode === "from") && !leadNow;
  const sized = counts && gridVariants(grid, lines) !== null;
  const linkedSizes = fashion && !lines.sizes.length ? takeLinked(grid, options, addons, charge) : null;
  const showCombo = !isCourse && !isMonth && !services && (comboOn || (mode === "fixed" && comboChoices.length > 0));
  const manyFlavors = flavors.length ? flavorTalk(title).many : null;
  // no orçamento e no curso a descrição é o que mais conta: fica junto do nome
  const descriptionFirst = isCourse || way === "quote";
  const summary = [
    isCourse && "Etiquetas, destaque",
    !descriptionFirst && "Descrição",
    canPromo && !promoOff && "promoção",
    away.lead && "encomenda",
    away.addons && "adicionais",
    showServes && "quantas pessoas serve",
    services && !descriptionFirst && "perguntas",
    showStock && !fashion && "estoque",
    showCombo && "combo",
    !isCourse && !services && !leadNow && "horários",
    !section.trim() && "seção",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase())
    .concat(section.trim() && ` · Seção: ${section.trim()}`);
  const lost = isCourse || isMonth ? [] : lostFinishes(charge);
  const openOptions = () => {
    if (away.addons) setMore(true);
    // espera "Mais opções" abrir
    window.setTimeout(() => document.getElementById("opcoes")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  };
  // erro que não é de um campo: na barra de salvar, que está sempre à vista
  const general = err("charge") ?? err("course");
  const save = storeLive && !photoRound && !pieces;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    setTried(true);
    if (wrongName || wrongSizes || !resolved.ok) {
      e.preventDefault();
      const bad = { ...(wrongName ? { name: wrongName } : {}), ...(wrongSizes ? { sizes: wrongSizes } : {}), ...(resolved.ok ? {} : resolved.errors) };
      if (IN_MORE.some((k) => k in bad)) setMore(true);
      const form = e.currentTarget;
      // espera o erro aparecer (e "Mais opções" abrir) para medir o lugar certo
      window.setTimeout(() => {
        if (focusFirstError(form, Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, [v]])))) return;
        // campo fora da tela (grupo de sabores fechado): leva até a mensagem dele
        [...form.querySelectorAll<HTMLElement>("[role=alert]")].find((el) => el.getClientRects().length)?.scrollIntoView({ block: "center" });
      }, 60);
      return;
    }
    // mudou um grupo da loja e não salvou: pergunta onde vale, e o salvamento do item segue daí
    if (edit.changed) {
      e.preventDefault();
      return setLeaving(true);
    }
    // a folha já foi respondida, ou a conferência passou do prazo: salva
    const passed = pass.current;
    pass.current = false;
    if (checking || (checks && !passed && !keeps && seen?.key !== nowKey && review())) return e.preventDefault();
    draft.clear();
    onSubmit(e);
  }

  /** Salvar sem passar pela conferência, depois que a tela tiver os valores de agora */
  const saveNow = () => {
    pass.current = true;
    setAgain((n) => n + 1);
  };

  /** true = segurou o salvar: abriu a folha ou foi perguntar ao servidor */
  function review(): boolean {
    const here = checkHere(now, trade, profession);
    if (!here) return false;
    if (!here.verdict.ok) {
      setWrong({ draft: here.draft, verdict: here.verdict });
      return true;
    }
    if (!here.doubtful) return false;
    // fechou a folha e tocou em Salvar de novo, sem mudar nada: a resposta é a mesma
    if (found.current?.key === nowKey) {
      setWrong(found.current);
      return true;
    }
    const key = nowKey;
    setChecking(true);
    void askServer(checkInput(now, product.id)).then((r) => {
      setChecking(false);
      // "Agora não" já respondeu se o cliente monta cada um
      if (r && r !== "ok" && !(now.single && r.fix.build) && liveKey.current === key) {
        found.current = { key, draft: here.draft, verdict: r };
        return setWrong(found.current);
      }
      // tentar salvar de novo sem mudar nada não confere outra vez
      setSeen({ key, keep: false });
      saveNow();
    });
    return true;
  }

  /** O conserto nos campos da tela. Devolve se já dá para salvar */
  function arrange(fix: ItemFix, newLead?: number | null): boolean {
    const next = applyFix({ form: charge, rest, options, questions: now.questions, build: built, asks: pack ? firstAsks(name) : undefined }, fix, trade, name);
    // o que não vale no jeito novo fica guardado, só que desligado
    setBuild((b) => (next.build ? { on: true, ...next.build } : { ...b, on: false }));
    if (next.form.mode !== mode) sellAgain({ mode: next.form.mode, lead: newLead });
    const moved = fashion ? placeFix(grid, next) : { form: next.form, grid, options: next.options };
    setCharge(moved.form);
    setGrid(moved.grid);
    setChoice(next.form.mode);
    setOptions(moved.options);
    setOptionsSeed((s) => ({ n: s.n + 1, value: moved.options }));
    setQuestions(justReady && mode === "quote" && next.form.mode !== "quote" ? [] : next.questions);
    setQuestionsSeed((n) => n + 1);
    if (newLead !== undefined) setLead(newLead);
    if (fix.durationMin) setDuration(fix.durationMin);
    if (fix.noPromo) setPromo("");
    setTouched(true);
    return next.ready;
  }

  /** Leva até a parte que o conserto abriu, quando ela já estiver na tela */
  const showAt = (id: string) => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "center" }), 60);

  /** "Usar Preço fixo" no aviso do orçamento: o que a loja já escreveu vai junto, e ela completa na tela */
  function takeIndicated(v: ItemWrong, to?: string) {
    const done = completeFix(v.fix, v.asks.filter((a) => a.value != null));
    arrange(done.ok ? done.fix : v.fix, lead);
    if (to) showAt(to);
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // a conferência que volta tarde não vale para o que a loja escreveu depois
  const liveKey = useRef(nowKey);
  useEffect(() => {
    liveKey.current = nowKey;
  });
  useEffect(() => {
    if (again) afterWindows(() => ref.current?.requestSubmit());
  }, [again]);

  // resolvida a mudança do grupo da loja, o item salva sozinho (depois que a tela já tem as opções novas)
  const goOn = useRef(false);
  useEffect(() => {
    if (!goOn.current || edit.shared) return;
    goOn.current = false;
    afterWindows(() => ref.current?.requestSubmit());
  }, [edit.shared]);
  const leave = (how: "all" | "here" | "drop") => {
    const s = edit.shared;
    if (!s) return;
    if (how === "all") {
      return edit.save((ok) => {
        goOn.current = ok;
        setLeaving(false);
        // recusou: o motivo está no próprio grupo
        if (!ok) openOptions();
      });
    }
    if (how === "here") {
      const next = serialize(loosen(toDraft(options, origin.rest), s.group));
      setOptions(next);
      setOptionsSeed((o) => ({ n: o.n + 1, value: next }));
    }
    goOn.current = true;
    setLeaving(false);
    edit.setShared(null);
  };

  const chosenMode = (
    <ChosenMode
      mode={way}
      name={wayName(way, trade)}
      plain={pieces}
      onSwap={() => {
        setChoice(way);
        setSwap(true);
      }}
    />
  );
  const readyOrOrder = (
    <ReadyOrOrder
      lead={lead}
      onLead={pickLead}
      err={err}
      note={!product.available && product.stock === 0 && available ? "Ao salvar, o produto volta à venda. Se não quiser, desmarque “À venda” em “Mais opções”." : null}
    />
  );
  const addonsBlock = (
    <Addons
      seed={optionsSeed.n}
      services={services}
      example={fashion ? "Embrulho para presente, ajuste de barra." : ex.options}
      err={err}
      initial={optionsSeed.value}
      saved={origin.rest}
      library={addons}
      productId={product.id}
      onChange={(v) => {
        setOptions(v);
        setTouched(true);
      }}
      edit={saveAddon && edit}
      suggestions={asks.filter((a) => a.choices.length > 0).map((a) => ({ label: a.key, min: 1, max: a.max, choices: a.choices }))}
      presets={(pack ? packOptions(pack, isMonth ? "qty" : mode) : services ? optionPresetsFor(serviceTrade, isMonth ? "qty" : mode) : ex.presets).filter((p) => !(fashion && AXIS_WORD.test(p.label)) && (!flavors.length || p.label.toLowerCase() !== title.toLowerCase()))}
      withMinutes={services && duration != null}
      priced={flavors.length ? title : undefined}
    />
  );

  return (
    <>
      {asking && (
        <ChargeQuestion
          trade={trade}
          value={choice}
          ways={ways}
          pack={pack?.id}
          suggested={suggested}
          item={picked ? undefined : { name, onName: setName, onDone: settle, example: ex.name }}
          starters={picked || !pack || !profession ? undefined : { names: profession.missing.map((s) => s.name), on: starter?.put.name ?? null, onTake: takeStarter }}
          hint={hinted.hint}
          warn={hinted.warn && !keeps}
          help={help}
          as={isNew ? "h1" : "h2"}
          onPick={(m) => {
            setByHand(true);
            setChoice(m);
          }}
          onHelp={() => setHelp(0)}
          onAnswer={(go) => {
            if (go === "next") return setHelp((h) => (h ?? 0) + 1);
            setByHand(true);
            setChoice(go);
            setSuggested(go);
            setHelp(null);
          }}
          onBack={step > 0 ? goBack : undefined}
          onContinue={() => choice && pickWay(choice)}
          onGuide={isNew ? leaveToGuide : undefined}
        />
      )}
      {/* na pergunta o formulário continua montado: trocar de jeito não perde nome, foto nem descrição */}
      <form
        ref={ref}
        noValidate
        hidden={asking}
        onInput={(e) => {
          // conta só mudança de verdade: não a foto escolhida e cancelada (input file), nem o zoom do
          // recorte (vem do portal da janela, fora do formulário); a foto enviada marca o hidden data-touch
          const t = e.target;
          if (!(t instanceof Node) || !e.currentTarget.contains(t)) return;
          if (t instanceof HTMLInputElement && t.dataset.touch !== "1" && /^(hidden|file|range)$/.test(t.type)) return;
          setTouched(true);
        }}
        onSubmit={submit}
        className={asking ? undefined : "grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-5"}
      >
        {product.id && <input type="hidden" name="id" value={product.id} />}
        <OpenedMark value={opened} />
        {photoRound && <input type="hidden" name="proximo" value="semfoto" />}
        {save && <input type="hidden" name="ver" value="loja" />}
        {(keeps || singleOk) && <input type="hidden" name="itemCheck" value="keep" />}
        <div className="empty:hidden lg:col-span-2">
          <DraftNotice show={draft.restored} onDiscard={draft.discard} />
        </div>
        {asksFirst && (
          <div className="lg:col-span-2">
            <StepHeader title="Novo item" onBack={goBack} />
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {!away.mode && chosenMode}
          {soonWrong && way === "quote" && (
            <ModeNotice action={`Usar ${wayName(soonWrong.fix.mode, trade)}`} onUse={() => takeIndicated(soonWrong)}>
              {soonWrong.reason}
            </ModeNotice>
          )}
          <PhotoName menu={pieces} image={imageSeed} seed={imageSeed} emoji={emoji} name={name} onName={setName} example={isCourse ? "Inglês para iniciantes" : ex.name} err={err}>
            {/* na rodada de fotos a loja só põe a principal: sem os campos, as outras ficam como estão */}
            {hasExtraPhotos(kind) && !photoRound && (
              <>
                <input type="hidden" name="photos" value={JSON.stringify(photos)} />
                <input type="hidden" name="photosBefore" value={JSON.stringify(photosWere)} />
                {(image || photos.length > 0) && (
                  <ExtraPhotos
                    hint={pieces ? "Mais fotos: costas, detalhe, outra cor" : "Mais fotos: o resultado, um detalhe, o espaço"}
                    value={photos}
                    onChange={changePhotos}
                    onMain={(url) => {
                      changePhotos((list) => makeMain(list, url, image, lines.colors.map((c) => c.id)));
                      setImageSeed(url);
                    }}
                  />
                )}
              </>
            )}
            {descriptionFirst && <Description value={description} onChange={setDescription} example={isCourse ? "O que o aluno aprende e para quem é." : ex.description} rows={3} err={err} />}
          </PhotoName>
          {isNew && filled && <FilledNotice price={needsPrice} onUndo={undoFill} />}

          {/* curso não usa duração, perguntas nem pessoas servidas: o que o item tinha sai ao salvar */}
          {isCourse && (
            <>
              <CourseFields course={course} change={(o) => setCourse((c) => ({ ...c, ...o }))} err={err} wire={part.wire} school={school} />
              <input type="hidden" name="durationMin" value="" />
              <input type="hidden" name="questions" value="[]" />
              <input type="hidden" name="serves" value="" />
            </>
          )}
          {isMonth && (
            <>
              <MonthFields month={month} change={(o) => setMonth((m) => ({ ...m, ...o }))} err={err} wire={part.wire} pack={pack?.id ?? null} sample={wayOptions(trade, { course: false, monthly: true }, pack?.id).find((o) => o.mode === "monthly")!.sample} />
              {pack?.careful.quoteOnly && <p className="px-1 text-pretty text-[13px] leading-snug text-fg-2">{pack.careful.note}</p>}
            </>
          )}
          {(way === "fixed" || way === "from") && (
            <div id="precos" className={cn("scroll-mt-24 empty:hidden", needsPrice && PRICE_NEXT)}>
              <FixedPrice {...part} plain={fashion} />
              {fashion && !away.prices && <FlavorPrices {...part} />}
            </div>
          )}
          {way === "qty" && (
            <div className={needsPrice ? PRICE_NEXT : "contents"}>
              <Quantities {...part} />
            </div>
          )}
          {way === "measure" && (
            <div className={needsPrice ? PRICE_NEXT : "contents"}>
              <MeasureFields {...part} />
            </div>
          )}
          {fashion && !isCourse && (
            <SizeGrid
              grid={grid}
              lines={lines}
              change={changeGrid}
              counts={counts}
              category={category.slug}
              opened={wasThere}
              stock={{ value: typedText, onChange: pickStock }}
              linked={linkedSizes !== null}
              onLinked={() => {
                if (!linkedSizes) return;
                setGrid(linkedSizes.grid);
                setOptions(linkedSizes.options);
                setOptionsSeed((s) => ({ n: s.n + 1, value: linkedSizes.options }));
                setTouched(true);
              }}
              wrong={err("sizes") ?? err("stock")}
            />
          )}
          {fashion && (
            <>
              <input type="hidden" name="axes" value={JSON.stringify(axes)} />
              <input type="hidden" name="variants" value={sized ? JSON.stringify(gridVariants(grid, lines)) : ""} />
              <input type="hidden" name="variantsBefore" value={JSON.stringify(wasThere)} />
              {showStock && !sized && (
                <>
                  <input type="hidden" name="stock" value={typedText} />
                  <input type="hidden" name="stockBefore" value={serverStock} />
                </>
              )}
            </>
          )}
          {!isCourse && !isMonth && way !== "quote" && !(fashion && (way === "fixed" || way === "from")) && <FlavorPrices {...part} />}
          {way === "measure" && <Finishes {...part} />}
          {way === "quote" && (
            <>
              <QuoteQuestions seed={questionsSeed} value={questions} onChange={setQuestions} trade={trade} name={still.name} own={pack ? packQuestions(pack, matchService(pack, still.name)) : undefined} known={pack?.services.flatMap((s) => s.questions ?? [])} />
              <QuoteReference {...part} />
            </>
          )}
          {lost.length > 0 && (
            <p role="status" className="rounded-[18px] bg-amber-soft p-3.5 text-[13px] leading-snug text-fg">
              <b className="font-semibold text-ink">Os materiais do “por kg ou medida” não valem neste jeito</b>: {lost.join(", ")}. Se ainda precisar, coloque em “Opções e adicionais”.{" "}
              <button type="button" className="hit-y relative font-semibold text-ink underline underline-offset-4" onClick={openOptions}>
                Ver as opções
              </button>
            </p>
          )}
          {/* com o aviso do jeito de cobrar na tela, a lista de sabores já entra pelo conserto: um aviso por vez */}
          {(soonWrong?.fix.flavors ? [] : asks).map((a) => (
            <p key={a.key} role="status" className="rounded-[18px] bg-amber-soft p-3.5 text-[13px] leading-snug text-fg">
              <b className="font-semibold text-ink">O app já pergunta “{a.label}” ao cliente</b>, porque {description.trim() ? "o nome ou a descrição deixa" : "o nome deixa"} a escolha para ele.{" "}
              {a.choices.length ? (
                <>
                  Ele vê estes botões: <b className="font-semibold text-ink">{a.choices.join(", ")}</b> e “Outro”. Confira em “Opções e adicionais” para a lista ficar certa e você poder pôr preço em cada uma.
                </>
              ) : (
                "Se você puser a lista, ele só toca e escolhe."
              )}{" "}
              <button
                type="button"
                className="hit-y relative font-semibold text-ink underline underline-offset-4"
                onClick={openOptions}
              >
                Ver as opções
              </button>
            </p>
          ))}
          {/* sem a pergunta na tela, o lembrete gravado não continua saindo sem a loja ver */}
          {(isCourse || isMonth || byHour || !services) && product.returnDays ? <input type="hidden" name="returnDays" value="" /> : null}
          {isCourse || byHour ? null : services ? (
            <Duration each={isMonth ? monthWord(pack?.id)[0] : null} value={duration} onChange={setDuration} returns={returns} onReturns={setReturns} />
          ) : way === "quote" ? (
            leadNow && <SavedLead lead={leadNow} onRemove={() => pickLead(null)} />
          ) : (
            !away.lead && readyOrOrder
          )}
          {!isCourse && !away.addons && addonsBlock}
          {soonWrong && way === "qty" && (
            <ModeNotice action="Montar cada um" onUse={() => takeIndicated(soonWrong, "montar")}>
              {soonWrong.reason} Com preço fixo, ele monta cada um.{soonWrong.care && ` ${soonWrong.care}`}
            </ModeNotice>
          )}
          {/* na peça de roupa, só quando o nome diz que vem mais de um (ou já está ligado) */}
          {!isCourse && !services && (!fashion || noBuild || guess || build.on) && (
            <Many
              value={build}
              food={kind === "food"}
              item={name}
              why={noBuild}
              guess={guess}
              price={hasPromo ? promoCents : base}
              top={resolved.ok ? dearest(hasPromo ? promoCents : base, resolved.options, build.units) : null}
              care={guess && resolved.ok ? buildCare({ price: resolved.price, promoPrice: hasPromo ? promoCents : null, options: resolved.options }, guess.units) : undefined}
              onTurn={(on) => {
                setBuild((b) => (on ? turnBuild(b, { ...many, options: [...flavorGroup, ...rest] }) : { ...b, on }));
                // desligou na chave: também já respondeu
                if (!on) setAlone(true);
                setTouched(true);
              }}
              onDismiss={() => setAlone(true)}
              onChange={setBuild}
            />
          )}
          {isNew && pack && (
            <GuideLink onClick={leaveToGuide} className="justify-self-start px-1">
              Explicar o meu caso
            </GuideLink>
          )}
          {/* vazio = não é curso */}
          {(services || originCourse.on) && <input type="hidden" name="course" value={lessons?.ok ? JSON.stringify(lessons.course) : ""} />}
          {(services || originMonth.on) && <input type="hidden" name="monthly" value={isMonth ? monthField(month) : ""} />}
          <input type="hidden" name="linksBefore" value={JSON.stringify(openedLinks)} />
        </div>

        {fashion ? (
          <PiecePreview className="max-lg:hidden lg:sticky lg:top-6 lg:row-span-2" name={name} image={image} emoji={emoji} price={previewPrice(charge, trade, hasPromo ? promoCents : null)} lead={leadNow} options={axisGroups({ ...grid, sizes: lines.sizes, colors: lines.colors }, { ...charge, flavorAxis: undefined })} variants={gridVariants(grid, lines)} />
        ) : (
          <Preview
            className="lg:sticky lg:top-6 lg:row-span-2"
            name={name}
            line={previewLine({ flavors: way === "quote" || isCourse ? 0 : flavors.length, many: manyFlavors ?? "", lead: available && !services && !isCourse ? leadNow : null, description })}
            image={image}
            emoji={emoji}
            price={isCourse ? null : previewPrice(charge, trade, hasPromo ? promoCents : null)}
            course={isCourse ? coursePreview(course) : null}
            months={isMonth ? monthPreview(month, monthWord(pack?.id)) : null}
            available={available && !shortGroups(rest).length}
            featured={featured}
            duration={services && !isCourse && !byHour && duration ? durationRangeText(duration, resolved.ok ? resolved.options : rest) : ""}
            options={rest}
            units={built ? unitNames(built, name) : undefined}
          />
        )}

        <MoreOptions open={more} onToggle={() => setMore((v) => !v)} summary={summary}>
          {!descriptionFirst && (
            <Block label="Descrição">
              <Description value={description} onChange={setDescription} example={ex.description} rows={services ? 6 : 4} err={err} />
            </Block>
          )}
          {promoOff && <p className="px-1 text-pretty text-[13px] leading-snug text-fg-2">{pack?.careful.note}</p>}
          {canPromo && !promoOff && <Promotion value={promo} onChange={setPromo} base={base} many={manyFlavors} rx={rx} err={err} />}
          {away.prices && <FlavorPrices {...part} />}
          {away.lead && readyOrOrder}
          {away.addons && addonsBlock}
          {showServes && <Serves value={serves} onChange={setServes} err={err} />}
          {services && !descriptionFirst && (
            <Block label="Perguntas ao cliente">
              <Title hint={`Até 3 perguntas, como ${ex.questions}. Assim você chega sabendo o que fazer.`}>O que você precisa saber do cliente?</Title>
              <ServiceQuestionsEditor key={questionsSeed} initial={questions} presets={pack ? packQuestions(pack, matchService(pack, still.name)) : questionPresets(serviceTrade)} example={serviceTrade === "photo" ? "Qual é a ocasião?" : undefined} onChange={setQuestions} />
            </Block>
          )}
          {/* deixou de ser orçamento: as perguntas dele não ficam escondidas no item */}
          {!services && !descriptionFirst && origin.form.mode === "quote" && <input type="hidden" name="questions" value="[]" />}
          {showStock && !fashion && <Stock value={stockText} server={serverStock} err={err} onChange={pickStock} />}
          {/* estoque de quando não era orçamento: sai ao salvar */}
          {way === "quote" && !showStock && serverStock && <input type="hidden" name="stockBefore" value={serverStock} />}
          {way === "measure" && <WeighFirst value={charge.measure.weigh} word={UNIT[charge.measure.unit].group === "Peso" ? "pesar" : "medir"} onChange={(weigh) => setCharge((f) => ({ ...f, measure: { ...f.measure, weigh } }))} />}
          {showCombo && (
            <Combo
              on={comboOn}
              onToggle={(v) => {
                setComboOn(v);
                // combo é de pronta entrega
                if (v) pickLead(null);
              }}
              value={combo}
              onChange={setCombo}
              choices={comboChoices}
              lost={comboLost}
              price={hasPromo ? promoCents : base}
              example={ex.combo}
              fits={mode === "fixed" && !lead}
              sized={sized}
            />
          )}
          {!isCourse && !services && !leadNow && <SaleHours on={hoursOn} onToggle={setHoursOn} value={saleHours} onChange={setSaleHours} example={ex.saleHours} err={err} />}
          <Placement
            kind={kind}
            section={section}
            onSection={setSection}
            sections={sections}
            sectionExample={ex.sections}
            tags={tags}
            onTags={setTags}
            tagExample={ex.tags}
            available={available}
            onAvailable={setAvailable}
            opened={openedAvailable}
            featured={featured}
            onFeatured={setFeatured}
            rx={rx}
            onRx={(v) => {
              setRx(v);
              if (v) setFeatured(false);
            }}
            pharmacy={pharmacy}
            course={isCourse}
            err={err}
          />
          {away.mode && chosenMode}
        </MoreOptions>

        <div data-save-bar={pieces && !asking ? "so" : ""} className={`sticky ${pieces ? "bottom-[max(12px,env(safe-area-inset-bottom))]" : "bottom-[calc(72px+env(safe-area-inset-bottom))]"} z-20 flex flex-wrap items-center gap-2 rounded-[20px] bg-card p-2.5 shadow-pop lg:bottom-4 lg:col-span-2`}>
          {(general || state?.message) && (
            <div className="min-w-0 basis-full">
              <FormMessage state={general ? { ok: false, message: general } : state} />
            </div>
          )}
          {deleteAction && (
            <ActionButton action={deleteAction} confirm="Excluir este produto? Esta ação não pode ser desfeita." variant="danger" size="lg" className="px-4!" title="Excluir">
              <Trash2 className="size-4" /> <span className="max-sm:sr-only">Excluir</span>
            </ActionButton>
          )}
          <PendingButton pending={pending || checking} size="lg" variant={pieces ? "ink" : undefined} pendingText={checking ? "Conferindo…" : "Salvando…"} className="min-w-0 flex-1 font-semibold">
            {photoRound ? "Salvar e ir para o próximo" : isCourse && course.format === "CLASS" && !classCount ? "Salvar e criar turmas" : save ? "Salvar e ver na loja" : "Salvar"}
          </PendingButton>
        </div>
      </form>
      {leaving && edit.shared && (
        <SharedLeaveWindow name={edit.shared.group.name.trim() || "grupo"} where={edit.where} others={edit.others} saving={edit.saving} onAll={() => leave("all")} onHere={() => leave("here")} onDrop={() => leave("drop")} onClose={() => setLeaving(false)} />
      )}
      {edit.window}
      {wrong && (
        <CheckSheet
          trade={trade}
          name={name.trim()}
          draft={wrong.draft}
          verdict={wrong.verdict}
          lead={lead}
          dropsQuestions={justReady}
          loses={fixLoses({ promoPrice: promo.trim() && mode !== "quote" && mode !== "qty" ? 1 : null, stock: stockText.trim() && !hidesStock(mode) ? 1 : null, serves: showServes && serves.trim() ? 1 : null, build: built }, wrong.verdict.fix)}
          onClose={() => setWrong(null)}
          onKeep={() => {
            setWrong(null);
            setSeen({ key: nowKey, keep: true });
            saveNow();
          }}
          onFix={(fix, newLead) => {
            setWrong(null);
            const ready = arrange(fix, newLead);
            // o preço ou os limites mudam junto: a loja vê a conta antes, e salva ela mesma
            if (wrong.verdict.care) {
              setSeen(null);
              return void showAt("montar");
            }
            if (ready) return saveNow();
            // ainda falta algo que não coube na folha: os campos ficam à vista, com o que falta marcado
            setTried(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </>
  );
}
